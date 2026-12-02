#!/bin/sh
# Weekly WAL-G base backup of compass-db (SCAL-04), run by a Dokploy schedule: `walg-backup.sh`.
# No `wal-g delete`: the bucket's 30-day lifecycle expires old backups and WAL (infra/dokploy/README.md).
set -eu
if [ -z "${WALG_S3_PREFIX:-}" ]; then
  echo "WALG_S3_PREFIX is empty: WAL archiving is off, no base backup taken."
  exit 0
fi
# Dokploy's exec runs as root; WAL-G must read PGDATA and connect as the postgres OS user.
if [ "$(id -u)" = 0 ]; then exec gosu postgres "$0" "$@"; fi
wal-g backup-push "$PGDATA"
wal-g backup-list
