import os
from datetime import UTC, datetime
from typing import Any

import pytest

from dtuca.pipeline import archivecheck
from dtuca.pipeline.cli import main

T1 = datetime(2026, 12, 1, 10, tzinfo=UTC)
T2 = datetime(2026, 12, 1, 11, tzinfo=UTC)
DSN = "https://pubkey@o1.ingest.de.sentry.io/42"


def test_failing() -> None:
    assert not archivecheck.failing(None, None)  # nothing archived yet, nothing failed
    assert not archivecheck.failing(T2, T1)  # failed once, archived since
    assert archivecheck.failing(T1, T2)
    assert archivecheck.failing(None, T1)


def test_checkin_url() -> None:
    assert archivecheck.checkin_url(DSN, "wal", "ok") == (
        "https://o1.ingest.de.sentry.io/api/42/cron/wal/pubkey/?status=ok"
    )


class _Opener:
    def __init__(self) -> None:
        self.urls: list[str] = []

    def __call__(self, url: str, timeout: int) -> Any:
        self.urls.append(url)
        return self

    def close(self) -> None:
        pass


def test_check_reports_to_sentry_and_exit_code() -> None:
    env = {"SENTRY_CRON_DSN": DSN, "ARCHIVE_MONITOR_SLUG": "wal"}
    opener = _Opener()
    assert archivecheck.check((T1, T2, 3, "000000010000000000000005"), env, opener) == 1
    assert archivecheck.check((T2, T1, 3, "000000010000000000000005"), env, opener) == 0
    assert [u.rsplit("=", 1)[1] for u in opener.urls] == ["error", "ok"]


def test_check_without_sentry_only_exits() -> None:
    opener = _Opener()
    assert archivecheck.check((T1, T2, 1, "x"), {}, opener) == 1
    assert opener.urls == []


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL not set")
def test_reads_pg_stat_archiver(monkeypatch: Any) -> None:
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("WALG_S3_PREFIX", "s3://bucket/x")
    monkeypatch.delenv("SENTRY_CRON_DSN", raising=False)
    assert main(["archive-check"]) == 0  # the CI server never archives, so never fails


def test_off_without_walg_prefix(monkeypatch: Any) -> None:
    monkeypatch.delenv("WALG_S3_PREFIX", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)  # must not touch the database
    assert main(["archive-check"]) == 0
