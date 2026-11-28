import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from dtuca.db.models import Base

pytestmark = pytest.mark.db

CATALOGUE_TABLES = {
    "dataset_release",
    "current_release",
    "course",
    "course_term_stats",
    "prereq_edge",
    "prereq_hint",
    "course_person",
    "person",
    "study_line",
    "course_study_line",
    "course_embedding",
    "vocabulary_map",
}


def test_single_head(alembic_cfg: Config) -> None:
    assert len(ScriptDirectory.from_config(alembic_cfg).get_heads()) == 1


def test_upgrade_downgrade_roundtrip(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    assert CATALOGUE_TABLES <= set(inspect(engine).get_table_names())
    command.downgrade(alembic_cfg, "base")
    assert set(inspect(engine).get_table_names()) <= {"alembic_version"}
    command.upgrade(alembic_cfg, "head")
    assert CATALOGUE_TABLES <= set(inspect(engine).get_table_names())


def test_models_match_migration(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == []


def _current(conn: Connection) -> int:
    return int(conn.execute(text("SELECT release_id FROM current_release")).scalar_one())


def test_publish_and_rollback_are_one_switch(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO dataset_release (id) VALUES (1), (2)"))
        conn.execute(text("INSERT INTO current_release (id, release_id) VALUES (1, 1)"))

    with engine.begin() as conn:  # publish 2
        conn.execute(text("UPDATE current_release SET release_id = 2"))
    with engine.connect() as conn:
        assert _current(conn) == 2
    with engine.begin() as conn:  # rollback to 1: the same statement
        conn.execute(text("UPDATE current_release SET release_id = 1"))
    with engine.connect() as conn:
        assert _current(conn) == 1

    for bad in (
        "INSERT INTO current_release (id, release_id) VALUES (2, 1)",  # second row
        "UPDATE current_release SET release_id = 99",  # unknown release
    ):
        with pytest.raises(IntegrityError), engine.begin() as conn:
            conn.execute(text(bad))


def test_missing_values_are_null(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO dataset_release (id) VALUES (1)"))
        conn.execute(
            text("INSERT INTO course (release_id, academic_year, code) VALUES (1, '2025/26', '1')")
        )
        row = conn.execute(text("SELECT ects, title_en, exam_slot FROM course")).one()
    assert tuple(row) == (None, None, None)
