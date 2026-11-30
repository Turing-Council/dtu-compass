"""Write a candidate release and switch the live pointer (PIPE-07, CAT-12).

Protocol (see the ``dtuca.db.models`` docstring): ``write_candidate`` inserts the whole release
in one transaction, so a crash leaves nothing behind. ``publish`` and ``rollback`` each run one
short transaction that first takes a Postgres advisory lock (``PUBLISH_LOCK``, so two racing
calls serialise even while ``current_release`` is still empty), then upsert the single pointer
row and fix the ``status`` labels. A whole pipeline run holds ``RUN_LOCK`` on top, so only one
run goes at a time. Readers trust only ``current_release``.

``person`` is global, not per release, so a candidate that is never published must not change
it: ``write_candidate`` only inserts persons that do not exist yet (nothing live references
them) and records the name/profile/portrait changes of existing ones in
``sources_json["person_updates"]``; ``publish`` applies them. A rollback does not revert them
(names are not release data).

Each release remembers the one it replaced (``replaced_release_id``, set by ``publish``);
``rollback`` goes back to exactly that release and, because the chain is kept, can be repeated.
``publish`` refuses a candidate older than the live release unless forced: its validation was
measured against another live release.

After the commit, both purge the CDN tag ``release`` once the api reports the new release id
(``dtuca.pipeline.cdn``; inert unless configured, never fails the publish; 02-architecture §4.6).
"""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from sqlalchemy import Engine, func, insert, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from dtuca.db import models as m
from dtuca.pipeline.cdn import purge_release_tag
from dtuca.pipeline.normalise.rows import ReleaseRows, Row
from dtuca.pipeline.validate import DIFF_FIELDS, PreviousRelease, ValidationReport

RUN_LOCK = 7_341_001  # held for a whole run (session level, own connection)
PUBLISH_LOCK = 7_341_002  # held for the duration of one publish/rollback transaction
CHUNK = 500


class RunInProgress(RuntimeError):
    pass


class PublishError(RuntimeError):
    pass


@contextmanager
def run_lock(engine: Engine) -> Iterator[None]:
    """Only one pipeline run at a time; raises ``RunInProgress`` when another holds the lock."""
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        if not conn.scalar(select(func.pg_try_advisory_lock(RUN_LOCK))):
            raise RunInProgress("another pipeline run holds the lock")
        try:
            yield
        finally:
            conn.scalar(select(func.pg_advisory_unlock(RUN_LOCK)))


def current_release_id(session: Session) -> int | None:
    return session.scalar(select(m.CurrentRelease.release_id))


def load_previous(session: Session) -> PreviousRelease | None:
    """The live release's offerings, for the validator's loss check and sample diff."""
    rid = current_release_id(session)
    if rid is None:
        return None
    cols = [getattr(m.Course, f) for f in DIFF_FIELDS]
    stmt = select(m.Course.academic_year, m.Course.code, *cols).where(m.Course.release_id == rid)
    offerings = {
        (year, code): dict(zip(DIFF_FIELDS, values, strict=True))
        for year, code, *values in session.execute(stmt)
    }
    return PreviousRelease(rid, offerings)


def _insert(session: Session, model: Any, release_id: int, rows: list[Row]) -> None:
    for start in range(0, len(rows), CHUNK):
        batch = [{**r, "release_id": release_id} for r in rows[start : start + CHUNK]]
        session.execute(insert(model), batch)


def _person_updates(session: Session, rows: ReleaseRows) -> dict[str, Row]:
    """Existing persons whose name, profile link or portrait URL differs from this release's
    pages. A release without a portrait URL keeps the one a person already has."""
    stmt = select(m.Person.id, m.Person.name, m.Person.profile_url, m.Person.photo_url).where(
        m.Person.id.in_(list(rows.persons))
    )
    updates: dict[str, Row] = {}
    for pid, name, url, photo in session.execute(stmt):
        new = rows.persons[pid]
        values = {
            "name": new["name"],
            "profile_url": new["profile_url"],
            "photo_url": new.get("photo_url") or photo,
        }
        if values != {"name": name, "profile_url": url, "photo_url": photo}:
            updates[pid] = values
    return updates


def write_candidate(session: Session, rows: ReleaseRows, report: ValidationReport) -> int:
    """Insert one release as ``candidate`` in a single transaction; returns its id."""
    try:
        release = m.DatasetRelease(
            status="candidate",
            sources_json={**rows.sources, "person_updates": _person_updates(session, rows)},
            info_as_of=rows.info_as_of,
            grades_as_of=rows.grades_as_of,
            evals_as_of=rows.evals_as_of,
            validation_report_json=report.model_dump(mode="json"),
        )
        session.add(release)
        session.flush()
        rid = release.id
        persons = list(rows.persons.values())
        for start in range(0, len(persons), CHUNK):
            session.execute(
                pg_insert(m.Person)
                .values(persons[start : start + CHUNK])
                .on_conflict_do_nothing(index_elements=[m.Person.id])
            )
        # Parents before children (composite foreign keys).
        _insert(session, m.StudyLine, rid, list(rows.study_lines.values()))
        _insert(session, m.Course, rid, rows.courses)
        _insert(session, m.CoursePerson, rid, rows.course_persons)
        _insert(session, m.CourseStudyLine, rid, rows.course_study_lines)
        _insert(session, m.PrereqHint, rid, rows.prereq_hints)
        _insert(session, m.PrereqEdge, rid, rows.prereq_edges)
        _insert(session, m.CourseTermStats, rid, rows.term_stats)
        session.commit()
    except BaseException:
        session.rollback()
        raise
    return rid


def _point_at(session: Session, release_id: int) -> None:
    stmt = pg_insert(m.CurrentRelease).values(id=1, release_id=release_id)
    session.execute(
        stmt.on_conflict_do_update(
            index_elements=[m.CurrentRelease.id],
            set_={"release_id": stmt.excluded.release_id, "switched_at": func.now()},
        )
    )


def publish(session: Session, release_id: int, *, force: bool = False) -> None:
    """Make a candidate the live release. A failed validation needs ``force`` (DQ-01)."""
    try:
        session.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PUBLISH_LOCK})
        release = session.get(m.DatasetRelease, release_id, with_for_update=True)
        if release is None:
            raise PublishError(f"release {release_id} does not exist")
        if release.status != "candidate":
            raise PublishError(f"release {release_id} is {release.status}, not a candidate")
        live = current_release_id(session)
        if live is not None and release_id < live and not force:
            raise PublishError(
                f"release {release_id} is older than the live release {live}; "
                "re-run the pipeline, or --force"
            )
        report = release.validation_report_json or {}
        if not report.get("ok"):
            if not force:
                raise PublishError(
                    f"release {release_id} failed validation; review its report, then --force"
                )
            release.validation_report_json = {**report, "published_despite_errors": True}
        for pid, values in release.sources_json.get("person_updates", {}).items():
            session.execute(update(m.Person).where(m.Person.id == pid).values(**values))
        release.replaced_release_id = live
        _point_at(session, release_id)
        release.status = "published"
        session.commit()
    except BaseException:
        session.rollback()
        raise
    purge_release_tag(release_id)


def rollback(session: Session) -> tuple[int, int]:
    """Point back at the release that was live before the current one (``replaced_release_id``);
    returns ``(from_id, to_id)``. Repeatable: the target's own predecessor is next."""
    try:
        session.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PUBLISH_LOCK})
        current = current_release_id(session)
        if current is None:
            raise PublishError("nothing is published, nothing to roll back")
        previous = session.scalar(
            select(m.DatasetRelease.replaced_release_id).where(m.DatasetRelease.id == current)
        )
        if previous is None:
            raise PublishError(f"release {current} replaced no release: nothing to roll back to")
        _point_at(session, previous)
        session.execute(
            update(m.DatasetRelease)
            .where(m.DatasetRelease.id == current)
            .values(status="rolled_back")
        )
        session.commit()
    except BaseException:
        session.rollback()
        raise
    purge_release_tag(previous)
    return current, previous
