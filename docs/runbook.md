# Runbook

Operational notes that are not obvious from the code. Short on purpose: add a section when something has to be set up or run by hand.

## API environment: client IP and feedback

The api sits behind Cloudflare, a tunnel and Traefik (`02-architecture.md` §9.1). The socket peer of
every request is therefore Traefik's address on the Docker network, not Cloudflare's.

| Variable | Meaning |
|---|---|
| `TRUSTED_PROXY_CIDRS` | Comma-separated CIDRs of the reverse proxy directly in front of the api (Traefik's Docker network). Only from a peer inside it are `CF-Connecting-IP`, then the last `X-Forwarded-For` entry, believed; otherwise the peer is the client. **Unset, all visitors share one address**, so the per-IP feedback limit is shared by the whole site and the DTU allow-list never matches. The api logs a warning at startup when it is unset, and once (naming the peer) when a request with `CF-Connecting-IP` arrives from outside it. `CDN_CIDRS` is the deprecated old name. |
| `FEEDBACK_ALLOWLIST_CIDRS` | DTU egress ranges: never rate limited for `report_data_issue` (campus NAT shares a few addresses). |
| `FEEDBACK_RATE_PER_HOUR` | Reports per hour for every other address (default 30). IPv6 is counted per /64. In memory, per replica. |
| `FEEDBACK_DISCORD_WEBHOOK_URL` | Private Turing Council channel for new reports. Unset: no notification. A secret: never commit it. |
| `SITE_URL` | Origin of the web app, used in the links `make_plan_link` returns and in the `approve_url` of owner-approval requests (default `http://localhost:3000`). |
| `PUBLIC_API_URL` | Origin the api is reached at by MCP clients (e.g. `https://compass.example`), used in the `WWW-Authenticate` challenge and the `/.well-known/oauth-protected-resource` document of `/mcp`. **Required unless `APP_ENV` is unset or `development`**: the api refuses to start without it. Never taken from the Host header or `SITE_URL`. Unset in development it advertises `http://localhost:8000`. |
| `APP_ENV` | `development` (default) or anything else (`production`, `staging`): outside development `PUBLIC_API_URL` is mandatory. Production sets `production` (`infra/dokploy/docker-compose.yml`). |
| `INTERNAL_API_SECRET` | Shared secret, **same value on the api and the web**. The web server adds `X-Client-IP` (the visitor's address) and `X-Internal-Auth` (this secret) to its server-side API calls (SSR, server functions); the api believes `X-Client-IP` only when `X-Internal-Auth` matches (constant-time compare). Without it on the api, both headers are ignored; without it on the web, nothing is sent. Never logged. Generate with `openssl rand -hex 32`. The web proxy strips both headers from browser requests. |
| `INTERNAL_PEER_CIDRS` | Optional: when set, a forwarded `X-Client-IP` is also required to come from a peer inside these CIDRs (the web's Docker network). The api refuses to start if `INTERNAL_API_SECRET` is shorter than 32 characters, and logs once at startup whether forwarding is on. `API_URL` on the web must be the internal URL so the secret never crosses Cloudflare. Rotation and threat model: ADR-006. |
| `TRUSTED_CLIENT_IP_HEADER` (web) | `cf-connecting-ip` in production: how the web learns the visitor's address (safe because the origin is reachable through the Cloudflare Tunnel only). `TRUSTED_PROXY=1` trusts the last `X-Forwarded-For` entry instead. With neither, the web has no client key and forwards nothing. |

A malformed CIDR list or limit stops the api at startup with a message naming the variable.
Production passes them in `infra/dokploy/docker-compose.yml`; the full list and the deployment
steps are in [`infra/dokploy/README.md`](../infra/dokploy/README.md).

## Feedback retention (FDB-04)

Feedback rows are deleted after 90 days or when resolved or wontfix. In production a daily Dokploy schedule runs it (`infra/dokploy/README.md`); by hand:

```
just feedback-purge        # or: python -m dtuca.pipeline feedback purge [--days 90]
```

with `DATABASE_URL` set (in production: in the `compass-pipeline` container).

## Database backups and restore (SCAL-04, ADR-007)

Production Postgres is `compass-db` inside the Dokploy compose app (ADR-007). It is backed up
nightly to R2 by Dokploy's compose backup (the app's Backups tab). Setup, restore and the drill are
in [`infra/dokploy/README.md`](../infra/dokploy/README.md#database-backups-and-restore-scal-04-adr-007).
In short:

- **Restore:** take a pre-restore dump to `/backups` first. Then use the compose app → Backups →
  Restore (service `compass-db`, PostgreSQL, db and user `dtuca`), or
  stop `compass-api` and `compass-pipeline`, run
  `gunzip -c <file>.sql.gz | docker exec -i <compass-db container> pg_restore -U dtuca -d dtuca -O --clean --if-exists --single-transaction`,
  then start them again. Restoring over prod needs the maintainer's OK and an Infra
  Change Log row.
- **Never** use "deploy with fresh volumes" or "delete volumes" on the compose app: both delete the
  database. Stop/Start of the app stops the database too. A normal deploy does not touch it.
- **Drill:** quarterly (monthly in the first term), restore the latest R2 file into a throwaway
  `postgres:18` and compare `current_release` and row counts with prod. Log each one here:

| Date | Backup file | Restore time | Result |
|---|---|---|---|

## Starter templates (SHR-05a)

After a release is published: `python -m dtuca.pipeline templates draft --start-year YYYY`, read the report, then `templates review --id <uuid> --approve` for each plan that is fine. Nothing unreviewed is listed or served. Needs a release built after migration 0004 (the normaliser fills `course_study_line.category`).

## Personal access tokens and the authenticated `/mcp` (AGT-07, ACC-05)

`/mcp` (all tools, including `get_me`, `get_plan`, `create_plan`, `edit_plan`, `restore_plan_version`, `set_sharing`, `delete_plan`) accepts only `Authorization: Bearer dtuca_pat_...`; `/mcp/public` is unchanged and needs nothing. Until web sign-in exists (#79) accounts and tokens come from the admin CLI, with `DATABASE_URL` set (migration 0005 applied):

```
python -m dtuca.pipeline users create --display-name "Test Student"        # prints the user id
python -m dtuca.pipeline tokens create --user <user-id> --name laptop --scopes plans:read,plans:write   # prints the token ONCE
python -m dtuca.pipeline tokens list --user <user-id>                      # ids, scopes, last use; never the token
python -m dtuca.pipeline tokens revoke --id <token-id>                     # takes effect on the next request
```

Connect an agent: `claude mcp add --transport http dtu-compass https://<api host>/mcp --header "Authorization: Bearer dtuca_pat_..."`. The sign-in tools are `/mcp` only: their REST routes (`POST /api/v1/get_me`, ...) exist for registry parity but answer 401 `sign_in_tool_not_on_rest` (a personal token is not a web credential) until web sign-in (#79). Cookies are never accepted.

- Only the SHA-256 of a token is stored; a lost token cannot be recovered, create another. `last_used_at` is written at most once a minute per token. Tokens never appear in logs.
- Without a token, `/mcp` answers 401 with `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource"`. That document names **no authorisation server** until the broker decision (#79); clients that cannot run OAuth use a token. A call needing a scope the token lacks is a tool result `insufficient_scope` (HTTP 200), not the 403 challenge of the MCP authorisation spec: write tools are hidden from `tools/list` for read-only tokens and a token's scopes never change; revisit with OAuth step-up (#79).
- Write calls are limited to 5 a second per user, counted in Postgres (`write_rate`; rows older than a minute are removed by the next write). A batch of up to 100 `edit_plan` ops is one call.
- `set_sharing` (to unlisted or public, or grades on) and `delete_plan` only file a `pending_approval` row and return `approve_url` (`<SITE_URL>/approvals/<id>`). The page that approves them is built with web sign-in; until then these rows only expire after 24 hours and nothing applies them.
