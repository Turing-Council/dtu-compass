#!/usr/bin/env bash
# Self-test for the compass-db image and restore-drill.sh against a local S3 (versitygw), no R2:
# off-by-default archiving is a no-op, archiving + a base backup work as in the compose file, and the
# drill restores both the dump and WAL-G (replaying WAL written after the base backup) and fails on
# bad data. Needs docker, the aws CLI and python3. Run: just test-db-drill
set -euo pipefail
cd "$(dirname "$0")"

net=drill-test-$$ s3=drill-s3-$$ db=drill-db-$$ off=drill-off-$$
export AWS_ACCESS_KEY_ID=drilltest AWS_SECRET_ACCESS_KEY=drilltest-only-not-a-secret # local fixture
export AWS_REGION=auto AWS_DEFAULT_REGION=auto S3_BUCKET=drill DB_IMAGE=compass-db-drill
cleanup() { docker rm -f -v "$s3" "$db" "$off" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker build -q -t "$DB_IMAGE" . >/dev/null
docker network create "$net" >/dev/null
docker run -d --name "$s3" --network "$net" -p 127.0.0.1::7070 -e ROOT_ACCESS_KEY="$AWS_ACCESS_KEY_ID" -e VGW_REGION=auto \
  -e ROOT_SECRET_KEY="$AWS_SECRET_ACCESS_KEY" --entrypoint sh versity/versitygw:v1.0.16 \
  -c 'mkdir -p /tmp/s3 && exec /app/versitygw posix /tmp/s3' >/dev/null
port=$(docker port "$s3" 7070 | head -1 | cut -d: -f2)
export S3_ENDPOINT="http://127.0.0.1:$port"
for _ in $(seq 30); do aws s3 mb --endpoint-url "$S3_ENDPOINT" "s3://$S3_BUCKET" >/dev/null 2>&1 && break; sleep 1; done
prefix="s3://$S3_BUCKET/dtu-compass/wal-g"

psql_() { docker exec "$1" psql -v ON_ERROR_STOP=1 -U dtuca -d dtuca -Atc "$2"; }
wait_pg() { for _ in $(seq 60); do docker exec "$1" pg_isready -q -h localhost -U dtuca && return; sleep 1; done; exit 1; }
# Same flags as infra/dokploy/docker-compose.yml.
run_db() { # name, WALG_S3_PREFIX
  docker run -d --name "$1" --network "$net" -e POSTGRES_USER=dtuca -e POSTGRES_PASSWORD=test -e POSTGRES_DB=dtuca \
    -e WALG_S3_PREFIX="$2" -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_REGION=auto \
    -e AWS_ENDPOINT="http://$s3:7070" -e AWS_S3_FORCE_PATH_STYLE=true -e WALG_PREVENT_WAL_OVERWRITE=true \
    -e PGHOST=/var/run/postgresql -e PGUSER=dtuca \
    "$DB_IMAGE" postgres -c archive_mode=on -c "archive_command=walg-archive.sh %p" -c archive_timeout=300 >/dev/null
  wait_pg "$1"
}

echo "1. Archiving off (empty WALG_S3_PREFIX): segments are 'archived' without errors, backup script skips"
run_db "$off" ""
psql_ "$off" "create table t(x int); insert into t values (1); select pg_switch_wal()" >/dev/null
sleep 2
[ "$(psql_ "$off" "select archived_count > 0 and failed_count = 0 from pg_stat_archiver")" = t ]
docker exec "$off" walg-backup.sh | grep -q "no base backup taken"

echo "2. Archiving on: base backup, then more WAL after it"
run_db "$db" "$prefix"
psql_ "$db" "create table dataset_release(id int primary key);
  create table current_release(id int primary key, release_id int references dataset_release(id));
  create table course(release_id int references dataset_release(id), code text);
  insert into dataset_release values (1), (2);
  insert into current_release values (1, 1);
  insert into course select 1, g::text from generate_series(1, 1001) g;" >/dev/null
docker exec "$db" walg-backup.sh >/dev/null # as root, like Dokploy's schedule
# Written after the base backup: only WAL replay brings release 2 back.
psql_ "$db" "insert into course select 2, g::text from generate_series(1, 1500) g; update current_release set release_id = 2" >/dev/null
# Dokploy's compose backup, byte for byte (ADR-007 F4), uploaded where Dokploy writes.
docker exec "$db" pg_dump -Fc --no-acl --no-owner -h localhost -U dtuca dtuca | gzip |
  aws s3 cp --only-show-errors --endpoint-url "$S3_ENDPOINT" - "s3://$S3_BUCKET/dtu-compass-qawrwu_compass-db/x.sql.gz"
psql_ "$db" "select pg_switch_wal()" >/dev/null
for _ in $(seq 30); do
  [ "$(psql_ "$db" "select last_archived_wal = pg_walfile_name(pg_current_wal_lsn() - 1) from pg_stat_archiver")" = t ] && break
  sleep 1
done
[ "$(psql_ "$db" "select failed_count from pg_stat_archiver")" = 0 ]
# Archiving the same segment again (as after a crash) succeeds with WALG_PREVENT_WAL_OVERWRITE.
seg=$(psql_ "$db" "select last_archived_wal from pg_stat_archiver")
docker exec -u postgres "$db" sh -c "cd \"\$PGDATA\" && walg-archive.sh pg_wal/$seg" 2>/dev/null

echo "3. Drill passes and the WAL-G restore reached release 2"
out=$(mktemp)
GITHUB_STEP_SUMMARY=$out CONTAINER_S3_ENDPOINT="http://$s3:7070" DRILL_NETWORK=$net \
  DRILL_WALG_PREFIX="$prefix" ./restore-drill.sh
cat "$out"
grep -q '^| Dokploy dump | 2 | 1500 |' "$out"
grep -q '^| WAL-G PITR | 2 | 1500 |' "$out"

echo "4. Drill fails when the data is too small"
if GITHUB_STEP_SUMMARY=/dev/null MIN_COURSES=5000 ./restore-drill.sh 2>/dev/null; then
  echo "drill passed with MIN_COURSES=5000" >&2
  exit 1
fi
echo "5. Drill fails when the newest dump knows a release the archived WAL does not"
psql_ "$db" "insert into dataset_release values (3)" >/dev/null # no pg_switch_wal: not archived yet
sleep 1 # a later LastModified than x.sql.gz
docker exec "$db" pg_dump -Fc --no-acl --no-owner -h localhost -U dtuca dtuca | gzip |
  aws s3 cp --only-show-errors --endpoint-url "$S3_ENDPOINT" - "s3://$S3_BUCKET/dtu-compass-qawrwu_compass-db/y.sql.gz"
if GITHUB_STEP_SUMMARY=/dev/null CONTAINER_S3_ENDPOINT="http://$s3:7070" DRILL_NETWORK=$net \
  DRILL_WALG_PREFIX="$prefix" ./restore-drill.sh 2>"$out"; then
  echo "drill passed with stale WAL" >&2
  exit 1
fi
grep -q "WAL archiving has stalled" "$out"
rm -f "$out"
echo "OK"
