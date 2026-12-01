# ADR-007: Postgres stays in the compose app, with Dokploy's compose backups to R2

- **Status:** Accepted
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `#92`, `SCAL-04`, `SEC-03`, `OPS-05`, `OPS-06`, ADR-006

## Context

Production Postgres runs as `compass-db`, a service in the Dokploy compose app `dtu-compass-qawrwu`
(`infra/dokploy/docker-compose.yml`), on the private `_internal` network with its own named volume
and healthcheck. Backups so far are a local `pg_dump` schedule onto a volume on the same node, which
#92 says is not enough (no off-node copy, no PITR, no restore drill).

The maintainer proposed moving the database to a separate Dokploy-managed Postgres service in the
same project: "independent is better, easier to manage and back up, and restarting or redeploying
the app won't affect it". This ADR tests that claim against what Dokploy actually does.

## Verified facts

Dokploy on the council VM is **v0.31.4** (Notion "Dokploy — platform, accounts & agent access",
28/11/2026; the compose app already exposes the v0.30+ `serviceNetworks` field). Source references
are to `Dokploy/dokploy` at the v0.31.4 tag, commit `37b3476` (17/11/2026).

| # | Fact | Source |
|---|---|---|
| F1 | A Dokploy Postgres is a **Swarm service** (`docker.createService`), not a compose container. | `packages/server/src/utils/databases/postgres.ts` (`buildPostgres`) |
| F2 | Its networks default to **`dokploy-network`**, which every council app joins, so any app on the node can reach it; only the password protects it. Since v0.30 this is configurable in the UI: "detach dokploy-network" plus attach networks created in Docker → Networks, but only **overlay** networks are accepted for these services. | `packages/server/src/services/network.ts` (`resolveServiceNetworks`: `detachDokployNetwork ? [] : ["dokploy-network"]`, `eq(network.driver, "overlay")`); v0.30.0 release notes "Network Management" |
| F3 | So an isolated Dokploy Postgres needs a hand-made **attachable overlay** network (it can be created in Dokploy's UI, Docker → Networks), the db detached from `dokploy-network`, and our api, migrate and pipeline joined to that overlay as an external network (compose containers can join an attachable overlay). It works in v0.31 without raw Swarm JSON, but it is three manual settings whose default, if any is lost, is "reachable from every app". | F2; `applyServiceNetworks` in `packages/server/src/utils/docker/domain.ts` |
| F4 | Dokploy has native **compose backups**: Backups tab of the compose app, pick the service and database type, an S3 destination (R2 works: rclone S3), a cron schedule and "keep latest N". It finds the running container by the labels `com.docker.compose.project=<appName>` and `com.docker.compose.service=<service>`, then runs `pg_dump -Fc --no-acl --no-owner -h localhost -U <user> <db> \| gzip \| rclone rcat`. It is the same command it uses for its own Postgres services. | `packages/server/src/utils/backups/compose.ts`, `backups/utils.ts` (`getComposeContainerCommand`, `getPostgresBackupCommand`, `keepLatestNBackups`) |
| F5 | Dokploy's **restore** for compose backups streams the file from S3 into `pg_restore -U <user> -d <db> -O --clean --if-exists` in the same container. | `packages/server/src/utils/restore/compose.ts`, `restore/utils.ts` |
| F6 | F4 and F5 work against `postgres:18` as we run it: the official image trusts `127.0.0.1` and the local socket, so `--no-password` needs no secret. Replayed both exact commands locally (postgres:18, 1,000 rows): source and restored checksums match. | local test, 29/11/2026 |
| F7 | **Volume backups** tar a live volume (or stop the container first). For Postgres that is either an inconsistent copy or downtime, so they are not the right tool here. | `packages/server/src/utils/volume-backups/backup.ts` |
| F8 | A compose deploy is `docker compose -p <appName> up -d --build --remove-orphans` (`--pull always` only if "pull images" is on; it is off). Compose recreates a container only when its own config changed. Changing `IMAGE_TAG` or another service's env leaves `compass-db` running (same container id and start time; reproduced locally). The named volume is never removed by `up`. | `packages/server/src/utils/builders/compose.ts`; local test, 29/11/2026 |
| F9 | What **does** touch `compass-db`: Stop/Start of the compose app (whole stack), a change to `compass-db`'s own definition or to a variable it uses (`POSTGRES_*`), Advanced → "deploy with fresh volumes" (`docker compose down --volumes`: **wipes the data**), and deleting the compose app with "delete volumes" ticked. Also: renaming the project, environment or compose app recreates the container on the next deploy (the Dokploy labels change; data kept); deleting the app without "delete volumes" still removes the container and orphans the volume; the nightly Docker cleanup removes the container of a stopped stack (the volume survives). | `packages/server/src/services/compose.ts` (`freshVolumes`, `removeCompose`); `utils/docker/domain.ts` (`applyDokployLabelsToCompose`) |
| F10 | With Isolated Deployment, Dokploy adds **every** service, `compass-db` included, to the edge network `<appName>`, which `dokploy-traefik` also joins. So today Traefik could reach port 5432 (password still needed); no other app can. A per-service opt-out needs v0.30 per-service networks with Isolated Deployment off. | `packages/server/src/utils/docker/collision/root-network.ts` (`addAppNameToServiceNetworks`) |
| F11 | Neither placement gives point-in-time recovery: both backup paths are nightly `pg_dump`. SCAL-04's 15-minute RPO still needs WAL archiving (WAL-G or pgBackRest) to R2, which is the same work in both placements (#92, 02-architecture §9.1). | F4; 02-architecture §9.1 "Backups" |
| F12 | The `dokploy-tc` MCP has no database or backup tools, and Member keys may not create services or databases. A Dokploy database can only be created and changed by an admin in the UI; the same is true of compose backups. | MCP tool list; Notion Dokploy page, "What agents may and may not do" |

## The maintainer's claims, checked

- **"Restarting or redeploying the app won't affect it."** True for a separate service, but a
  normal redeploy already doesn't touch `compass-db` (F8). The real risks are a whole-stack Stop,
  "fresh volumes" and "delete with volumes" (F9). They are opt-in admin actions; the runbook now
  warns about them, and a nightly off-node dump bounds the damage.
- **"Easier to back up."** Not really. Dokploy offers the same `pg_dump` → S3 backup with schedule,
  retention and one-click restore for a Postgres inside a compose app (F4, F5). The only difference
  is a database-type and service-name dropdown.
- **"Easier to manage" and "independent".** Partly true: a database service has its own page, logs
  and restart button, which other admins may find more obvious. But it also comes with its own
  defaults to get wrong: it joins `dokploy-network` (F2), and it has an "external port" field that
  publishes 5432 on the host. Keeping it isolated takes a hand-made overlay network and three
  settings (F3).

## Decision

**Keep `compass-db` in the compose app.** Meet #92's off-node requirement with **Dokploy's native
compose backup** (F4): service `compass-db`, type Postgres, database `dtuca`, user `dtuca`, to the
council R2 destination (planned bucket `turing-backups-prod`; Dokploy writes under
`dtu-compass-qawrwu_compass-db/`), daily at 03:00 UTC (Dokploy backups run on the server clock and have no timezone field), keep the latest 30. Restore uses Dokploy's Restore button (F5), or the documented
manual command. The README and runbook have the steps and a restore drill.

The local `pg-dump` schedule is dropped: the R2 copy replaces it. The `db-backups` volume stays as
scratch space for manual dumps before risky changes.

Small compose changes in the same PR:
- `compass-db` gets `stop_grace_period: 1m`. Docker's default of 10 s can SIGKILL Postgres in the
  middle of a checkpoint; Dokploy gives its own database services 30 s.
- `compass-pipeline` gets `PYTHONUNBUFFERED=1`, so pipeline runs log progress in real time
  (approved by the maintainer).

Why this option:
- **Isolation.** The db is already on a private bridge network that only our stack joins (plus
  Traefik on the edge network, F10). A Dokploy database starts out exposed (F2) and is isolated only
  through manual settings (F3).
- **Backups and restore.** The same in both placements (F4–F6). PITR is the same extra work in
  both (F11).
- **Operability.** Everything stays in one place: the compose app's Services, Logs, Backups and
  Schedules tabs. Both placements need an admin for the UI steps (F12).
- **Simplicity.** No migration, no new overlay network, no second set of database credentials.
  The pipeline run in progress is not interrupted.

## Alternatives Considered

- **Dokploy-managed Postgres service in the same project.** Pros: its own lifecycle, so a stack
  Stop, "fresh volumes" or deleting the compose app can't touch it, and other admins see it as "the
  database". Cons: it joins `dokploy-network` by default (F2). Isolating it takes an attachable
  overlay (created in Dokploy's UI), detaching the db, and joining three compose services to that
  overlay (F3). Moving the data means stopping the pipeline and changing `DATABASE_URL` to the
  service's generated `appName`. Backups and PITR are no better (F4, F11). Only an admin can create
  or change it (F12).
- **Keep `compass-db` with Dokploy volume backups.** Rejected: a tar of a live data directory is not
  a consistent backup, and stopping the db to take one means nightly downtime (F7).
- **Keep `compass-db` with a hand-written `pg_dump` + rclone schedule.** Works, but repeats what
  Dokploy's compose backup already does. It would also need R2 keys in our env and an rclone binary
  in an image, and it has no restore button.

## Consequences

- An admin sets up one compose backup in the UI (README "Backups"), and the R2 destination if it
  does not exist yet. Until then the database has no off-node copy.
- Admins must not use "deploy with fresh volumes" or "delete volumes" on this app. Stop/Start of the
  whole app stops the database too. The README and runbook say so.
- The first deploy of this change recreates `compass-db` (new `stop_grace_period`, a few seconds
  down, data kept on the volume) and `compass-pipeline` (new env). Deploy only when no pipeline run
  is in progress.
- #92 still has to deliver WAL archiving (RPO ≤ 15 min) and the scheduled restore drill. Both apply
  unchanged to `compass-db`.
- F10 (Traefik can reach 5432) stays as it is. Removing it means moving off the deprecated Isolated
  Deployment to v0.30 per-service networks, which needs its own change because ADR-006's subnets
  depend on it.

## Revisit Trigger

- Postgres becomes shared by more than this app (e.g. the auth broker or Umami, 02-architecture §8).
- We move to managed Postgres or a second app node.
- Dokploy stops supporting compose backups, or makes database services private by default.
- An incident in which a stack-level action took the database down or wiped its data.

## Addendum (2026-12-01): WAL archiving with WAL-G and the restore drill (#92)

F11 left SCAL-04's 15-minute RPO open. It is now met by WAL archiving to R2, in the same placement.

- **WAL-G, not pgBackRest.** WAL-G is one static binary configured by environment variables, with
  S3-compatible storage (R2) built in: `archive_command` is `wal-g wal-push %p` and a base backup is
  `wal-g backup-push $PGDATA`. pgBackRest needs a config file, a stanza and a repository host or
  path set up before the first archive, and its own lock and spool directories in the container.
  Both give PITR; WAL-G is less to set up and to explain at handover. WAL-G v3.0.10 tests
  Postgres 14 to 18.
- **New image** `ghcr.io/turing-council/dtu-compass-db`: the official `postgres:18` plus the WAL-G
  release binary, pinned by version and sha256 (`infra/db/Dockerfile`), built in the Images
  workflow like api and web. Compose pulls it only when its reference changes (`DB_IMAGE_TAG`), so
  merges still don't recreate the database (F8).
- **Off by default.** `archive_mode=on`, `archive_timeout=300` and `archive_command=walg-archive.sh %p`
  are always set; the script succeeds without uploading while `WALG_S3_PREFIX` is empty. Turning it
  on is an env change in Dokploy and nothing else.
- **Layout and retention.** Same bucket, own prefix `dtu-compass/wal-g/`, own Object Read & Write
  token. A weekly base backup (a Dokploy schedule runs `walg-backup.sh` in `compass-db`). No
  `wal-g delete`: the bucket's 30-day lifecycle expires old objects, which never touches the newest
  chain (base backup ≤ 7 days old) while the weekly schedule runs, and works with a bucket lock.
- **Restore drill** as a monthly GitHub Action (`restore-drill.yml`) with a read-only token: the
  newest Dokploy dump into `postgres:18`, and the newest base backup plus all WAL into the
  `compass-db` image, each checked for a current release with more than 1,000 courses, and the
  WAL restore must know every release the dump knows. A failed or missed drill checks in to a
  Sentry cron monitor once configured.
- **Open: where the drill may run (PRIV-01).** It restores the whole production database,
  including personal data (`app_user`, `web_session`, plans with grades), and GitHub-hosted runners
  are outside the EU. A read-only key on `turing-backups-prod` also reads other apps' backups.
  The maintainer decides between an EU self-hosted runner in a runner group locked to this
  workflow, and recording GitHub as a processor; a separate `dtu-compass` bucket would scope both
  keys. **Until then the `R2_DRILL_*` secrets are not added and the workflow is a no-op.**
- **Overwrites.** `WALG_PREVENT_WAL_OVERWRITE=true`: a segment archived again after a crash is
  compared and accepted if identical, because the bucket lock refuses overwrites (409) and a
  segment that can never be archived stops archiving.
- **Alerting.** `python -m dtuca.pipeline archive-check`, hourly in `compass-pipeline`, fails when
  `pg_stat_archiver` shows the last attempt failed, and checks in to a Sentry cron monitor. It is
  set up before archiving is turned on.

Consequences: the first deploy recreates `compass-db` (new image and flags; seconds down, data
kept). A broken WAL upload makes `pg_wal` grow until the disk fills; the hourly archive check
catches that. Setup and PITR steps: `infra/dokploy/README.md`.
