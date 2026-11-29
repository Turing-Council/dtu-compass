import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from dtuca.db import models as m
from dtuca.db.session import make_engine

ALEMBIC_INI = Path(__file__).parents[2] / "alembic.ini"


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    # Local runs without Postgres skip; CI must never silently skip these.
    if os.environ.get("TEST_DATABASE_URL"):
        return
    if os.environ.get("CI") == "true":
        raise pytest.UsageError("TEST_DATABASE_URL must be set in CI: DB tests may not be skipped")
    skip = pytest.mark.skip(reason="TEST_DATABASE_URL not set")
    for item in items:
        if item.get_closest_marker("db"):
            item.add_marker(skip)


@pytest.fixture(autouse=True)
def _point_app_at_test_db(monkeypatch: pytest.MonkeyPatch) -> None:
    """The app/alembic read DATABASE_URL; DB tests wipe the schema, so they only ever use TEST_."""
    if url := os.environ.get("TEST_DATABASE_URL"):
        monkeypatch.setenv("DATABASE_URL", url)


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


@pytest.fixture
def factory(alembic_cfg: Config, engine: Engine) -> Iterator[sessionmaker[Session]]:
    """Sessions on a migrated, emptied database (modules may define their own ``factory``)."""
    command.upgrade(alembic_cfg, "head")
    f = sessionmaker(engine, expire_on_commit=False)
    with f.begin() as s:
        s.add(m.DatasetRelease(id=3, status="published"))
    yield f
