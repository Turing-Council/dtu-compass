# Production on Dokploy (Turing Council)

How DTU Compass runs in production (02-architecture §9.1, issue #73): one Dokploy "Docker Compose"
app built from [`docker-compose.yml`](docker-compose.yml), behind Cloudflare. Images are built by
[`.github/workflows/images.yml`](../../.github/workflows/images.yml) on every push to `main` and
pulled from GHCR; nothing is built on the node.

## Topology

```
visitor -> Cloudflare (TLS, cache, WAF) -> Tunnel tunnel-turing-prod (*.turingcouncil.com)
        -> http://dokploy-traefik:80 (entrypoint `web`) -> api:8000 | web:3000
```

- **One host: `compass.turingcouncil.com`** (`PUBLIC_HOST`). The existing proxied wildcard
  `*.turingcouncil.com` CNAME and the tunnel's catch-all ingress already reach Traefik, so no DNS
  change is needed.
- Traefik labels in the compose file route by path: `/api/*`, `/v1/*`, `/mcp`, `/mcp/public`,
  `/.well-known/oauth-protected-resource*`, `/readyz`, `/healthz` and `/openapi.json` go to `api`
  (router priority 100); everything else goes to `web` (priority 1).
  Why one host instead of `api.compass…`: the web already advertises `SITE_URL/mcp/public` on
  `/connect`, `PUBLIC_API_URL` and `SITE_URL` stay the same origin, there's one certificate and one
  set of cache rules, and the api's paths don't clash with any web route.
- **Don't add domains in Dokploy's Domains tab** for this app. The labels handle routing, and
  Dokploy-generated labels would add a second, conflicting set of routers.
- `web` calls the api at `http://compass-api:8000` on the stack's private `internal` network, so
  `INTERNAL_API_SECRET` never goes through Cloudflare (ADR-006). `db` is on `internal` only, with
  no published port.
- Services: `db` (Postgres 18), `migrate` (one-shot on every deploy), `api` (2 uvicorn workers),
  `web`, and `pipeline`. `pipeline` is an idle container that the scheduled jobs exec into, with a
  persistent raw store.

## Environment variables

Set them in the Dokploy app's **Environment** tab. Dokploy writes them to `.env` next to the
compose file. Compose won't start the stack if a required one is missing (`${VAR:?}`).

| Variable | Secret | Required | Value / default |
|---|---|---|---|
| `POSTGRES_PASSWORD` | yes | yes | `openssl rand -hex 32` (hex, so it's safe in the URL) |
| `INTERNAL_API_SECRET` | yes | yes | `openssl rand -hex 32` (≥ 32 chars). Compose gives the same value to api and web |
| `PUBLIC_API_URL` | no | yes | `https://compass.turingcouncil.com` (the api refuses to start without it, since `APP_ENV=production`) |
| `PUBLIC_HOST` | no | no | `compass.turingcouncil.com`. Feeds `SITE_URL`, the Traefik rules and the MCP allowed host/origin |
| `IMAGE_TAG` | no | no | `main`; set a commit SHA to pin or roll back |
| `POSTGRES_USER` / `POSTGRES_DB` | no | no | `dtuca` / `dtuca` |
| `API_WORKERS` | no | no | `2` (about 650 MB each, §9) |
| `TRUSTED_PROXY_CIDRS` | no | no | all RFC 1918 ranges. **Narrow** this to `dokploy-network`'s subnet (Dokploy → Docker → Networks, or `docker network inspect dokploy-network`) |
| `FEEDBACK_DISCORD_WEBHOOK_URL` | **yes** | no | the private Turing Council channel webhook |
| `FEEDBACK_ALLOWLIST_CIDRS` | no | no | DTU egress ranges |
| `FEEDBACK_RATE_PER_HOUR` | no | no | `30` |
| `OPENDATA_BASE_URL` | no | no | base URL of the latest open-data GitHub release assets (CAT-14) |
| `DISCOVER_RATE_PER_MINUTE` / `DISCOVER_ALLOWLIST_CIDRS` | no | no | web-side limits; empty = defaults |

The compose file sets these itself: `APP_ENV=production`, `SITE_URL`, `MCP_ALLOWED_HOSTS`,
`MCP_ALLOWED_ORIGINS`, `SNAPSHOT_CACHE_PATH`, `RAW_STORE_DIR`, `API_URL`, and
`TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip`. That last one is safe because the origin is only
reachable through the tunnel. Store every secret in the Turing Council vault as well (§10 handover).

The web image bakes `SITE_URL` in at build time. It comes from the repo variable `SITE_URL`, with
`https://compass.turingcouncil.com` as the fallback, and is also passed at runtime.

## First deployment (follow-up, via the Dokploy MCP / API)

Dokploy API: `https://dokploy.turingcouncil.com/api/<procedure>` with header `x-api-key: <key>`.
The `dokploy-tc` MCP wraps the same procedures. Field names below are from Dokploy's tRPC API;
check them against `https://dokploy.turingcouncil.com/swagger` if a call is refused.

1. **Images exist and can be pulled.** After this PR merges, the `Images` workflow pushes
   `ghcr.io/turing-council/dtu-compass-{api,web}:main`. New GHCR packages start out private, so
   either set both packages to public (GitHub → org → Packages → package settings → visibility),
   or add a GHCR registry in Dokploy (Settings → Registry) with a read-only `read:packages` token.
2. **Project:** `project-create {name: "dtu-compass", description: "DTU Compass (issue #73)"}`.
   Note the `projectId` and its production `environmentId` (`environment-byProjectId`).
3. **Compose app:** `compose-create {name: "dtu-compass", environmentId, composeType: "docker-compose"}`.
   Then `compose-update {composeId, sourceType: "git", customGitUrl: "https://github.com/Turing-Council/dtu-compass.git", customGitBranch: "main", composePath: "./infra/dokploy/docker-compose.yml"}`.
   The repo is public, so it needs no Git provider. Alternative: `sourceType: "raw"` with
   `composeFile` set to the file's contents.
4. **Environment:** generate the secrets locally and don't print them anywhere:
   `openssl rand -hex 32` twice, for `POSTGRES_PASSWORD` and `INTERNAL_API_SECRET`. Then
   `compose-saveEnvironment {composeId, env: "POSTGRES_PASSWORD=…\nINTERNAL_API_SECRET=…\nPUBLIC_API_URL=https://compass.turingcouncil.com\nPUBLIC_HOST=compass.turingcouncil.com"}`.
   Put both secrets in the vault.
5. **Domains:** none. Routing comes from the labels (see Topology).
6. **Deploy:** `compose-deploy {composeId}`, then watch it with `deployment-allByCompose` /
   `compose-readLogs`. `migrate` must exit 0. `api` stays *unhealthy* (`/readyz` 503) and Traefik
   doesn't route to it until the first release is published. That's expected.
7. **First release** (polite fetch of the current year from DTU plus the cached v1 history; this
   takes a while). Run it in the `pipeline` container, either from a Dokploy schedule with "Run
   now" (below) or from the container's terminal in the Dokploy UI:
   ```
   python -m dtuca.pipeline run --sources v1,info,grades,evals --years 2020-2021..2026-2027 --publish
   ```
   It exits 0 when validation passes and the release is live. The api picks it up within 30 s
   and turns healthy. On exit 1, read the report and don't use `--force` without the maintainer.
   Then draft the starter templates (runbook "Starter templates"):
   `python -m dtuca.pipeline templates draft --start-year 2026`, review, and approve.
8. **Smoke test** from any machine: `just smoke https://compass.turingcouncil.com`
   (= `scripts/smoke.sh`). Set `EXPECT_RELEASE=<id>` to also check the release id.
9. **Schedules and backups** (below), then the **Cloudflare cache rules** (below).

Later deploys: merging to `main` rebuilds the images; run `compose-deploy` again, or wire Dokploy's
deploy webhook into `images.yml` as a later step. **Roll back:** set `IMAGE_TAG=<previous sha>`
and redeploy. A bad dataset is rolled back with `python -m dtuca.pipeline rollback` in `pipeline`.

## Scheduled jobs (Dokploy → the compose app → Schedules)

Each one is type "Docker Compose", runs in the named service, shell `sh`, timezone Europe/Copenhagen.
API: `schedule.create {name, scheduleType: "compose", composeId, serviceName, shellType: "sh", command, cronExpression, enabled: true}`,
and run it once with `schedule.runManually {scheduleId}`.

| Name | Service | Cron | Command |
|---|---|---|---|
| feedback-purge (FDB-04) | `pipeline` | `30 3 * * *` | `python -m dtuca.pipeline feedback purge` |
| pipeline-refresh (PIPE-08) | `pipeline` | `0 4 * * 1` | `python -m dtuca.pipeline run --sources v1,info,grades,evals --years 2025-2026..2026-2027 --publish` |
| pg-dump (SCAL-04) | `db` | `0 2 * * *` | `pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > /backups/dtuca-$(date +%F).dump && find /backups -name '*.dump' -mtime +30 -delete` |

- **pipeline-refresh:** weekly during registration periods; outside them change the cron to monthly (`0 4 1 * *`, PIPE-08).
  Raw pages younger than 7 days aren't refetched, and the run lock stops two runs overlapping.
  Since v1 is pinned in the live release, the refresh continues with it.
- **Backups:** the dump lands on the `db-backups` volume on the same node. That isn't enough for
  SCAL-04, which needs an off-provider copy in R2 (EU) and WAL archiving for the 15-minute RPO
  (§9.1). Add those, plus the restore drill, as a follow-up. Restore:
  `pg_restore -U dtuca -d dtuca --clean /backups/<file>.dump` in `db`, then restart `api`.

## Cloudflare (zone turingcouncil.com)

DNS and tunnel: no change (wildcard CNAME, catch-all ingress). These cache rules go under
**Caching → Cache Rules**. They are security boundaries (02-architecture §4.6, §9.1), so they also
belong in OpenTofu (`infra/cloudflare/`, not written yet):

1. **Cache course, template and plan-link pages**: host `compass.turingcouncil.com` and the URI
   path starts with `/course/`, `/da/course/`, `/templates`, `/da/templates`, `/p/` or `/da/p/`.
   Eligible for cache; edge TTL: ignore origin, 1 h for 200 and 404 (status-code TTL), **no cache
   for 5xx**; browser TTL: respect origin. These pages carry no per-request nonce (`web/proxy.ts`
   `CDN_CACHED`).
2. **Never cache**: the URI path starts with `/s/`, `/plan`, `/da/plan`, `/api/`, `/v1/`, `/mcp`,
   `/.well-known/` or `/readyz`. Bypass cache. Place it *before* rule 1. POSTs are never cached
   anyway, but the rule keeps it explicit.

Also: Cloudflare Access on `dokploy.turingcouncil.com` (§9.1), and an off-host uptime check on
`/readyz` and `/mcp/public` (§10).

## Verify

```
just smoke https://compass.turingcouncil.com
```

This checks: `/readyz` is ready (with the release id), `/api/v1/search_courses?query=02105` finds
02105, `/mcp/public` `tools/list` returns tools, `/mcp` without a token answers 401 with
`resource_metadata`, `/.well-known/oauth-protected-resource` responds, `/`, `/course/02105` and
`/da/course/02105` return 200 with a CSP header (and print `CF-Cache-Status`), and `/plan` is
never a cache HIT.
