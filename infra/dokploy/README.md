# Production on Dokploy (Turing Council)

How DTU Compass runs in production (02-architecture §9.1, issue #73). It is one Dokploy "Docker
Compose" app built from [`docker-compose.yml`](docker-compose.yml) and runs behind Cloudflare.
[`.github/workflows/images.yml`](../../.github/workflows/images.yml) builds the images and pushes
them to GHCR; nothing is built on the node.

## Topology

```
visitor -> Cloudflare (TLS, cache, WAF) -> Tunnel tunnel-turing-prod (*.turingcouncil.com)
        -> http://dokploy-traefik:80 (entrypoint `web`)
        -> [isolated network EDGE_NETWORK, subnet EDGE_SUBNET] -> compass-api:8000 | compass-web:3000
compass-web -> compass-api-internal:8000   [network `internal`, subnet INTERNAL_SUBNET]
compass-api, compass-pipeline, compass-migrate -> compass-db-internal:5432   [`internal`]
```

- **One host: `compass.turingcouncil.com`** (`PUBLIC_HOST`). The proxied wildcard
  `*.turingcouncil.com` CNAME and the tunnel's catch-all ingress already reach Traefik, so DNS
  needs no change.
- **Routing.** Traefik labels in the compose file route by path. `/api/*`, `/v1/*`, `/mcp`,
  `/mcp/public`, `/.well-known/oauth-protected-resource*`, `/readyz`, `/healthz` and
  `/openapi.json` go to `compass-api` (priority 100). Everything else goes to `compass-web`
  (priority 1).
- **Why one host and not `api.compass…`.** The web already advertises `SITE_URL/mcp/public` on
  `/connect`, and `PUBLIC_API_URL` stays the same origin as `SITE_URL`. That means one set of cache
  rules, and no api path clashes with a web route.
- **No domains in Dokploy's Domains tab.** The labels do the routing; Dokploy domains would add
  conflicting routers.
- **Services.** `compass-db` (Postgres 18), `compass-migrate` (one-shot on every deploy),
  `compass-api` (2 uvicorn workers), `compass-web` and `compass-pipeline`. `compass-pipeline` is an
  idle container with a persistent raw store that the scheduled jobs exec into. The `compass-`
  prefix matters because service names are DNS names on every network a service joins.
- **Memory limits** (`mem_limit`, which Dokploy's `docker compose up` honours):
  - api: 1800m (2 workers at ~650 MB each, ADR-004)
  - pipeline: 1536m
  - db: 1g
  - web: 512m

### Network isolation and client-IP trust (SEC-03, ADR-006)

The app runs with **Dokploy's Isolated Deployment**. Dokploy then does three things:
- creates a network named after the app's `appName`, unless it already exists
  (`docker network inspect || docker network create --attachable`);
- adds every service to that network;
- connects `dokploy-traefik` to it after `up`.

None of our services joins the shared `dokploy-network`. Other apps on the node therefore can't
reach the api or the database, and can't resolve our service names. Without isolation, Traefik
has no route to us at all, so the setup fails closed rather than open.

What the api trusts:

| Header | Believed only when | Configured as |
|---|---|---|
| `CF-Connecting-IP` | the TCP peer is in `EDGE_SUBNET`: Traefik, on the isolated network that only it and this stack share | `TRUSTED_PROXY_CIDRS=${EDGE_SUBNET}` (default `10.213.0.0/24`) |
| `X-Client-IP` | `X-Internal-Auth` matches `INTERNAL_API_SECRET` **and** the peer is in `INTERNAL_SUBNET`, i.e. our web calling `compass-api-internal`. That alias exists only on `internal`, so the call always arrives from there | `INTERNAL_PEER_CIDRS=${INTERNAL_SUBNET}` (default `10.213.1.0/24`, pinned in the compose file) |

Pin the isolated network's subnet: **pre-create it once**, before the first deploy. Dokploy then
reuses it. Use the Dokploy UI → Web Server → Terminal:

```
docker network create --attachable --subnet 10.213.0.0/24 <appName>
```

If you skip this, Dokploy creates the network with a random subnet. Traefik's address then falls
outside `TRUSTED_PROXY_CIDRS` and the api ignores `CF-Connecting-IP`. That fails closed: nobody can
spoof an address, but all visitors share one per-IP limit. If either `10.213.x` range clashes with
an existing network on the node, choose other ranges and set `EDGE_SUBNET` and `INTERNAL_SUBNET`
to match. The api also logs this once, as a WARNING naming the peer: "a request with
CF-Connecting-IP came from …, outside TRUSTED_PROXY_CIDRS". Check `compose-readLogs` after the first
proxied request.

### Verify network isolation

Run this in the Dokploy server terminal after every first deploy, and after any change to
networking. Dokploy runs `docker compose -p <appName>`, so the private network is called
`<appName>_internal` and the containers are called `<appName>-compass-*-1`.

```
docker network inspect <appName> -f '{{(index .IPAM.Config 0).Subnet}}'        # must be 10.213.0.0/24
docker network inspect <appName> -f '{{range .Containers}}{{.Name}} {{end}}'   # only dokploy-traefik and <appName>-compass-*
docker network inspect <appName>_internal -f '{{(index .IPAM.Config 0).Subnet}}'  # must be 10.213.1.0/24
docker network inspect <appName>_internal -f '{{range .Containers}}{{.Name}} {{end}}'  # only <appName>-compass-*
docker network inspect dokploy-network -f '{{range .Containers}}{{.Name}} {{end}}' | tr ' ' '\n' | grep compass  # must print nothing
```

**If `<appName>` came up without the pinned subnet:**
1. Stop the stack: `compose-stop {composeId}`. Wait until every `<appName>-compass-*` container
   has stopped.
2. Disconnect Traefik and remove the network:
   ```
   docker network disconnect <appName> dokploy-traefik
   docker network rm <appName>
   ```
3. Recreate the network with the pin:
   ```
   docker network create --attachable --subnet 10.213.0.0/24 <appName>
   ```
4. Redeploy with `compose-deploy {composeId}`. Dokploy reuses the network and reconnects Traefik.
5. Run the checks above again.

Volumes, including the database, are not touched by any of this. If `<appName>_internal` has the
wrong subnet, the same steps apply: compose recreates it from the pinned `ipam` config on the next
deploy once it has been removed.

## Environment variables

Set these in the Dokploy app's **Environment** tab. Dokploy writes them to `.env` next to the
compose file. If a required one is missing (`${VAR:?}`), compose refuses to start the stack.

| Variable | Secret | Required | Value / default |
|---|---|---|---|
| `POSTGRES_PASSWORD` | yes | yes | `openssl rand -hex 32` (hex, so it is safe in the URL) |
| `INTERNAL_API_SECRET` | yes | yes | `openssl rand -hex 32` (at least 32 characters). Api and web get the same value |
| `PUBLIC_API_URL` | no | yes | `https://compass.turingcouncil.com`. With `APP_ENV=production` the api won't start without it |
| `IMAGE_TAG` | no | no | unset (the compose default is `main`, so every deploy runs the newest images, ADR-008). Set it to a full commit SHA only to roll back or pin; unset it to follow `main` again |
| `EDGE_NETWORK` | no | yes | the compose app's `appName` (`compose-one`), which is the name of the isolated network |
| `EDGE_SUBNET` | no | no | `10.213.0.0/24`. Must match the pre-created isolated network |
| `INTERNAL_SUBNET` | no | no | `10.213.1.0/24` |
| `PUBLIC_HOST` | no | no | `compass.turingcouncil.com`. Feeds `SITE_URL`, the Traefik rules, and the MCP allowed host and origin |
| `POSTGRES_USER` / `POSTGRES_DB` | no | no | `dtuca` / `dtuca` |
| `API_WORKERS` | no | no | `2`. Raise the api's `mem_limit` along with it |
| `FEEDBACK_DISCORD_WEBHOOK_URL` | **yes** | no | the private Turing Council channel webhook |
| `FEEDBACK_ALLOWLIST_CIDRS` | no | no | DTU egress ranges |
| `API_RATE_LIMIT_PER_MINUTE` | no | no | per-client tool limit in cost units a minute (SEC-03). Empty or `0`: off. Turn on as in the runbook |
| `API_RATE_ALLOWLIST_CIDRS` | no | no | DTU egress ranges never limited by the above. Empty: `FEEDBACK_ALLOWLIST_CIDRS` is used |
| `FEEDBACK_RATE_PER_HOUR` | no | no | `30` |
| `OIDC_ISSUER` | no | no | `https://id.turingcouncil.com/realms/turing-council`. Empty: `/mcp` takes personal tokens only (the rollback, ADR-010) |
| `AUTH_ENABLED` | no | no | `true` turns on web sign-in (#87). Empty: off (the rollback). Needs the three below and `OIDC_ISSUER` |
| `OIDC_WEB_CLIENT_ID` | no | no | `dtu-compass-web` (the default) |
| `OIDC_WEB_CLIENT_SECRET` | yes | with `AUTH_ENABLED` | the `dtu-compass-web` client secret from Keycloak |
| `SESSION_ENCRYPTION_KEY` | yes | with `AUTH_ENABLED` | a Fernet key (command in docs/runbook.md); `new,old` while rotating |
| `LLM_BASE_URL` / `LLM_MODEL` | no | no | any OpenAI-compatible Chat Completions endpoint and model for the assistant (#80). Empty `LLM_BASE_URL`: assistant off. Needs `AUTH_ENABLED` |
| `LLM_API_KEY` | yes | no | the provider's key, if it needs one |
| `LLM_PRICE_INPUT_EUR_PER_MTOK` / `LLM_PRICE_OUTPUT_EUR_PER_MTOK` | no | with `LLM_BASE_URL` | the provider's prices; the api refuses to start without them when the assistant is on |
| `LLM_MONTHLY_BUDGET_EUR` / `LLM_USER_DAILY_TOKENS` | no | no | quotas; empty means the defaults (40 EUR, 300,000 tokens) |
| `LLM_MAX_TOKENS_PARAM` / `LLM_STREAM_USAGE` / `LLM_STRICT_TOOLS` | no | no | endpoint compatibility switches; see docs/runbook.md |
| `OPENDATA_BASE_URL` | no | no | base URL of the latest open-data GitHub release assets (CAT-14) |
| `DISCOVER_RATE_PER_MINUTE` / `DISCOVER_ALLOWLIST_CIDRS` | no | no | web-side limits; empty means the defaults |
| `SENTRY_DSN_API` | no | no | Sentry DSN for the api (not secret). Empty means Sentry is off |
| `SENTRY_DSN_WEB` | no | no | Sentry DSN for the web (not secret). Empty means Sentry is off |
| `SENTRY_ENVIRONMENT` | no | no | `production` (the compose default) |
| `SENTRY_TRACES_SAMPLE_RATE` | no | no | empty means the app default `0.01` once a DSN is set; `0` turns tracing off |
| `CLOUDFLARE_PURGE_TOKEN` | yes | no | Cloudflare API token with only `Zone > Cache Purge` on the zone; pipeline container only. Empty means no CDN purge after publish/rollback |
| `CLOUDFLARE_ZONE_ID` | no | no | Zone id of the compass domain; the purge needs it and the token |
| `API_READYZ_URL` | no | no | readiness URL the pipeline polls before purging (default `http://compass-api-internal:8000/readyz`) |
| `DB_IMAGE_TAG` | no | no | unset (`main`). The `compass-db` image is pulled only when this reference changes; set it to a full commit SHA to upgrade the database image on purpose (recreates `compass-db`) |
| `WALG_S3_PREFIX` | no | no | `s3://turing-backups-prod/dtu-compass/wal-g`. **Empty means WAL archiving is off** (the archive command is a no-op) |
| `WALG_AWS_ACCESS_KEY_ID` / `WALG_AWS_SECRET_ACCESS_KEY` | yes | no | R2 token for WAL-G: Object Read & Write on `turing-backups-prod` only; `compass-db` only |
| `WALG_AWS_ENDPOINT` | no | no | `https://<account-id>.eu.r2.cloudflarestorage.com` |
| `ARCHIVE_MONITOR_SLUG` | no | no | Sentry cron monitor slug the hourly `archive-check` reports to (with `SENTRY_DSN_API`). Set it before `WALG_S3_PREFIX` |

Add the Sentry variables in the Environment tab, not with `compose.saveEnvironment`, which replaces the whole env (ADR-008).

The compose file sets these itself, so don't add them in Dokploy:

- `APP_ENV=production`
- `SITE_URL`
- `MCP_ALLOWED_HOSTS`, `MCP_ALLOWED_ORIGINS`
- `TRUSTED_PROXY_CIDRS`, `INTERNAL_PEER_CIDRS`
- `SNAPSHOT_CACHE_PATH`, `RAW_STORE_DIR`
- `API_URL`
- `TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip`, which is safe because the origin is reachable only
  through the tunnel

Keep every secret in the Turing Council vault as well (§10 handover).

The web image bakes in `SITE_URL` at build time from the repo variable `SITE_URL` (fallback
`https://compass.turingcouncil.com`). The compose file also passes it at runtime.

## Images

- Every push to `main`, and every manual run, pushes `dtu-compass-{api,web,db}:<sha>`. All three
  images are built in one job. `db` is `postgres:18` plus a pinned, checksum-verified WAL-G
  ([`infra/db`](../db/Dockerfile)). Unlike api and web, production pulls it only when its
  reference changes (`DB_IMAGE_TAG`), so a merge never restarts the database.
- `:main` moves only on `main`, only after both images of that commit exist, and only while that
  commit is still the head of `main` (a re-run of an old run doesn't move it back).
- Deploys pull `:main` (or `IMAGE_TAG` when it is set), with `pull_policy: always`.
- On a push to `main`, the workflow's `deploy` job then calls `compose.deploy` (ADR-008), so a
  merge reaches production within minutes. See "Deploy on merge" below.

## First deployment (follow-up, via the Dokploy MCP / API)

The Dokploy API is `https://dokploy.turingcouncil.com/api/<procedure>`, with the header
`x-api-key: <key>`. The `dokploy-tc` MCP wraps the same procedures. If a call is refused, check
the field names against `/swagger`.

1. **Images exist and can be pulled.** After merge, the Images workflow pushes `:<sha>`. Take the
   SHA from the workflow run or `git rev-parse origin/main`. New GHCR packages are private, so do
   one of these:
   - set both packages to public (GitHub → org → Packages → settings → visibility), or
   - add a GHCR registry in Dokploy with a `read:packages` token.
2. **Project.** Call `project-create {name: "dtu-compass"}`, then `environment-byProjectId` to get
   the production `environmentId`.
3. **Compose app.**
   - Call `compose-create {name: "dtu-compass", environmentId, composeType: "docker-compose"}`.
   - Read `appName` from `compose-one {composeId}`.
   - Call `compose-update {composeId, sourceType: "git", customGitUrl: "https://github.com/Turing-Council/dtu-compass.git", customGitBranch: "main", composePath: "./infra/dokploy/docker-compose.yml"}`.
     The repo is public, so no Git provider is needed.
4. **Isolated Deployment.** Turn it on: `compose-update {composeId, isolatedDeployment: true}`,
   or the MCP's `compose-isolatedDeployment`, or the UI (the compose app → Advanced → Isolated
   Deployment). Then pre-create the isolated network with the pinned subnet (see "Network
   isolation" above). That needs the maintainer, through the Dokploy server terminal.
5. **Environment.** Generate the secrets locally and never print them: run `openssl rand -hex 32`
   twice. Then call:
   ```
   compose-saveEnvironment {composeId, env: "POSTGRES_PASSWORD=…\nINTERNAL_API_SECRET=…\nPUBLIC_API_URL=https://compass.turingcouncil.com\nPUBLIC_HOST=compass.turingcouncil.com\nEDGE_NETWORK=<appName>"}
   ```
   Store both secrets in the vault.
6. **Domains.** None.
7. **Deploy.** Call `compose-deploy {composeId}` and watch `compose-readLogs`.
   - `compass-migrate` must exit 0.
   - `compass-api` stays *unhealthy* (`/readyz` answers 503), so Traefik doesn't route to it until
     the first release is published. This is expected.
   - Run "Verify network isolation" (above). Don't go on until it passes.
8. **First release.** Built from the cached v1 history only: it downloads the 49 hash-checked v1
   files into the raw store and does not touch DTU. Run it in `compass-pipeline`, either through a
   schedule's "Run now" or from the container terminal:
   ```
   python -m dtuca.pipeline run --sources v1 --years 2020-2021..2026-2027 --publish
   ```
   - It exits 0 once the release is live, and the api turns healthy within 30 s.
   - If it exits 1, read the report. Don't use `--force` without the maintainer.
   - Then run the first current-year refresh (live DTU pages of 2026-2027 on top of v1), the two
     commands of "Refreshing the catalogue" in the [runbook](../../docs/runbook.md), preferably
     detached as described there. It is polite and takes a while.
   - Then run `python -m dtuca.pipeline templates draft --start-year 2026`, review the drafts and
     approve them (runbook).
9. **Smoke test.** Run `just smoke https://compass.turingcouncil.com`. Add `EXPECT_RELEASE=<id>`
   to also check the release id.
10. **Schedules, database backups, Cloudflare.** See the sections below.

## Deploy on merge (ADR-008)

**Later deploys are automatic.** Every merge to `main` runs the Images workflow: it builds both
images, moves `:main`, then its `deploy` job POSTs `compose.deploy {composeId}` to Dokploy, which
pulls the compose file from `main` and `docker compose up`s the new `:main` images. The job only
queues the deploy: watch the result in the compose app's **Deployments** tab (or
`compose-readLogs`). To deploy by hand (e.g. after a manual Images run), call
`compose-deploy {composeId}`.

- A deploy recreates `compass-pipeline` when its image changed, which **kills a running pipeline
  job** (refresh, first release). The raw store and the database are safe (pages already fetched
  are kept; the run lock is a Postgres session lock and is released), so just start it again.
  Hold merges while a long refresh runs, or rerun it afterwards.
- If the secrets are missing (forks, or before setup), the job skips with a notice and stays green.

**One-time setup** (repo admin).

1. GitHub → `Turing-Council/dtu-compass` → Settings → **Environments** → New environment
   `production`. Under Deployment branches and tags choose **Selected branches and tags** and add
   `main` only. Create it before the first run: a job naming a missing environment creates it
   without that restriction.
2. In that environment (not in repository secrets, which every workflow on every branch can read)
   add the four **environment secrets**:

| Secret | Value |
|---|---|
| `DOKPLOY_API_KEY` | API key of a dedicated Dokploy Member (e.g. `ci-github-dtu-compass`) created only for this. In its permissions, grant access to the **dtu-compass compose service itself** (Permissions → services); access to the project alone gets 401 on `compose.deploy`. Then, signed in as that Member: Dokploy → profile menu → **Profile** → **API/CLI** → Generate, with an expiry; note the expiry in the vault. **This is a production credential:** a Member with access to the service can also read and write its environment (including `POSTGRES_PASSWORD` and `INTERNAL_API_SECRET`), restore backups, delete volumes and manage schedules. Give it no other service. |
| `DOKPLOY_COMPOSE_ID` | `7JoVjdd2AJKrXMC4wUGEe` (the production compose app; not secret, kept with the key for one place to look) |
| `CF_ACCESS_CLIENT_ID` | Client ID of a Cloudflare Access service token allowed by the Access application on `dokploy.turingcouncil.com`. Cloudflare dashboard → Zero Trust → Access → Service credentials → **Create Service Token** (e.g. `github-dtu-compass-deploy`), then add it to that application's policy with action **Service Auth**. |
| `CF_ACCESS_CLIENT_SECRET` | The token's Client Secret (shown once) |

The two `CF_ACCESS_*` secrets are optional in the workflow (it sends them only when set), but
Access currently protects the whole Dokploy host, so without them the call gets a 302 to the
Access login and the job fails. Keep all four in the vault and rotate them on expiry. Each deploy
shows up in GitHub (the `production` environment's history) and in Dokploy's Deployments tab,
titled `GitHub <short sha>` (the deploy pulls whatever `:main` is when the job runs).

**Once, in this order, after ADR-008 is merged:**
1. Remove `IMAGE_TAG` from the compose app's Environment tab (or set it to `main`). Not before
   the merge: until then `main`'s compose file still requires `IMAGE_TAG`, and every deploy fails.
   Left in place, it pins every automatic deploy to the old SHA.
2. Deploy once (`compose-deploy {composeId}`), so production moves to `:main` without waiting for
   the next merge.

**Never re-run an old Images run to roll back.** The workflow moves `:main` and deploys only
while the run's commit is still the head of `main`, so an old run does nothing; roll back with
`IMAGE_TAG` (below). If the `:main` move fails half-way (api moved, web not), the deploy is
skipped but `:main` names a mismatched pair: re-run that failed job before any manual deploy.

**Roll back.** In Dokploy, set `IMAGE_TAG=<old full sha>` in the compose app's Environment tab
and deploy (`compose-deploy`). Production stays on that SHA through later merges (they still
redeploy, but with the pinned images). To resume, remove `IMAGE_TAG` (or set it to `main`) and
deploy again. The old SHA's images stay in GHCR. The compose file itself always comes from
`main`, so a broken compose change is rolled back by reverting it in a PR. To roll back a bad
dataset, run `python -m dtuca.pipeline rollback` in `compass-pipeline`.

## Scheduled jobs (Dokploy → the compose app → Schedules)

- Type "Docker Compose", shell `sh`, timezone Europe/Copenhagen.
- Create one with `schedule.create {name, scheduleType: "compose", composeId, serviceName, shellType: "sh", command, cronExpression, enabled: true}`.
- Run one once with `schedule.runManually {scheduleId}`.

| Name | Service | Cron | Command |
|---|---|---|---|
| feedback-purge (FDB-04) | `compass-pipeline` | `30 3 * * *` | `python -m dtuca.pipeline feedback purge` |
| archive-check (SCAL-04) | `compass-pipeline` | `0 * * * *` | `python -m dtuca.pipeline archive-check` (fails and alerts Sentry when WAL archiving fails; a no-op while `WALG_S3_PREFIX` is empty) |
| walg-backup (SCAL-04) | `compass-db` | `0 2 * * 0` | `walg-backup.sh` (weekly WAL-G base backup; skips while `WALG_S3_PREFIX` is empty) |
| catalogue-info (PIPE-08) | `compass-pipeline` | `0 4 * * 1` | `{ python -m dtuca.pipeline fetch --sources info --years 2026-2027 --max-age 6d && python -m dtuca.pipeline run --no-fetch --sources v1,info,grades,evals --years 2020-2021..2026-2027 --publish; } > /data/raw-store/refresh-info.log 2>&1` |

- **catalogue-info.** Weekly during registration periods; outside them, change the cron to
  monthly (`0 4 15 * *`, PIPE-08). `--max-age 6d` keeps a weekly run from skipping pages fetched
  just under 7 days earlier.
  - It fetches the current year only and builds the full release (v1 history plus live pages) from
    the raw store. The year range of `run` must stay complete: a shorter one loses offerings and
    validation blocks the release.
  - Raw pages younger than 7 days aren't refetched.
  - The run lock stops two runs from overlapping.
  - The years are written out in the command: edit them at each academic-year rollover (order in
    the runbook).
  - Add a second schedule for grades and evaluations (`catalogue-results`, `0 14 1 * *`, or by hand
    after an exam period or an evaluation release). Keep the jobs apart: `fetch` takes no run lock,
    so overlapping jobs double the requests and the second `run` exits 3. See "Refreshing the catalogue" in the
    [runbook](../../docs/runbook.md) for the commands, when to run them and how to run them detached.
- The nightly database dump is not a schedule: it uses the compose app's **Backups** tab (next
  section). Only the WAL-G base backup is.
  If an older `pg-dump` schedule exists, delete it once the first R2 backup has succeeded.

## Database backups and restore (SCAL-04, ADR-007)

`compass-db` stays inside this compose app (ADR-007). Dokploy's native **compose backup** runs
`pg_dump -Fc` in the running `compass-db` container and streams it, gzipped, to R2. It is the same
mechanism Dokploy uses for its own database services. Only an admin can set it up: the `dokploy-tc`
MCP has no backup tools.

### Set up (admin, Dokploy UI, once)

1. **R2 destination** (skip if the council one exists). Settings → S3 Destinations → Add:
   - provider Cloudflare R2
   - bucket `turing-backups-prod` (EU jurisdiction, bucket lock, 30-day lifecycle; council plan on
     the Notion Dokploy page)
   - endpoint `https://<account-id>.eu.r2.cloudflarestorage.com`, region `auto`
   - a bucket-scoped access key and secret, kept in the vault and never in the repo
   - Test → Create.
2. **Compose backup.** Project dtu-compass → the compose app → **Backups** → Create backup:
   - Destination: the R2 destination
   - Service name: `compass-db`; database type: **PostgreSQL**
   - Database name `dtuca`, database user `dtuca` (or the values of `POSTGRES_DB` /
     `POSTGRES_USER`). No password: the dump connects over localhost, which the image trusts.
   - Schedule `0 3 * * *` (03:00 UTC: backups run on the server clock, there is no timezone
     field); prefix empty; keep latest **30**; enabled.
3. Press **Run manually** and check that the run says "Backup done" and a file appears in R2 under
   `dtu-compass-qawrwu_compass-db/`. Files are `.sql.gz`, but the content is a gzipped `pg_dump -Fc`
   archive, not SQL.
4. Log the setup in the Notion Infra Change Log.

A normal deploy (new `IMAGE_TAG`, env change of another service) leaves `compass-db` and its volume
alone: compose recreates only containers whose own definition changed. What does stop or wipe it:

- **Stop/Start of the compose app** stops and starts the whole stack, database included.
- A change to `compass-db`'s definition or to `POSTGRES_*` recreates it. The data stays on the
  `db-data` volume. Changing `POSTGRES_PASSWORD` does **not** change the password inside an
  existing database.
- **Advanced → "deploy with fresh volumes"** runs `docker compose down --volumes`: it **deletes the
  database**. Never use it on this app.
- **Deleting the compose app with "delete volumes"** deletes the database too. Deleting it
  without "delete volumes" still removes the container and leaves the `db-data` volume orphaned.
- **Renaming the project, environment or compose app** changes Dokploy's labels, so the next deploy
  recreates the container (data kept).
- **The nightly Docker cleanup** removes the container of a stopped stack (the volume survives;
  the next deploy recreates the container).

### Restore

Before restoring over live data, take a fresh dump to the scratch volume (in the `compass-db`
terminal): `pg_dump -U dtuca -Fc dtuca > /backups/pre-restore-$(date +%F-%H%M).dump`. Restoring over
prod needs the maintainer's OK and a Change Log row.

- **From the UI.** The compose app → Backups → Restore. Pick the destination and the file, service
  `compass-db`, type PostgreSQL, database `dtuca`, user `dtuca`. Dokploy streams the file into
  `pg_restore -U dtuca -d dtuca -O --clean --if-exists`.
- **By hand** (a file you downloaded from R2, or one in `/backups`), from the server terminal.
  Stop the database's clients first, and restore in one transaction so a failure leaves the old
  data in place:
  ```
  P=dtu-compass-qawrwu
  docker stop $P-compass-api-1 $P-compass-pipeline-1
  CID=$(docker ps -q -f label=com.docker.compose.project=$P -f label=com.docker.compose.service=compass-db)
  gunzip -c <file>.sql.gz | docker exec -i "$CID" pg_restore -U dtuca -d dtuca -O --clean --if-exists --single-transaction
  # a plain .dump from /backups: docker exec "$CID" pg_restore -U dtuca -d dtuca -O --clean --if-exists --single-transaction /backups/<file>.dump
  docker start $P-compass-pipeline-1 $P-compass-api-1
  ```
- Then check `/readyz` (after a UI restore, restart `compass-api` first). `--clean` drops and
  recreates only the objects in the dump; tables that exist only in the target stay.

### WAL archiving and point-in-time recovery (WAL-G)

The nightly dump alone gives a 24-hour RPO. For SCAL-04's 15 minutes, `compass-db` runs
`postgres:18` plus WAL-G (image `dtu-compass-db`, [`infra/db`](../db/Dockerfile), ADR-007
addendum) with `archive_mode=on`, `archive_command=walg-archive.sh %p` and `archive_timeout=300`:
every finished WAL segment, and at least one every 5 minutes while there are writes, goes to
`s3://turing-backups-prod/dtu-compass/wal-g/`, next to Dokploy's dumps but under its own prefix. A
weekly base backup (`walg-backup.sh`, schedule above) keeps WAL replay short.

**It is off until `WALG_S3_PREFIX` is set.** Without it the archive command succeeds without
uploading, so Postgres behaves as it did before.

Turn it on (admin, once, in this order):

1. **Cloudflare → R2 → Manage API tokens → Create API token**: permission **Object Read & Write**,
   applied to the bucket `turing-backups-prod` only, no expiry or a dated one in the vault. Use a
   new token, not Dokploy's: WAL-G then has its own key to rotate or revoke. Keep the access key and
   secret in the vault.
2. **Check the lifecycle rule** on `turing-backups-prod` (30 days) covers the whole bucket, or add
   one for the prefix `dtu-compass/wal-g/`; otherwise WAL is kept forever.
3. **Alerting first** (before step 4): in Sentry, create a cron monitor (e.g. slug
   `compass-wal-archive`, schedule `0 * * * *`, Europe/Copenhagen, check-in margin 10 min) in the
   project of `SENTRY_DSN_API`, with an alert to tech@. Add `ARCHIVE_MONITOR_SLUG=<slug>` to the
   Environment tab (it reaches `compass-pipeline` with the deploy in step 4), and create the
   schedule `archive-check` (table above). Without a slug or
   `SENTRY_DSN_API` the check still exits 1 when archiving fails, but only Dokploy's schedule log
   shows it.
4. **Dokploy → the compose app → Environment**, add (in the tab, not with `compose.saveEnvironment`):
   ```
   WALG_S3_PREFIX=s3://turing-backups-prod/dtu-compass/wal-g
   WALG_AWS_ENDPOINT=https://<account-id>.eu.r2.cloudflarestorage.com
   WALG_AWS_ACCESS_KEY_ID=<from step 1>
   WALG_AWS_SECRET_ACCESS_KEY=<from step 1>
   ```
   then **Deploy**. This changes the environment of `compass-db` and `compass-pipeline`, so compose
   recreates both: a few seconds without the database. Do it when no pipeline run is in progress.
5. **First base backup**: Schedules → create `walg-backup` (table above) and **Run manually**. The
   log must end with a `backup-list` line. WAL from before the first base backup is useless.
6. **Verify** in the `compass-db` terminal:
   ```
   gosu postgres wal-g backup-list
   psql -U dtuca -d dtuca -c "select pg_switch_wal()"   # forces one segment out now
   psql -U dtuca -d dtuca -c "select archived_count, last_archived_wal, last_archived_time, failed_count, last_failed_wal, last_failed_time from pg_stat_archiver"
   ```
   `archived_count` grows, `failed_count` stays 0, and objects appear under
   `dtu-compass/wal-g/wal_005/`. Then run `archive-check` manually: it prints `archiving ok` and
   the Sentry monitor shows an OK check-in.
7. Log it in the Notion Infra Change Log. The drill's WAL part (`DRILL_WALG_PREFIX`) waits for the
   PRIV-01 decision under "Restore drill".

To turn it off again, empty `WALG_S3_PREFIX` and deploy (recreates `compass-db` again).

**Retention.** No `wal-g delete`: the bucket's 30-day lifecycle expires base backups and WAL.
That never breaks the newest chain while the weekly base backup runs: the newest base backup is at
most 7 days old, and the WAL it needs is newer still. It breaks only if base backups stop for
30 days, which the monthly drill catches (it fails when the newest base backup is older than 8
days). The usable PITR window is therefore about the last 3 to 4 weeks.

**Monitoring.** A failing upload (wrong key, R2 down) does not lose data: Postgres keeps the
segment in `pg_wal` and retries. But `pg_wal` then grows on the `db-data` volume until the disk
is full and Postgres stops. The hourly `archive-check` schedule (`python -m dtuca.pipeline
archive-check` in `compass-pipeline`) reads `pg_stat_archiver` and fails when the last attempt
failed (`last_failed_time` later than `last_archived_time`). It checks in to the Sentry cron
monitor from step 3, which alerts on an error and on a missed hour. Also check `pg_stat_archiver`
(step 6) after every key rotation.

**Overwrites.** `WALG_PREVENT_WAL_OVERWRITE=true` (set in the compose file): after a crash or an
OOM kill Postgres may archive a segment that is already in R2. WAL-G then compares it and reports
success when it is identical, instead of overwriting. An overwrite would be refused (409) by the
bucket lock on every retry, so archiving would stop and `pg_wal` would fill.

**Point-in-time restore** (needs the maintainer's OK and a Change Log row; it replaces the data):

1. Take a pre-restore dump (Restore, above) and copy it off the node.
2. Stop the app's clients and the database:
   `docker stop $P-compass-api-1 $P-compass-pipeline-1 $CID` (variables as in Restore, above).
3. Restore into a fresh data directory on the same volume, keeping the old one:
   ```
   docker run --rm --volumes-from "$CID" \
     --env-file <(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$CID") \
     "$(docker inspect -f '{{.Config.Image}}' "$CID")" bash -euc '
       mv "$PGDATA" "$PGDATA.before-pitr-$(date +%s)"
       install -d -o postgres -g postgres -m 0700 "$PGDATA"
       gosu postgres wal-g backup-fetch "$PGDATA" LATEST
       gosu postgres touch "$PGDATA/recovery.signal"
       echo "restore_command = '\''wal-g wal-fetch %f %p'\''" >> "$PGDATA/postgresql.auto.conf"
       # optional: echo "recovery_target_time = '\''2026-12-01 12:00:00+00'\''" >> "$PGDATA/postgresql.auto.conf"
     '
   docker start "$CID"
   ```
   Without a target, Postgres replays every archived segment and then opens (promotes). With
   `recovery_target_time` it stops there; add `recovery_target_action = 'promote'` too, or it
   pauses read-only. Watch `docker logs -f $CID` for "archive recovery complete".
4. Remove the `restore_command` and `recovery_target_*` lines from `postgresql.auto.conf`
   (`psql -c "alter system reset restore_command"` and so on), start the api and pipeline, check
   `/readyz`, then run `walg-backup.sh`: the restore started a new timeline.
5. Delete the `before-pitr` directory once the result is confirmed.

### Restore drill (`.github/workflows/restore-drill.yml`)

> **Open decision (PRIV-01), maintainer.** The drill restores the production database, including
> personal data (`app_user`, `web_session`, plans with grades), onto GitHub-hosted runners, which
> are not in the EU. The read-only key would also cover the whole `turing-backups-prod` bucket,
> including other apps' backups. **Do not add the `R2_DRILL_*` secrets until this is decided.**
> Options: an EU self-hosted runner in a runner group locked to this workflow; or record GitHub as
> a processor (DPA, transfer basis) and accept it. Either way, consider a separate `dtu-compass`
> bucket so the drill key (and the WAL-G key) can't read other apps' data. Until then the
> workflow is a no-op: it skips with a notice when the secrets are missing.

Monthly (2nd of the month, 05:30 UTC) and on demand (Actions → Restore drill → Run workflow), the
workflow runs [`infra/db/restore-drill.sh`](../db/restore-drill.sh) with a read-only key. It
restores the newest Dokploy dump into a throwaway `postgres:18` and, when the repository variable
`DRILL_WALG_PREFIX` is set, the newest WAL-G base backup plus all archived WAL into a throwaway
`compass-db` image. Each must have a current release with more than 1,000 courses. It also fails
if the newest dump is older than 48 hours, the newest base backup older than 8 days, or the WAL
restore lacks a release the dump has (archiving stalled). The job summary shows the files,
release ids, course counts and restore times. After the first term, change the cron to quarterly
(comment in the workflow). `just test-db-drill` runs the same script against a local S3 (CI does
too).

Once PRIV-01 is decided:

1. Create an R2 token with **Object Read only** on the bucket and add it as repository secrets
   `R2_DRILL_ACCESS_KEY_ID` and `R2_DRILL_SECRET_ACCESS_KEY`. Change `runs-on` if a self-hosted
   runner was chosen.
2. With WAL archiving on, set the repository variable `DRILL_WALG_PREFIX` =
   `s3://turing-backups-prod/dtu-compass/wal-g`.
3. Alerting: create a second Sentry cron monitor for the drill (monthly, `30 5 2 * *` UTC; a cron
   monitor has a single schedule, so it can't share the hourly archive monitor). Set the repository
   variables `SENTRY_CRON_DSN` (the api's DSN) and `DRILL_MONITOR_SLUG`. The last step checks in
   ok or error, even when the drill fails.
4. Run the workflow by hand and read the job summary.

By hand, restore the latest R2 file into a throwaway Postgres 18 and compare it with production.
Run it on your machine or any host, never into `compass-db`:

```
docker run -d --name drill -e POSTGRES_USER=dtuca -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=dtuca postgres:18
until docker exec drill pg_isready -U dtuca -h localhost; do sleep 1; done
gunzip -c <latest>.sql.gz | docker exec -i drill pg_restore -U dtuca -d dtuca -O --clean --if-exists
docker exec drill psql -U dtuca -d dtuca -c "select (select release_id from current_release) as live_release, (select count(*) from course) as courses, (select count(*) from plan) as plans"   # compare with prod
docker rm -f drill
```

These exact backup and restore commands were replayed against `postgres:18` when ADR-007 was
written (the checksums matched). Write the date, file and duration of each drill in the runbook.
## Cloudflare (zone turingcouncil.com)

DNS and the tunnel need no change (wildcard CNAME, catch-all ingress).

The cache rules below go under **Caching → Cache Rules**, in this order. Every rule also matches
`http.host eq "compass.turingcouncil.com"`, because the zone is shared with other council apps. They are security
boundaries (02-architecture §4.6, §9.1), so they also belong in OpenTofu (`infra/cloudflare/`,
not written yet). Live since 01/12/2026 as `compass-api-cache`, `compass-page-cache` and
`compass-bypass` (Infra Change Log). When several cache rules match, the **last** one wins, so the
bypass rule comes last.

1. **Cache catalogue API GETs.**
   - `GET` on `/api/v1/search_courses`, `/api/v1/get_courses` and `/api/v1/get_dataset_info`.
   - Eligible for cache; edge TTL and browser TTL **respect origin**. The api sends
     `public, s-maxage=300, stale-while-revalidate=86400`, an ETag and `Cache-Tag: release` (§4.6).
2. **Cache course, template and plan-link pages.**
   - `GET`/`HEAD`, and the path starts with `/course/`, `/da/course/`, `/templates`, `/da/templates`, `/p/` or
     `/da/p/`.
   - Eligible for cache. Edge TTL: ignore the origin and use **5 minutes** for 200 and 404 (by
     status code). Don't cache 5xx. Browser TTL: respect origin.
   - Cloudflare's serve-stale-while-revalidating covers the stale-while-revalidate part.
   - §4.6 allows at most 1 hour, as a backstop. Keep 5 minutes until #93 (purge the `release` tag on
     publish and rollback) ships.
   - Caching 404 is safe because `web/proxy.ts` returns 404 only for a real `course_not_found`.
     These pages carry no per-request nonce (`CDN_CACHED`).
3. **Bypass cache** (last, so it wins).
   - The URI path starts with `/s/`, `/plan`, `/da/plan`, `/mcp` or `/.well-known/`, or is
     `/readyz`, or
   - the method is not `GET`/`HEAD` (every POST, including the `/api/v1/*` POST tools).

Other GET `/api/v1/*` and `/v1/*` paths fall through uncached (Cloudflare's default for
extension-less paths).

Also set up:
- Cloudflare Access on `dokploy.turingcouncil.com` (§9.1).
- An off-host uptime check on `/readyz` and `/mcp/public` (§10).

## Verify

1. Run "Verify network isolation" (above).
2. Run the smoke test:

```
just smoke https://compass.turingcouncil.com
```

What it checks:
- `/readyz` is ready (and reports the release id).
- `/api/v1/search_courses?query=02105` finds 02105.
- `/mcp/public` `tools/list` returns tools.
- `/mcp` without a token answers 401 with `resource_metadata`.
- `/.well-known/oauth-protected-resource` responds.
- `/`, `/course/02105` and `/da/course/02105` return 200 with a CSP header; it also prints
  `CF-Cache-Status`.
- `/plan` is never a cache HIT.
