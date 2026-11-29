"""Snapshot loading against Postgres, then from the fallback file with the database down."""

import asyncio
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from dtuca.catalogue.payloads import (
    CourseText,
    TermEvalCounts,
    TermInput,
    build_course_stats,
    grade_counts_to_array,
)
from dtuca.catalogue.search import SearchRequest, search
from dtuca.catalogue.snapshot import SnapshotHolder
from dtuca.db import models as m
from dtuca.domain.metrics import EvalCounts, GradeCounts

pytestmark = pytest.mark.db

YEAR = "2025-2026"
UNREACHABLE = "postgresql+psycopg://nobody:nothing@127.0.0.1:1/none"


def _stats() -> dict[str, object]:
    return build_course_stats(
        [
            TermInput(
                grades=GradeCounts(g12=8, g00=2),
                evals=TermEvalCounts.from_domain(
                    learning=EvalCounts(0, 0, 0, 5, 5), workload=EvalCounts(0, 0, 5, 5, 0)
                ),
            )
        ],
        {"E1A": "Mon 8-12"},
    ).model_dump(mode="json")


def _seed(session: Session, release_id: int, codes: list[str]) -> None:
    session.add(m.DatasetRelease(id=release_id, info_as_of=None, status="published"))
    session.flush()
    for code in codes:
        session.add(
            m.Course(
                release_id=release_id,
                academic_year=YEAR,
                code=code,
                title_en=f"Course {code}",
                ects=7.5,
                language=["English"],
                slots=["E1A"],
                text_json=CourseText(description="<p>hi</p>").model_dump(mode="json"),
                stats_json=_stats(),
            )
        )
    session.flush()
    first = codes[0]
    session.merge(m.Person(id="p1", name="Ann"))
    session.flush()
    session.add_all(
        [
            m.CoursePerson(
                release_id=release_id, academic_year=YEAR, code=first, person_id="p1", role="main"
            ),
            m.PrereqHint(
                release_id=release_id,
                academic_year=YEAR,
                code=first,
                kind="free",
                text="some prose",
            ),
            m.StudyLine(release_id=release_id, code="MATH", name="Mathematics"),
            m.CourseTermStats(
                release_id=release_id,
                code=first,
                term="2025-spring",
                grade_counts=grade_counts_to_array(GradeCounts(g12=8, g00=2)),
            ),
        ]
    )
    session.flush()
    session.add(
        m.CourseStudyLine(
            release_id=release_id, academic_year=YEAR, code=first, study_line_code="MATH"
        )
    )
    if len(codes) > 1:
        session.add(
            m.PrereqEdge(
                release_id=release_id,
                academic_year=YEAR,
                from_code=first,
                to_code=codes[1],
                kind="mandatory",
                group_id=1,
            )
        )


def _publish(session: Session, release_id: int) -> None:
    if session.get(m.CurrentRelease, 1) is None:
        session.add(m.CurrentRelease(id=1, release_id=release_id))
    else:
        session.get(m.CurrentRelease, 1).release_id = release_id  # type: ignore[union-attr]


@pytest.fixture
def db(alembic_cfg: Config, engine: Engine) -> sessionmaker[Session]:
    command.upgrade(alembic_cfg, "head")
    return sessionmaker(engine, expire_on_commit=False)


def test_load_publish_swap_and_fallback_file(db: sessionmaker[Session], tmp_path: Path) -> None:
    path = tmp_path / "cache" / "snapshot.msgpack"
    holder = SnapshotHolder(db, path)

    assert holder.refresh() is False and holder.snapshot is None  # nothing published yet

    with db.begin() as s:
        _seed(s, 1, ["01001", "01002"])
        _publish(s, 1)

    statements: list[str] = []
    engine = db.kw["bind"]
    event.listen(engine, "before_cursor_execute", lambda *a: statements.append(a[2]))
    assert holder.refresh() is True
    assert len(statements) <= 12  # bulk queries only: no per-course round trips

    snap = holder.snapshot
    assert snap is not None and snap.release_id == 1 and path.is_file()
    assert snap.codes == ("01001", "01002")
    assert snap.latest["01001"].teachers[0].name == "Ann"
    assert snap.latest["01001"].prereq_hints[0].text_untrusted == "some prose"
    assert snap.latest["01001"].study_lines == ("MATH",)
    assert snap.unlocks["01001"] == (("01002", "mandatory"),)
    assert snap.study_lines["MATH"].name == "Mathematics"
    assert snap.term_stats["01001"][0].grade.fail_pct == 20.0
    assert snap.rows["01001"].rating == 4.5
    assert search(snap, SearchRequest(q="course 01001")).total >= 1

    assert holder.refresh() is False  # same release: no rebuild
    assert holder.snapshot is snap

    # Database down: a fresh worker serves the file written above (SCAL-03).
    down = SnapshotHolder(
        sessionmaker(
            create_engine(UNREACHABLE, connect_args={"connect_timeout": 2}), expire_on_commit=False
        ),
        path,
    )
    assert down.refresh() is True
    assert down.snapshot is not None and down.snapshot.release_id == 1
    assert down.snapshot.data == snap.data
    assert down.refresh() is False  # still down: keeps what it has

    # A newer release is picked up and swapped by reference.
    with db.begin() as s:
        _seed(s, 2, ["01001", "01002", "01003"])
        _publish(s, 2)
    assert holder.refresh() is True
    assert holder.snapshot is not snap and holder.snapshot.release_id == 2
    assert snap.release_id == 1  # readers holding the old one are unaffected

    # Rollback is the same switch the other way.
    with db.begin() as s:
        _publish(s, 1)
    assert holder.refresh() is True and holder.snapshot.release_id == 1


def test_no_database_and_no_file_is_not_ready(tmp_path: Path) -> None:
    holder = SnapshotHolder(
        sessionmaker(create_engine(UNREACHABLE, connect_args={"connect_timeout": 2})),
        tmp_path / "missing.msgpack",
    )
    assert holder.refresh() is False and holder.snapshot is None


async def test_background_task_loads_and_stops(db: sessionmaker[Session], tmp_path: Path) -> None:
    with db.begin() as s:
        _seed(s, 1, ["01001"])
        _publish(s, 1)
    holder = SnapshotHolder(db, tmp_path / "s.msgpack", poll_seconds=0.05)
    await holder.start()
    try:
        async with asyncio.timeout(10):
            while holder.snapshot is None:  # noqa: ASYNC110
                await asyncio.sleep(0.05)
        assert holder.snapshot.release_id == 1
    finally:
        await holder.stop()
