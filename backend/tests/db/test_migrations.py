import re

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import CheckConstraint, Connection, Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from dtuca.db import migrate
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


def test_module_entry_point_migrates_without_alembic_ini(engine: Engine) -> None:
    migrate.main()  # what the compose `migrate` service runs
    assert CATALOGUE_TABLES <= set(inspect(engine).get_table_names())


def test_upgrade_downgrade_roundtrip(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    assert CATALOGUE_TABLES <= set(inspect(engine).get_table_names())
    command.downgrade(alembic_cfg, "base")
    assert set(inspect(engine).get_table_names()) <= {"alembic_version"}
    command.upgrade(alembic_cfg, "head")
    assert CATALOGUE_TABLES <= set(inspect(engine).get_table_names())


def test_back_on_the_new_code_after_a_rollback_the_theses_are_still_there(
    alembic_cfg: Config, engine: Engine
) -> None:
    """docs/runbook.md, "Deploys and rollback": ``alembic_version`` is set back so that the old
    image starts, and its next upgrade meets a column that already exists."""
    command.upgrade(alembic_cfg, "head")
    thesis = '{"thesis": {"start_term": "2029-spring", "ects": 30}}'
    with engine.begin() as conn:
        conn.execute(
            text("INSERT INTO plan (title, extras_json) VALUES ('T', CAST(:x AS jsonb))"),
            {"x": thesis},
        )
        conn.execute(text("UPDATE alembic_version SET version_num = '0010'"))
    migrate.main()
    with engine.connect() as conn:
        assert (
            conn.execute(text("SELECT extras_json->'thesis'->>'ects' FROM plan")).scalar() == "30"
        )
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() != "0010"


def _norm_check(sqltext: str) -> list[str]:
    # Postgres rewrites `x IN (...)` to `x = ANY (ARRAY[...::text])`; compare tokens, not text.
    noise = {"any", "array", "in", "text"}
    toks = re.findall(r"'[^']*'|\w+", sqltext.lower())
    return sorted(t for t in toks if t not in noise)


def test_models_match_migration(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_server_default": True})
        assert compare_metadata(ctx, Base.metadata) == []

    # Alembic never compares CHECK constraints, so do it by hand.
    insp = inspect(engine)
    for table in Base.metadata.sorted_tables:
        want = {
            c.name: _norm_check(str(c.sqltext))
            for c in table.constraints
            if isinstance(c, CheckConstraint)
        }
        have = {
            c["name"]: _norm_check(c["sqltext"]) for c in insp.get_check_constraints(table.name)
        }
        assert have == want, table.name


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


def test_grade_counts_length_enforced(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO dataset_release (id) VALUES (1)"))
        ins = (
            "INSERT INTO course_term_stats (release_id, code, term, grade_counts)"
            " VALUES (1, :c, 't', :g)"
        )
        conn.execute(text(ins), {"c": "a", "g": None})
        conn.execute(text(ins), {"c": "b", "g": [0] * 10})
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(text(ins), {"c": "c", "g": [1, 2]})


def test_missing_values_are_null(alembic_cfg: Config, engine: Engine) -> None:
    command.upgrade(alembic_cfg, "head")
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO dataset_release (id) VALUES (1)"))
        conn.execute(
            text("INSERT INTO course (release_id, academic_year, code) VALUES (1, '2025/26', '1')")
        )
        row = conn.execute(text("SELECT ects, title_en, exam_slot FROM course")).one()
    assert tuple(row) == (None, None, None)
