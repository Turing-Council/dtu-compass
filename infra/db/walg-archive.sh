#!/bin/sh
# archive_command of compass-db (SCAL-04): `walg-archive.sh %p`.
# Without WALG_S3_PREFIX archiving is off: report success so Postgres recycles the segment as before.
# With it, a failed upload exits non-zero, Postgres keeps the segment and retries (pg_stat_archiver).
[ -n "${WALG_S3_PREFIX:-}" ] || exit 0
exec wal-g wal-push "$1"
