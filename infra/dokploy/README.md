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
| `IMAGE_TAG` | no | yes | the full commit SHA to deploy (the image tag the Images workflow pushed). Never `main` |
| `EDGE_NETWORK` | no | yes | the compose app's `appName` (`compose-one`), which is the name of the isolated network |
| `EDGE_SUBNET` | no | no | `10.213.0.0/24`. Must match the pre-created isolated network |
| `INTERNAL_SUBNET` | no | no | `10.213.1.0/24` |
| `PUBLIC_HOST` | no | no | `compass.turingcouncil.com`. Feeds `SITE_URL`, the Traefik rules, and the MCP allowed host and origin |
| `POSTGRES_USER` / `POSTGRES_DB` | no | no | `dtuca` / `dtuca` |
| `API_WORKERS` | no | no | `2`. Raise the api's `mem_limit` along with it |
| `FEEDBACK_DISCORD_WEBHOOK_URL` | **yes** | no | the private Turing Council channel webhook |
| `FEEDBACK_ALLOWLIST_CIDRS` | no | no | DTU egress ranges |
| `FEEDBACK_RATE_PER_HOUR` | no | no | `30` |
| `OPENDATA_BASE_URL` | no | no | base URL of the latest open-data GitHub release assets (CAT-14) |
| `DISCOVER_RATE_PER_MINUTE` / `DISCOVER_ALLOWLIST_CIDRS` | no | no | web-side limits; empty means the defaults |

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

- Every push to `main`, and every manual run, pushes `dtu-compass-{api,web}:<sha>`. Both images
  are built in one job.
- `:main` moves only on `main`, and only after both images of that commit exist.
- Deploys use the SHA (`IMAGE_TAG`), with `pull_policy: always`.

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
   compose-saveEnvironment {composeId, env: "POSTGRES_PASSWORD=…\nINTERNAL_API_SECRET=…\nPUBLIC_API_URL=https://compass.turingcouncil.com\nPUBLIC_HOST=compass.turingcouncil.com\nIMAGE_TAG=<sha>\nEDGE_NETWORK=<appName>"}
   ```
   Store both secrets in the vault.
6. **Domains.** None.
7. **Deploy.** Call `compose-deploy {composeId}` and watch `compose-readLogs`.
   - `compass-migrate` must exit 0.
   - `compass-api` stays *unhealthy* (`/readyz` answers 503), so Traefik doesn't route to it until
     the first release is published. This is expected.
   - Run "Verify network isolation" (above). Don't go on until it passes.
8. **First release.** This is a polite fetch of the current year from DTU plus the cached v1
   history, so it takes a while. Run it in `compass-pipeline`, either through a schedule's "Run
   now" or from the container terminal:
   ```
   python -m dtuca.pipeline run --sources v1,info,grades,evals --years 2020-2021..2026-2027 --publish
   ```
   - It exits 0 once the release is live, and the api turns healthy within 30 s.
   - If it exits 1, read the report. Don't use `--force` without the maintainer.
   - Then run `python -m dtuca.pipeline templates draft --start-year 2026`, review the drafts and
     approve them (runbook).
9. **Smoke test.** Run `just smoke https://compass.turingcouncil.com`. Add `EXPECT_RELEASE=<id>`
   to also check the release id.
10. **Schedules, database backups, Cloudflare.** See the sections below.

**Later deploys.** Set `IMAGE_TAG` to the new SHA and call `compose-deploy`.
**Roll back.** Set `IMAGE_TAG` to the previous SHA and redeploy. To roll back a bad dataset, run
`python -m dtuca.pipeline rollback` in `compass-pipeline`.

## Scheduled jobs (Dokploy → the compose app → Schedules)

- Type "Docker Compose", shell `sh`, timezone Europe/Copenhagen.
- Create one with `schedule.create {name, scheduleType: "compose", composeId, serviceName, shellType: "sh", command, cronExpression, enabled: true}`.
- Run one once with `schedule.runManually {scheduleId}`.

| Name | Service | Cron | Command |
|---|---|---|---|
| feedback-purge (FDB-04) | `compass-pipeline` | `30 3 * * *` | `python -m dtuca.pipeline feedback purge` |
| pipeline-refresh (PIPE-08) | `compass-pipeline` | `0 4 * * 1` | `python -m dtuca.pipeline run --sources v1,info,grades,evals --years 2025-2026..2026-2027 --publish` |

- **pipeline-refresh.** Weekly during registration periods; outside them, change the cron to
  monthly (`0 4 1 * *`, PIPE-08).
  - Raw pages younger than 7 days aren't refetched.
  - The run lock stops two runs from overlapping.
  - The live release pins v1, so the refresh keeps using it.
- Database backups are not a schedule: they use the compose app's **Backups** tab (next section).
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

### Restore drill (until #92 automates it)

Restore the latest R2 file into a throwaway Postgres 18 and compare it with production. Run it
on your machine or any host, never into `compass-db`:

```
docker run -d --name drill -e POSTGRES_USER=dtuca -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=dtuca postgres:18
until docker exec drill pg_isready -U dtuca -h localhost; do sleep 1; done
gunzip -c <latest>.sql.gz | docker exec -i drill pg_restore -U dtuca -d dtuca -O --clean --if-exists
docker exec drill psql -U dtuca -d dtuca -c "select (select release_id from current_release) as live_release, (select count(*) from course) as courses, (select count(*) from plan) as plans"   # compare with prod
docker rm -f drill
```

These exact backup and restore commands were replayed against `postgres:18` when ADR-007 was
written (the checksums matched). Write the date, file and duration of each drill in the runbook.

**Still open (#92):** WAL archiving to R2 for the 15-minute RPO (a nightly dump gives a 24-hour
RPO), and the scheduled restore drill in GitHub Actions.

## Cloudflare (zone turingcouncil.com)

DNS and the tunnel need no change (wildcard CNAME, catch-all ingress).

The cache rules below go under **Caching → Cache Rules**, in this order. They are security
boundaries (02-architecture §4.6, §9.1), so they also belong in OpenTofu (`infra/cloudflare/`,
not written yet).

1. **Bypass cache.**
   - The URI path starts with `/s/`, `/plan`, `/da/plan`, `/mcp` or `/.well-known/`, or is
     `/readyz`, or
   - the method is not `GET`/`HEAD` (every POST, including the `/api/v1/*` POST tools).
2. **Cache catalogue API GETs.**
   - `GET` on `/api/v1/search_courses`, `/api/v1/get_courses` and `/api/v1/get_dataset_info`.
   - Eligible for cache; edge TTL and browser TTL **respect origin**. The api sends
     `public, s-maxage=300, stale-while-revalidate=86400`, an ETag and `Cache-Tag: release` (§4.6).
3. **Cache course, template and plan-link pages.**
   - The path starts with `/course/`, `/da/course/`, `/templates`, `/da/templates`, `/p/` or
     `/da/p/`.
   - Eligible for cache. Edge TTL: ignore the origin and use **5 minutes** for 200 and 404 (by
     status code). Don't cache 5xx. Browser TTL: respect origin.
   - Cloudflare's serve-stale-while-revalidating covers the stale-while-revalidate part.
   - §4.6 allows at most 1 hour, as a backstop. Keep 5 minutes until #93 (purge the `release` tag on
     publish and rollback) ships.
   - Caching 404 is safe because `web/proxy.ts` returns 404 only for a real `course_not_found`.
     These pages carry no per-request nonce (`CDN_CACHED`).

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
