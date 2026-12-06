"""``python -m dtuca.pipeline archive-check`` (SCAL-04): is compass-db's WAL archiving failing?

Run hourly by a Dokploy schedule in ``compass-pipeline``. A failing ``archive_command`` keeps WAL
in ``pg_wal`` until the disk fills, so this reads ``pg_stat_archiver`` and exits 1 when the last
attempt failed. With ``SENTRY_CRON_DSN`` and ``ARCHIVE_MONITOR_SLUG`` it also checks in to that
Sentry cron monitor (ok/error), which alerts on errors and on missed runs. Off (exit 0) while
``WALG_S3_PREFIX`` is empty, because archiving is then a no-op.
"""

import os
from collections.abc import Callable, Mapping
from datetime import datetime
from typing import Any
from urllib.parse import urlsplit
from urllib.request import urlopen


def failing(last_archived: datetime | None, last_failed: datetime | None) -> bool:
    return last_failed is not None and (last_archived is None or last_failed > last_archived)


def checkin_url(dsn: str, slug: str, status: str) -> str:
    """Sentry's HTTP cron check-in for a DSN ``https://<key>@<host>/<project>``."""
    u = urlsplit(dsn)
    host = u.hostname + (f":{u.port}" if u.port else "") if u.hostname else ""
    return f"{u.scheme}://{host}/api/{u.path.strip('/')}/cron/{slug}/{u.username}/?status={status}"


def check(
    row: Any, env: Mapping[str, str], opener: Callable[..., Any] = urlopen
) -> int:  # row: (last_archived_time, last_failed_time, failed_count, last_failed_wal)
    bad = failing(row[0], row[1])
    print(
        f"archiving {'FAILING' if bad else 'ok'}: last archived {row[0]}, last failed {row[1]}"
        f" ({row[3]}), failed_count {row[2]}"
    )
    dsn, slug = env.get("SENTRY_CRON_DSN", "").strip(), env.get("ARCHIVE_MONITOR_SLUG", "").strip()
    if dsn and slug:
        opener(checkin_url(dsn, slug, "error" if bad else "ok"), timeout=10).close()
    return 1 if bad else 0


def run(env: Mapping[str, str] = os.environ) -> int:
    if not env.get("WALG_S3_PREFIX", "").strip():
        print("WALG_S3_PREFIX is empty: WAL archiving is off, nothing to check.")
        return 0
    from sqlalchemy import text

    from dtuca.db.session import make_engine

    engine = make_engine()
    try:
        with engine.connect() as conn:
            row = conn.execute(
                text(
                    "select last_archived_time, last_failed_time, failed_count, last_failed_wal"
                    " from pg_stat_archiver"
                )
            ).one()
    finally:
        engine.dispose()
    return check(row, env)
