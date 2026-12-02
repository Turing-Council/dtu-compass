#!/usr/bin/env bash
# Restore drill (SCAL-04, 02-architecture §9.1). Restores the newest Dokploy dump into a throwaway
# postgres:18 and, when DRILL_WALG_PREFIX is set, the newest WAL-G base backup plus every archived
# WAL segment (PITR to the end of the archive) into a throwaway compass-db image. Each restore must
# have a current release with more than MIN_COURSES courses; any failure exits non-zero.
# Never touches production: it only reads the bucket (use a read-only key) and runs local containers.
#
# Needs docker, the aws CLI, python3, and AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY in the env.
#   S3_ENDPOINT        e.g. https://<account-id>.eu.r2.cloudflarestorage.com
#   S3_BUCKET          e.g. turing-backups-prod
#   DUMP_PREFIX        Dokploy's folder (default dtu-compass-qawrwu_compass-db/)
#   DRILL_WALG_PREFIX  e.g. s3://turing-backups-prod/dtu-compass/wal-g (empty: skip the WAL-G part)
#   DB_IMAGE           an image built from infra/db (default compass-db-drill)
#   CONTAINER_S3_ENDPOINT, DRILL_NETWORK  endpoint and docker network of the WAL-G container
#                      (default S3_ENDPOINT and the default bridge; tests only)
set -euo pipefail

: "${S3_ENDPOINT:?}" "${S3_BUCKET:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
DUMP_PREFIX=${DUMP_PREFIX:-dtu-compass-qawrwu_compass-db/}
DRILL_WALG_PREFIX=${DRILL_WALG_PREFIX:-}
DB_IMAGE=${DB_IMAGE:-compass-db-drill}
CONTAINER_S3_ENDPOINT=${CONTAINER_S3_ENDPOINT:-$S3_ENDPOINT}
MIN_COURSES=${MIN_COURSES:-1000}
MAX_DUMP_AGE_HOURS=${MAX_DUMP_AGE_HOURS:-48}     # nightly dump
MAX_BASE_AGE_HOURS=${MAX_BASE_AGE_HOURS:-192}    # weekly base backup + a day
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/stdout}
export AWS_REGION=auto AWS_DEFAULT_REGION=auto
# R2 rejects the newer default checksum headers of aws CLI >= 2.23.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

dump_c=drill-dump-$$ wal_c=drill-wal-$$ work=$(mktemp -d)
cleanup() { docker rm -f -v "$dump_c" "$wal_c" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

fail() { echo "::error::restore drill: $*" >&2; printf '\n**FAILED:** %s\n' "$*" >> "$SUMMARY"; exit 1; }
age_hours() { python3 -I -c 'import sys,datetime as d; print(int((d.datetime.now(d.timezone.utc)-d.datetime.fromisoformat(sys.argv[1].replace("Z","+00:00"))).total_seconds()//3600))' "$1"; }

wait_ready() { # container, seconds
  for _ in $(seq "$2"); do
    if docker exec "$1" pg_isready -q -h localhost -U dtuca 2>/dev/null &&
      [ "$(docker exec "$1" psql -U dtuca -d dtuca -Atc 'select pg_is_in_recovery()' 2>/dev/null)" = f ]; then
      return 0
    fi
    sleep 1
  done
  docker logs --tail 50 "$1" >&2
  fail "$1 did not become ready within $2 s"
}

sanity() { # container, label -> one summary row; fails without a release or with too few courses
  local row release courses newest
  row=$(docker exec "$1" psql -U dtuca -d dtuca -AtF ' ' -c \
    "select r.release_id, (select count(*) from course c where c.release_id = r.release_id),
      (select max(id) from dataset_release) from current_release r") ||
    fail "$2: sanity query failed"
  read -r release courses newest <<<"$row"
  [ -n "${release:-}" ] || fail "$2: current_release is empty"
  [ "$courses" -gt "$MIN_COURSES" ] || fail "$2: release $release has $courses courses (want > $MIN_COURSES)"
  echo "| $2 | $release | $courses | $3 |" >> "$SUMMARY"
  newest_release=$newest
}

{
  echo "## Restore drill $(date -u +%FT%TZ)"
  echo
  echo "| Restore | Live release | Courses | Details |"
  echo "|---|---|---|---|"
} >> "$SUMMARY"

# 1. Newest Dokploy dump (gzipped pg_dump -Fc) into postgres:18.
# shellcheck disable=SC2016 # the backticks are a JMESPath literal
read -r key modified < <(aws s3api list-objects-v2 --endpoint-url "$S3_ENDPOINT" --bucket "$S3_BUCKET" \
  --prefix "$DUMP_PREFIX" --query 'sort_by(Contents || `[]`, &LastModified)[-1].[Key, LastModified]' --output text) ||
  fail "cannot list s3://$S3_BUCKET/$DUMP_PREFIX"
if [ -z "${key:-}" ] || [ "$key" = None ]; then fail "no dump under s3://$S3_BUCKET/$DUMP_PREFIX"; fi
dump_age=$(age_hours "$modified")
aws s3 cp --only-show-errors --endpoint-url "$S3_ENDPOINT" "s3://$S3_BUCKET/$key" "$work/dump.gz" || fail "cannot download $key"
docker run -d --name "$dump_c" -e POSTGRES_USER=dtuca -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=dtuca postgres:18 >/dev/null
wait_ready "$dump_c" 60
start=$SECONDS
gunzip -c "$work/dump.gz" | docker exec -i "$dump_c" pg_restore -U dtuca -d dtuca -O --exit-on-error --single-transaction ||
  fail "pg_restore of $key failed"
sanity "$dump_c" "Dokploy dump" "\`$key\`, ${dump_age} h old, restored in $((SECONDS - start)) s"
[ "$dump_age" -le "$MAX_DUMP_AGE_HOURS" ] || fail "newest dump is $dump_age h old (max $MAX_DUMP_AGE_HOURS): is the nightly backup running?"

# 2. WAL-G: newest base backup + archived WAL, replayed to the end, into the compass-db image.
if [ -z "$DRILL_WALG_PREFIX" ]; then
  echo "| WAL-G PITR | skipped | | DRILL_WALG_PREFIX not set |" >> "$SUMMARY"
  echo "::notice::DRILL_WALG_PREFIX is not set; skipping the WAL-G restore."
  exit 0
fi
# The restored server gets no archive_command (those flags live in the compose file), so it never
# writes to the bucket, and the key is read-only anyway.
docker run -d --name "$wal_c" -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_REGION=auto \
  -e AWS_ENDPOINT="$CONTAINER_S3_ENDPOINT" -e AWS_S3_FORCE_PATH_STYLE=true -e WALG_S3_PREFIX="$DRILL_WALG_PREFIX" \
  ${DRILL_NETWORK:+--network "$DRILL_NETWORK"} "$DB_IMAGE" bash -euc '
    install -d -o postgres -g postgres -m 0700 "$PGDATA"
    gosu postgres wal-g backup-fetch "$PGDATA" LATEST
    gosu postgres touch "$PGDATA/recovery.signal"
    exec docker-entrypoint.sh postgres -c restore_command="wal-g wal-fetch %f %p"' >/dev/null
start=$SECONDS
wait_ready "$wal_c" 900
base=$(docker exec -u postgres "$wal_c" wal-g backup-list --json 2>/dev/null |
  python3 -I -c 'import sys,json; b=max(json.load(sys.stdin), key=lambda b: b["time"]); print(b["backup_name"], b["time"])') ||
  fail "cannot read the WAL-G backup list"
read -r base_name base_time <<<"$base"
base_age=$(age_hours "$base_time")
replayed=$(docker exec "$wal_c" psql -U dtuca -d dtuca -Atc "select coalesce(pg_last_xact_replay_timestamp()::text, 'none')")
dump_newest=$newest_release
sanity "$wal_c" "WAL-G PITR" "\`$base_name\` (${base_age} h old) + WAL to $replayed, restored in $((SECONDS - start)) s"
# WAL is newer than the nightly dump, so it must know every release the dump knows (ids only grow;
# compared on the newest release, not the live one, which a rollback may move back).
[ "$newest_release" -ge "$dump_newest" ] || fail "WAL-G restore's newest release $newest_release is older than the dump's $dump_newest: WAL archiving has stalled"
[ "$base_age" -le "$MAX_BASE_AGE_HOURS" ] || fail "newest base backup is $base_age h old (max $MAX_BASE_AGE_HOURS): is the weekly walg-backup.sh schedule running?"
