import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, text

from dtuca.db.session import make_engine

ALEMBIC_INI = Path(__file__).parents[2] / "alembic.ini"


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    # Local runs without Postgres skip; CI must never silently skip these.
    if os.environ.get("DATABASE_URL"):
        return
    if os.environ.get("CI") == "true":
        raise pytest.UsageError("DATABASE_URL must be set in CI: DB tests may not be skipped")
    skip = pytest.mark.skip(reason="DATABASE_URL not set")
    for item in items:
        if "db" in item.keywords:
            item.add_marker(skip)


@pytest.fixture
def alembic_cfg() -> Config:
    return Config(str(ALEMBIC_INI))


@pytest.fixture
def engine() -> Iterator[Engine]:
    """Engine on a freshly emptied public schema (the test database is disposable)."""
    eng = make_engine()
    with eng.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    yield eng
    eng.dispose()
