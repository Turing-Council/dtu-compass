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
| `API_RATE_LIMIT_PER_MINUTE` | Per-client limit on every tool call over REST and MCP (SEC-03), in cost units a minute (a plain lookup 1, free-text `search_courses`/`recommend_courses` 3 or more; burst up to one minute's worth). **Unset or 0: off (the default).** IPv6 is counted per /64. In memory, per api process. Over the limit: 429 `rate_limited` with `Retry-After` on REST, an `is_error` result on MCP. Enable only as described below. |
| `API_RATE_ALLOWLIST_CIDRS` | DTU egress ranges never limited by `API_RATE_LIMIT_PER_MINUTE`. Unset: `FEEDBACK_ALLOWLIST_CIDRS` is used. |
| `FEEDBACK_DISCORD_WEBHOOK_URL` | Private Turing Council channel for new reports. Unset: no notification. A secret: never commit it. |
| `SITE_URL` | Origin of the web app, used in the links `make_plan_link` returns and in the `approve_url` of owner-approval requests (default `http://localhost:3000`). |
| `PUBLIC_API_URL` | Origin the api is reached at by MCP clients (e.g. `https://compass.example`), used in the `WWW-Authenticate` challenge and the `/.well-known/oauth-protected-resource` document of `/mcp`. **Required unless `APP_ENV` is unset or `development`**: the api refuses to start without it. Never taken from the Host header or `SITE_URL`. Unset in development it advertises `http://localhost:8000`. |
| `OIDC_ISSUER` | Council Keycloak issuer, e.g. `https://id.turingcouncil.com/realms/turing-council` (ADR-010). Set: `/mcp` also accepts its access tokens (audience `{PUBLIC_API_URL}/mcp`, scopes `compass.plans.read`/`compass.plans.write`), and the metadata document and `WWW-Authenticate` name it. **Unset (the default): personal access tokens only; unsetting it is the rollback.** Must be `https://` outside development. The api fetches the issuer's discovery document and JWKS; if they can't be fetched, OAuth calls get 503 and PATs keep working. Passed through to compass-api by `infra/dokploy/docker-compose.yml`. Web sign-in (`AUTH_ENABLED`) needs it too. |
| `AUTH_ENABLED` | `true` turns on web sign-in (#87, `dtuca/api/web_auth.py`): `/api/auth/login`, `/callback`, `/logout`, `/me`, and the sign-in tools' REST routes for a signed-in browser. **Unset or anything but `true`/`1`/`yes` (the default): none of those routes exist and nothing changes; turning it off is the rollback** (local plans are unaffected). When on, the api refuses to start without `OIDC_ISSUER`, `OIDC_WEB_CLIENT_SECRET`, `DATABASE_URL` and a valid `SESSION_ENCRYPTION_KEY`, and outside development without an `https://` `SITE_URL`. The Keycloak client must list `{SITE_URL}/api/auth/callback` as redirect URI. Sign-out ends the Keycloak session server-side (refresh token + client secret to its logout endpoint), so no post-logout redirect URI is needed. `/api/auth/login` and `/callback` count against `API_RATE_LIMIT_PER_MINUTE`. |
| `OIDC_WEB_CLIENT_ID` | The web's confidential Keycloak client (default `dtu-compass-web`). Its access tokens need the audience `dtu-compass-api`. |
| `OIDC_WEB_CLIENT_SECRET` | That client's secret. A secret: never commit it. |
| `SESSION_ENCRYPTION_KEY` | Fernet key that encrypts the council refresh token in `web_session` (kept only to end the Keycloak session at sign-out) and the 30-minute sign-in cookie: `python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'`. A secret. **Rotation:** set `new,old` (comma-separated; the first encrypts, all decrypt), and drop the old key after 12 hours (the longest session). Dropping a key early signs nobody out (sessions are looked up by the hash of the cookie), but sign-ins in progress fail once and sign-out then skips Keycloak's logout. Session cookie: `__Host-dtuca_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`); with an `http://` `SITE_URL` (development only) it is `dtuca_session` without `Secure`. In development the web forwards `/api/auth/*` to `API_URL` (`web/proxy.ts`), so sign-in works on `http://localhost:3000`. |
| `APP_ENV` | `development` (default) or anything else (`production`, `staging`): outside development `PUBLIC_API_URL` is mandatory. Production sets `production` (`infra/dokploy/docker-compose.yml`). |
| `LLM_BASE_URL` | The built-in assistant's OpenAI-compatible Chat Completions endpoint, the part before `/chat/completions` (e.g. `https://<host>/v1`). Any provider or self-hosted server whose model supports streaming tool calls. **Unset: the assistant is off** and `POST /api/assistant/…` answers 503 `assistant_not_configured`; nothing else changes. |
| `LLM_MODEL` | Model (or deployment) name sent with every request. Required when `LLM_BASE_URL` is set. |
| `LLM_API_KEY` | Sent as `Authorization: Bearer …`; leave empty for a server without keys. A secret: never commit it, never logged. |
| `LLM_PRICE_INPUT_EUR_PER_MTOK` / `LLM_PRICE_OUTPUT_EUR_PER_MTOK` | The endpoint's price in EUR per million input / output tokens, 0 to 1000 (convert from the provider's price list; `0` for a free self-hosted model). **Required when `LLM_BASE_URL` is set**: the api refuses to start without them, so no endpoint runs unpriced. |
| `LLM_MONTHLY_BUDGET_EUR` | Deployment-wide spend cap per calendar month (UTC), default `40`, at most 100000. Deleted accounts' spend stays counted. Reached: every user gets 429 `assistant_budget_exhausted` until the 1st (COST-02). |
| `LLM_MAX_TOKENS_PARAM` | How the output cap (4,096 tokens a model call) is sent: `max_completion_tokens` (default, current OpenAI spec) or `max_tokens` (older servers). Either way the api also cuts a reply off after ~16k characters and a model call after 120 s. |
| `LLM_STREAM_USAGE` | `true` (default) asks for token usage in the stream (`stream_options.include_usage`); `false` for a server that refuses it. Without reported usage the api estimates it (3 characters a token), so the quotas still hold. |
| `LLM_STRICT_TOOLS` | `true` (default) sends tool definitions with `strict: true`; `false` leaves the key out for a server that refuses it. |
| `LLM_USER_DAILY_TOKENS` | Per-user cap of input + output tokens per UTC day, default `300000`: every model call carries ~15k tokens of tool definitions, so a turn with a few tool calls is ~50–80k (COST-02's 50k would stop most users after one question). Reached: 429 `assistant_quota_exceeded`. Usage is in `llm_usage_daily`. |
| `INTERNAL_API_SECRET` | Shared secret, **same value on the api and the web**. The web server adds `X-Client-IP` (the visitor's address) and `X-Internal-Auth` (this secret) to its server-side API calls (SSR, server functions); the api believes `X-Client-IP` only when `X-Internal-Auth` matches (constant-time compare). Without it on the api, both headers are ignored; without it on the web, nothing is sent. Never logged. Generate with `openssl rand -hex 32`. The web proxy strips both headers from browser requests. |
| `INTERNAL_PEER_CIDRS` | Optional: when set, a forwarded `X-Client-IP` is also required to come from a peer inside these CIDRs (the web's Docker network). The api refuses to start if `INTERNAL_API_SECRET` is shorter than 32 characters, and logs once at startup whether forwarding is on. `API_URL` on the web must be the internal URL so the secret never crosses Cloudflare. Rotation and threat model: ADR-006. |
| `SENTRY_DSN` | Turns on Sentry errors and tracing (OPS-03); unset or blank, Sentry is off. No request bodies, cookies or client IPs are sent; plan-link, share-slug and webhook-token strings are redacted. A secret: never commit it. |
| `SENTRY_ENVIRONMENT` | Environment tag; unset, Sentry shows `production`. |
| `SENTRY_TRACES_SAMPLE_RATE` | Share of requests traced, 0 to 1 (default 0.01); anything else stops the api at startup. `/healthz` and `/readyz` are never traced. `SENTRY_RELEASE` is not set at runtime: it is baked into the image at build time (build arg), passed by CI (`images.yml`, the git SHA). |
| `TRUSTED_CLIENT_IP_HEADER` (web) | `cf-connecting-ip` in production: how the web learns the visitor's address (safe because the origin is reachable through the Cloudflare Tunnel only). `TRUSTED_PROXY=1` trusts the last `X-Forwarded-For` entry instead. With neither, the web has no client key and forwards nothing. |

### Turning on the per-client tool limit

The limit keys on the client address the api resolves, so turn it on only when that address is
per visitor; otherwise all of Traefik's or the web's traffic shares one bucket and real users get
429s.

0. (Done 01/12/2026.) Pass `API_RATE_LIMIT_PER_MINUTE` and `API_RATE_ALLOWLIST_CIDRS` through in the compass-api
   `environment:` list of `infra/dokploy/docker-compose.yml` (an `infra/` change: needs the
   maintainer's approval). Until then, setting them in Dokploy does nothing and the startup log
   says "rate limit off".
1. `TRUSTED_PROXY_CIDRS` is set and no "outside TRUSTED_PROXY_CIDRS" warning appears in the api log.
2. `INTERNAL_API_SECRET` is set on both api and web (startup log: "web-forwarded client IPs ... are
   trusted") and the web has `TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip`.
3. `API_RATE_ALLOWLIST_CIDRS` (or `FEEDBACK_ALLOWLIST_CIDRS`) lists DTU's egress ranges, since a
   whole campus shares a few NAT addresses.
4. Start generous, e.g. `API_RATE_LIMIT_PER_MINUTE=600` (about 10 units/s, SEC-03), check the
   startup log says "per-client tool rate limit on", and watch for `rate_limited` responses before
   tightening. Each api process counts on its own, so the effective limit is this setting ×
   `API_WORKERS` (default 2) × api replicas.
   To turn it off again, unset it or set 0 and redeploy.

A malformed CIDR list or limit stops the api at startup with a message naming the variable.
Production passes them in `infra/dokploy/docker-compose.yml`; the full list and the deployment
steps are in [`infra/dokploy/README.md`](../infra/dokploy/README.md).

### Turning on the assistant (AGT-06, COST-02)

1. `LLM_*` are passed through in the compass-api `environment:` list of
   `infra/dokploy/docker-compose.yml` (since #155); set them in Dokploy → dtu-compass → Environment.
2. Web sign-in must be on (`AUTH_ENABLED`): the assistant answers only signed-in browsers,
   same-origin requests only. Set `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` and both prices; check the startup log says
   "assistant on". Set the provider's own data retention to 30 days or less and opt out of training
   (PRIV-05): the api stores no conversation, only per-user token counts.
3. Each model call reserves its estimated input plus 4,096 output tokens before it starts and is
   corrected to the reported usage after, so the daily cap and the monthly budget are exceeded by at
   most one model call, however many requests run at once. Spend so far this month:
   `SELECT sum(cost_eur) FROM llm_usage_daily WHERE day >= date_trunc('month', now() AT TIME ZONE 'UTC')::date`.
4. Each api process runs at most 50 assistant turns at once (PERF-04's 100 per deployment with
   `API_WORKERS=2` and one replica; change `MAX_STREAMS` in `backend/dtuca/api/assistant.py` with
   either). Over that: 429 `assistant_busy`.
5. A change the assistant makes to the title, description or other details (`set_meta`) of a plan
   that is not private is not applied: it becomes a `pending_approval` row with action `edit`
   (AGT-08), like making a plan public; the owner approves it on `/approvals`. Item edits and every
   edit of a private plan apply directly.

6. Budget alerts (COST-02): after each model call the month's spend is compared with
   `LLM_MONTHLY_BUDGET_EUR`, and the first call to reach 50, 80 and 100 % sends one warning each
   per UTC month (log line plus a Sentry message when `SENTRY_DSN` is set; fingerprint
   `assistant-budget-alert` + the percentage, so each level is one Sentry issue). Sent rows live in
   `llm_budget_alert`; a new month starts afresh. Alerts are at most once: the row is committed
   before the message is sent, so a crash in between loses that one alert (check the spend query).
   - 50 %: informational; check the spend is on pace (query in step 3), nothing to do.
   - 80 %: decide now whether to raise the budget or let the assistant stop for the rest of the month.
   - 100 %: every user gets 429 `assistant_budget_exhausted` until the 1st (UTC).
   - Raise or lower the budget: change `LLM_MONTHLY_BUDGET_EUR` in Dokploy and redeploy; it applies
     at once. Raising it mid-month does not resend a level already sent; lowering it below the spend
     sends the not-yet-sent levels on the next model call, and the assistant stops.

## Sentry (OPS-03, ADR-009)

- Where: Sentry org `turing-development-hub` (EU, `https://de.sentry.io`), projects `dtu-compass-api` and `dtu-compass-web`.
- Env vars: the `SENTRY_*` rows in the tables above. Release = git SHA, baked into both images by the Images workflow.
- Source maps: the web image build uploads them and creates the release when the `SENTRY_AUTH_TOKEN` repo secret is set (BuildKit secret, never in a layer). Unset, CI logs a notice and skips it.
- Rotate `SENTRY_AUTH_TOKEN`: `sentry token create ...`, `gh secret set SENTRY_AUTH_TOKEN`, then revoke the old token in Sentry (Settings, Auth Tokens).
- Rotate a DSN: add a new client key in the project, update `SENTRY_DSN` in Dokploy, redeploy, then disable the old key.
- Test issues: resolve them after a check.

## Search engine indexing: sitemap submission (CRS-12)

Manual, once, with the maintainer's Google and Microsoft accounts (an agent cannot do it). The sitemap is `https://compass.turingcouncil.com/sitemap.xml` (static pages, `/plan` and every current course in en and da with hreflang); `robots.txt` already points to it.

- **Google Search Console**: add `compass.turingcouncil.com` as a property (domain property by DNS TXT record in Cloudflare, or URL-prefix property by HTML tag). Then Sitemaps, enter `sitemap.xml`, Submit. Status should read "Success" with about 3,500 discovered pages (about 1,750 courses x 2 languages, plus the static pages).
- **Bing Webmaster Tools**: sign in, "Import from Google Search Console" (simplest) or add the site manually and verify; then Sitemaps, Submit `https://compass.turingcouncil.com/sitemap.xml`.
- **Check coverage** (a week after, then monthly): Search Console, Pages: "Indexed" should approach the sitemap count. `/search`, `/compare` and the account pages are `noindex` on purpose and show under "Excluded by noindex". Use URL Inspection on one course to see the Course and Breadcrumb markup, and the Rich Results Test (`search.google.com/test/rich-results`) on a course URL. Check one share image with `curl -I <og:image URL from the course page>`: 200 `image/png`.
- After a big catalogue refresh nothing needs resubmitting; the sitemap is rendered per request and Google re-reads it.

## CDN cache purge on publish and rollback (PERF-03, §4.6)

Cloudflare caches course and template pages and the catalogue GETs under the cache tag `release`. After `publish` or `rollback` (including `run --publish` and `import --publish`) the pipeline waits until `/readyz` answers with the new release id and nothing else for about 40 s (each api worker, `API_WORKERS`, has its own snapshot that polls the database every 30 s, and `/readyz` hits a random one), then purges the tag. If that does not happen within 120 s it warns, logging the last id it saw, and purges anyway.

| Variable (pipeline container) | Meaning |
|---|---|
| `CLOUDFLARE_PURGE_TOKEN` | Secret. A Cloudflare API token with only `Zone > Cache Purge` on the compass zone. Never commit it or log it. |
| `CLOUDFLARE_ZONE_ID` | The zone id of the compass domain (Cloudflare dashboard, zone overview). |
| `API_READYZ_URL` | Where the pipeline reaches the api's readiness endpoint: `http://compass-api-internal:8000/readyz` in the Dokploy stack. |

- Off unless all three are set (one info line in the log). Purging is best effort: a failure or timeout is logged as a warning and never fails the publish or rollback; the 5 minute `s-maxage` is the backstop, so stale pages last at most that long.
- Purge by hand: `curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"tags":["release"]}' https://api.cloudflare.com/client/v4/zones/$ZONE/purge_cache`.
- Pages carry `Cache-Tag: release` from `web/next.config.ts` (course and template routes, `/da/…` too), the catalogue API GETs from `backend/dtuca/api/rest.py`. `/plan`, `/s/*` and anything per-user never carry it.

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
- **WAL archiving (15-minute RPO):** `compass-db` archives WAL to
  `s3://turing-backups-prod/dtu-compass/wal-g/` with WAL-G once `WALG_S3_PREFIX` and the
  `WALG_AWS_*` variables are set (off until then), plus a weekly `walg-backup` schedule for base
  backups. Setup, verification and point-in-time restore: README, "WAL archiving and
  point-in-time recovery".
- **Archive alert:** the hourly `archive-check` schedule (`compass-pipeline`) fails and checks in
  "error" to the Sentry cron monitor `ARCHIVE_MONITOR_SLUG` when WAL archiving fails. Set it up
  before `WALG_S3_PREFIX`. On an alert, or after any R2 key change, check by hand (in the
  `compass-db` terminal):
  `psql -U dtuca -d dtuca -c "select archived_count, last_archived_time, failed_count, last_failed_time from pg_stat_archiver"`.
  `failed_count` growing or `last_failed_time` after `last_archived_time` means WAL is piling up
  in `pg_wal` and will fill the disk: fix the key or endpoint first, or empty `WALG_S3_PREFIX` and
  deploy to stop archiving. `gosu postgres wal-g backup-list` shows the base backups (newest ≤ 7
  days old).
- **Drill:** the Restore drill workflow runs monthly (quarterly after the first term) and on
  demand: it restores the newest dump and, once `DRILL_WALG_PREFIX` is set, the newest WAL-G
  backup plus WAL into throwaway containers and checks the live release and course count. It is
  a no-op until the maintainer decides where production personal data may be restored (PRIV-01,
  README "Restore drill"); until then do the drill by hand on an EU machine. Read its job summary
  and log each run here:

| Date | Backup file | Restore time | Result |
|---|---|---|---|

## Deploys and rollback (ADR-008)

A merge to `main` deploys itself: the Images workflow builds both images, moves `:main`, then
calls Dokploy's `compose.deploy`. Check the `deploy` job in Actions and the compose app's
Deployments tab. Roll back by setting `IMAGE_TAG=<old full sha>` in the Dokploy Environment tab
and deploying; remove it to follow `main` again. Never re-run an old Images run to roll back:
it neither moves `:main` nor deploys once its commit is no longer the head of `main`. A deploy kills a running pipeline job (see
below). Setup and details: `infra/dokploy/README.md`, "Deploy on merge".

**Rolling back past a migration** needs one step first. The old image runs its own migrations and
stops at a revision it does not know (`Can't locate revision identified by '0011'`), so the api
does not start. Before you set `IMAGE_TAG`, set the revision to the last one the old image knows
(the newest file in `backend/dtuca/db/alembic/versions/` at that commit). For an image from before
`0011`, in the `compass-db` terminal:

```
psql -U dtuca -d dtuca -c "update alembic_version set version_num = '0010'"
```

This is for `0011` only: it adds a column that the old code ignores, and it can run again when you
return. Read any other migration before you do the same. Do not use `alembic downgrade 0010`: it
drops the column with every thesis in it. With the step above, the theses stay in the database. While the old code runs, and after you return:

- A plan version written by the old code has no thesis, so the history shows it as removed and
  restoring that version removes it. The plan itself keeps it.
- The old server refuses a plan link that holds a thesis (`invalid_plan_link`). Other links open.

## Load test (PERF-01, PERF-02)

`scripts/load/` has the k6 script and how to run it: [`scripts/load/README.md`](../scripts/load/README.md). Non-production targets only.

## Refreshing the catalogue (PIPE-08)

The first release is built from v1 only (`infra/dokploy/README.md`, "First release"). Later
refreshes fetch the live DTU pages of the **current year only** into the raw store, then build a
**full** release from the store (v1 history plus the live pages), so no older year drops out:

```
python -m dtuca.pipeline fetch --sources info,grades,evals --years 2026-2027
python -m dtuca.pipeline run --no-fetch --sources v1,info,grades,evals --years 2020-2021..2026-2027 --publish
```

`run` needs `DATABASE_URL`, both read `RAW_STORE_DIR`; the `compass-pipeline` container sets them
(`/data/raw-store`). Keep to this shape:

- **`run` always gets `--no-fetch` and the full year range.** Without `--no-fetch` it would fetch
  every year in `--years` live from DTU. With a shorter range the release lacks the older years,
  validation stops it (more than 5 % of the live release's offerings lost) and nothing is published.
- **`--sources v1` stays in the list.** The v1 files are in the raw-store volume from the first
  release and are checked against the manifest again on every run.

What the refresh release changes compared to the v1-only one (checked on a real raw store with
live 2026-2027 pages on top of a v1-only release: no offering lost, no duplicate key, validation OK):

- **Years that have v1 data only** keep the same offerings, text, grades and evaluation counts.
  Three things improve, all by design (`sources/v1/load.py`): ECTS 15 becomes 1,5 where a live page
  of the same code says so; a code that the live current-year list shows is no longer flagged
  `discontinued` in older years; teacher names that v1 ran together are split and linked to
  phone-book ids more often.
- **The current year**: a live page replaces v1's whole row per (year, code), v1 only fills codes
  we did not fetch. The live text uses another markup than v1's (`\n` and `<ul>` instead of `<br>`
  and `- `).
- **Grades** are merged per (code, exam term), live wins. `fetch --years 2026-2027` covers the
  exam periods of that year only (`Winter-2026`, `Summer-2027`); older terms stay as v1 has them,
  or come from live pages if their period is in the store. Where both exist, live agrees with v1 in
  almost every term (1629 of 1668 in the check), differs in the "absent" column in nearly all the
  rest (v1 leaves out "Ikke godkendt"), and marks terms of at most three students as hidden, which
  v1 cannot tell from "no exam".
- **Evaluations** are searched per course, and a search returns every term of that course, so
  older terms of the current year's courses come from live pages too. A semester's v1 evaluation
  is dropped when we have any live evaluation of that code in it: v1 folded the 3-week periods
  into autumn and spring, live shows them as their own terms (`jan`, `jun`, `jul`, `aug`). Same
  counts, new term label. Courses that are not in the current year keep v1's labels.

### When to run it

| Run | When | What to fetch |
|---|---|---|
| New course pages | Weekly while next year's courses are being published and registration is open, monthly otherwise | `--sources info` |
| Grades | After each exam period's results are out (`Winter-YYYY`, `Summer-YYYY`) | `--sources grades` |
| Evaluations | After each term's evaluation results are out | `--sources evals` |

The `run` line is always the same: it reads everything in the store, whatever the last `fetch`
touched. `fetch` skips pages fetched less than `--max-age` ago (default `7d`); `--max-age 0s`
fetches everything again. A weekly cron fetches each page at about the same time of day, so with
the default roughly half the pages are a little under 7 days old and are skipped: give a weekly
fetch `--max-age 6d`. A failed or interrupted `fetch` can simply be started again: pages already
stored are skipped.

**Rollover to the next academic year.** The years in the Dokploy schedules and in the commands
above are written out, so they must be edited by hand at rollover, in this order:

1. When DTU publishes next year's course pages (around spring), add the new year to `fetch --years`
   (`--years 2026-2027,2027-2028`). A year that is not named is never fetched, so this has to come
   first.
2. Once the new year's pages are in the store, extend the end of `run --years` to it
   (`2020-2021..2027-2028`). Before that, keep `run` as it was: a year without pages gives no
   `discontinued` flags (a warning in the report).
3. When the old year's summer grades are in (`Summer-YYYY`, fetched for the year you name), drop the
   old year from `fetch --years`. Its pages stay in the store and in every later release, because
   the `run` range keeps it.

### Run it detached

From the Dokploy server terminal, so closing the terminal does not stop it. The log goes to the
raw-store volume (a file next to the page folders does no harm):

```
C=$(docker ps -q --filter name=compass-pipeline)
docker exec -d "$C" sh -c '{ date; python -u -m dtuca.pipeline fetch --sources info,grades,evals --years 2026-2027 \
  && python -u -m dtuca.pipeline run --no-fetch --sources v1,info,grades,evals --years 2020-2021..2026-2027 --publish; \
  echo "exit $?"; date; } > /data/raw-store/refresh-$(date +%F).log 2>&1'
docker exec "$C" sh -c 'tail -f "$(ls -t /data/raw-store/refresh-*.log | head -1)"'
```

The log ends with `exit 0` and "release N is now live". Exit 1 means validation failed and the
release stays a candidate (read the report; no `--force` without the maintainer), 3 means another
run holds the lock. Do not redeploy or restart `compass-pipeline` while it runs. Every merge to
`main` redeploys production (ADR-008) and recreates `compass-pipeline` when its image changed, so
hold merges until the log ends, or start the run again afterwards (fetched pages are kept, the
lock is released).

### Suggested Dokploy schedules

Service `compass-pipeline`, shell `sh`, Europe/Copenhagen (see `infra/dokploy/README.md`):

| Name | Cron | Command |
|---|---|---|
| catalogue-info | `0 4 * * 1` (outside registration, instead of weekly: `0 4 15 * *`) | `{ python -m dtuca.pipeline fetch --sources info --years 2026-2027 --max-age 6d && python -m dtuca.pipeline run --no-fetch --sources v1,info,grades,evals --years 2020-2021..2026-2027 --publish; } > /data/raw-store/refresh-info.log 2>&1` |
| catalogue-results | `0 14 1 * *` | the same with `--sources grades,evals` (default `--max-age`) in `fetch` and `refresh-results.log` |

Keep the schedules apart. Only `run` takes the run lock; `fetch` does not, so two overlapping jobs
both fetch (twice the requests to DTU) and the second `run` exits 3 without publishing. That is why
the monthly job is at 14:00 on the 1st, ten hours after the weekly one, and the monthly
replacement for the weekly job is on the 15th. If a run takes longer than the gap, move one of them.

Do not schedule evaluations weekly: with the default `--max-age` every evaluation page of every
current course would be fetched again each week.

## Starter templates (SHR-05a)

After a release is published: `python -m dtuca.pipeline templates draft --start-year YYYY`, read the report, then `templates review --id <uuid> --approve` (or `--programme <study line code> --start-year YYYY` in place of `--id`) for each plan that is fine. A new draft's id is deterministic (uuid5 of programme and start term). Review sheets for the first drafts: `docs/review/starter-templates/`. Nothing unreviewed is listed or served. Needs a release built after migration 0004 (the normaliser fills `course_study_line.category`).

## Personal access tokens and the authenticated `/mcp` (AGT-07, ACC-05)

`/mcp` (all tools, including `get_me`, `get_plan`, `create_plan`, `edit_plan`, `restore_plan_version`, `set_sharing`, `delete_plan`) accepts only `Authorization: Bearer dtuca_pat_...`; `/mcp/public` is unchanged and needs nothing. Until web sign-in exists (#79) accounts and tokens come from the admin CLI, with `DATABASE_URL` set (migration 0005 applied):

```
python -m dtuca.pipeline users create --display-name "Test Student"        # prints the user id
python -m dtuca.pipeline tokens create --user <user-id> --name laptop --scopes plans:read,plans:write   # prints the token ONCE
python -m dtuca.pipeline tokens list --user <user-id>                      # ids, scopes, last use; never the token
python -m dtuca.pipeline tokens revoke --id <token-id>                     # takes effect on the next request
```

With web sign-in on (`AUTH_ENABLED`), students make, list and revoke their own tokens on `/account` (`create_personal_token`, `list_personal_tokens`, `revoke_personal_token`: web-only tools, never on `/mcp`, for a token or the assistant). Creating one needs a council sign-in within the last 10 minutes (else `/api/auth/login?reauth=1`), and a user can have at most 10 unrevoked tokens (409 `too_many_tokens`) and create at most 20 in any 24 hours (429 `token_rate_limited`); the admin CLI is not capped. The CLI above stays for accounts without web sign-in and for revoking on a student's behalf (`tokens list --user` finds the id).

Connect an agent: `claude mcp add --transport http dtu-compass https://<api host>/mcp --header "Authorization: Bearer dtuca_pat_..."`. The sign-in tools are `/mcp` only: their REST routes (`POST /api/v1/get_me`, ...) exist for registry parity but answer 401 `sign_in_tool_not_on_rest` (a personal token is not a web credential) until web sign-in (#79). Cookies are never accepted.

- Only the SHA-256 of a token is stored; a lost token cannot be recovered, create another. `last_used_at` is written at most once a minute per token. Tokens never appear in logs.
- Without a token, `/mcp` answers 401 with `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource"`. That document names **no authorisation server** until the broker decision (#79); clients that cannot run OAuth use a token. A call needing a scope the token lacks is a tool result `insufficient_scope` (HTTP 200), not the 403 challenge of the MCP authorisation spec: write tools are hidden from `tools/list` for read-only tokens and a token's scopes never change; revisit with OAuth step-up (#79).
- Write calls are limited to 5 a second per user, counted in Postgres (`write_rate`; rows older than a minute are removed by the next write). A batch of up to 100 `edit_plan` ops is one call.
- `set_sharing` only closes a plan (private, grades off, new slug) and applies at once; plans are shared by link only (ADR-017). Called by an agent (MCP or the assistant), `delete_plan` only files a `pending_approval` row and returns `approve_url` (`<SITE_URL>/approvals/<id>`). With web sign-in on (`AUTH_ENABLED`), the owner opens that page signed in and approves or rejects (`list_approvals`, `decide_approval`: web-only tools, never on `/mcp` or for the assistant). Approving needs a council sign-in within the last 10 minutes (`web_session.auth_time`, migration 0009); an older one is sent through `/api/auth/login?reauth=1` (Keycloak `prompt=login`) and back. A request expires after 24 hours; an approved `edit` that no longer fits the plan is marked `stale` and changes nothing. A request to share from before ADR-017 (`publish`, `unlist`, `share_grades`) can only be rejected; approving it answers 409 `shared_by_link_only`. Without web sign-in nothing applies them and they just expire. The owner's own web session (REST with the session cookie) deletes directly, without a row. Open requests: `SELECT action, requested_by_kind, client_id, created_at FROM pending_approval WHERE decided_at IS NULL AND expires_at > now();`.

## Go live with council sign-in (ADR-010, #87; AGT-07, ACC-02, ACC-04, AGT-08)

Do this once the council Keycloak is running. One step at a time: each step has a check and an undo.

**Before you start**

- `id.turingcouncil.com` deployed, realm `turing-council` applied from `Turing-Council/identity`, and its Access policy in place (the admin paths only; the discovery and JWKS URLs stay public).
- The `dtu-compass-web` client exists and you have its secret (from the identity repo's bootstrap output, not from an agent). `dtu-compass-mcp` exists too.
- The S5 spike (shared MCP OAuth with Claude and ChatGPT against the test realm) passed.
- `AUTH_ENABLED` and `OIDC_*` are in the compass-api `environment:` list of `infra/dokploy/docker-compose.yml` (they are, and so are `LLM_*`).

**Env lines** (Dokploy → dtu-compass → Environment; names only, values in `infra/dokploy/README.md`)

| Name | Value comes from |
|---|---|
| `OIDC_ISSUER` | `https://id.turingcouncil.com/realms/turing-council` (the realm's discovery `issuer`, no trailing slash) |
| `AUTH_ENABLED` | `true` |
| `OIDC_WEB_CLIENT_ID` | leave unset (default `dtu-compass-web`) |
| `OIDC_WEB_CLIENT_SECRET` | the `dtu-compass-web` secret |
| `SESSION_ENCRYPTION_KEY` | a new Fernet key: `python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'` (keep it in the council password manager) |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_PRICE_INPUT_EUR_PER_MTOK`, `LLM_PRICE_OUTPUT_EUR_PER_MTOK` | the chosen provider (S6) |

**Order**

1. Set `OIDC_ISSUER` only. Redeploy.
2. `OIDC_ISSUER=… PUBLIC_API_URL=https://compass.turingcouncil.com scripts/smoke-auth.sh` (needs curl and jq; reads nothing secret). Checks (a) the realm's discovery document and its `issuer`, (b) `/.well-known/oauth-protected-resource` names it and `compass.plans.read/write`, (c) `/mcp` without a token is a 401 whose challenge has `resource_metadata` and the scopes, (d) a bogus JWT is a 401 `invalid_token`, not a 503. All `ok` before going on. Check `smoke.sh` still passes and a PAT still works on `/mcp`.
3. Set `OIDC_WEB_CLIENT_SECRET`, `SESSION_ENCRYPTION_KEY`, then `AUTH_ENABLED=true`. Redeploy; the api refuses to start with a message naming what is missing (`AUTH_ENABLED needs …`).
4. Same command with `AUTH_ENABLED=true` added: check (e) `/api/auth/login` redirects to the issuer's authorization endpoint with `code_challenge_method=S256`, `state`, `nonce`, the `dtu-compass-web` client id and `https://compass.turingcouncil.com/api/auth/callback`; `/api/auth/me` signed out answers `{"user": null}` (a 200, not a 401).
5. Manual journey with a **test account** (a DTU-address council login you can delete), in a fresh browser profile:
   - [ ] Sign in from the header; land back on the page you left; the header shows your name.
   - [ ] Reload: still signed in. Open the account page (ACC-03, work item 8; not on this branch's stack, so this and the token, export and delete steps below need it merged) and the Keycloak account link.
   - [ ] Local plan import into the account; the plan opens in `/plan`.
   - [ ] Create a personal token, add it to an agent with `claude mcp add`, call `get_me`; revoke it and see the next call fail.
   - [ ] Connect an agent by OAuth (Claude): consent screen, then `get_me` works. A second, never-signed-in-on-the-web login gets the "sign in on the web first" 401.
   - [ ] Ask the agent to make a plan public: a pending approval appears on `/approvals`. After 10 minutes signed in, approving redirects through a fresh Keycloak password prompt (`reauth=1`) and back, then the plan is public. Reject one too.
   - [ ] Export the account data, then delete the account: PATs, sessions and OAuth consents stop working, local plans are untouched; signing in again gives an empty account.
   - [ ] Sign out: back on `/`, `/api/auth/me` is `{"user": null}`, the back button does not show account data.
6. Only then set the `LLM_*` lines (assistant needs `AUTH_ENABLED`) and redeploy; the startup log says "assistant on". Signed in, ask the panel one question; check `llm_usage_daily` got a row.

**Rollback** (each is an env change plus redeploy, nothing to migrate; ADR-010)

- Step 6: unset `LLM_BASE_URL`: assistant off.
- Steps 3–5: unset `AUTH_ENABLED` (or set `false`): the `/api/auth/*` routes disappear, sessions stop being honoured, local plans are unaffected. Sessions in `web_session` simply expire.
- Steps 1–2: unset `OIDC_ISSUER`: `/mcp` takes personal tokens only and the metadata names no authorisation server. Unset `AUTH_ENABLED` first, since it needs the issuer.
- Keycloak itself down: nothing to do here. The public site, `/mcp/public` and PATs keep working; new sign-ins and OAuth calls answer 503 until it is back.

**Afterwards:** add a Sentry uptime monitor (OPS-03) on `https://id.turingcouncil.com/realms/turing-council/.well-known/openid-configuration` (every minute, expect 200), alerting the council channel. It is the one URL both web sign-in and `/mcp` depend on. Re-run `scripts/smoke-auth.sh` after any change to the realm, the clients or these env lines.
