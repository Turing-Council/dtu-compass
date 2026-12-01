"""Fixtures -> normalise -> validate -> publish -> Snapshot; rollback; failed validation."""

from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import Snapshot, load_data
from dtuca.db import models as m
from dtuca.pipeline import cli, vocabulary
from dtuca.pipeline.corpus import load_corpus
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.fetch.sources import course_page
from dtuca.pipeline.normalise import normalise
from dtuca.pipeline.publish import (
    PublishError,
    RunInProgress,
    current_release_id,
    publish,
    rollback,
    run_lock,
    write_candidate,
)
from dtuca.pipeline.run import normalise_and_store
from dtuca.pipeline.validate import validate

pytestmark = pytest.mark.db

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


@pytest.fixture
def session(alembic_cfg: Config, engine: Engine) -> Iterator[Session]:
    command.upgrade(alembic_cfg, "head")
    with Session(engine, expire_on_commit=False) as s:
        yield s


def count(session: Session, model: type[m.Base], release_id: int) -> int:
    stmt = select(func.count()).select_from(model).where(model.release_id == release_id)  # type: ignore[attr-defined]
    return session.scalar(stmt) or 0


def test_published_release_loads_through_the_snapshot(
    session: Session, pipeline_store: RawStore
) -> None:
    result = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert result.report.ok and result.published
    rid = result.release_id
    assert current_release_id(session) == rid

    release = session.get(m.DatasetRelease, rid)
    assert release is not None and release.status == "published"
    today = datetime.now(UTC).date()  # the raw store dates fetches in UTC
    assert (release.info_as_of, release.grades_as_of, release.evals_as_of) == (today, today, today)
    assert release.validation_report_json is not None and release.validation_report_json["ok"]
    assert release.sources_json["years"] == YEARS
    assert count(session, m.Course, rid) == 5 and result.vocabulary_added > 100

    snap = Snapshot.build(load_data(session, rid))  # the contract holds: payloads validate
    assert snap.years["02105"] == ("2026-2027", "2025-2026")
    assert snap.latest["02105"].ects == 5.0 and snap.latest["02105"].slots == ("F2B",)
    # stats: pooled over own and inherited terms
    stats = snap.latest["02105"].stats
    assert stats.grade.state == "ok" and stats.grade.total_students and stats.terms_run >= 2
    assert stats.eval.learning.votes == 86 + 148  # F26 + F22

    # per-year teachers (§5 #15)
    def names(year: str) -> list[str]:
        return [t.name for t in snap.offerings[("02105", year)].teachers]

    assert names("2026-2027") == ["Philip Bille", "Inge Li Gørtz"]
    assert names("2025-2026") == ["Ole Gammel", "Eva Gammel"]
    assert snap.teachers["dtu-53341"] == {"02105"}
    # prerequisites, from the page's real text `(02002/…/02102).(01017/01019)`: two OR-groups
    recommended = [p for p in snap.latest["02105"].prereqs if p.kind == "recommended"]
    group = {p.from_code: p.group_id for p in recommended}
    assert set(group) == {"02002", "02003", "02100", "02101", "02102", "01017", "01019"}
    assert group["02002"] == group["02102"] != group["01017"] == group["01019"]
    assert ("02105", "recommended") in snap.unlocks["01017"]
    mandatory = {
        p.from_code: p.group_id for p in snap.latest["02105"].prereqs if p.kind == "mandatory"
    }
    assert len(set(mandatory.values())) == 4  # `01904.02326.02312.02324`: dots are AND
    assert ("02105", "mandatory") in snap.unlocks["02312"]
    # inherited terms (CAT-17) and discontinued (CAT-13)
    inherited = {v.term: v.inherited_from_code for v in snap.term_stats["02105"]}
    assert inherited["2025-autumn"] == "KU002" and inherited["2025-spring"] is None
    assert "02002" in snap.all_codes and "02002" not in snap.current
    assert {"02105", "KU002", "MA100"} <= snap.current
    assert snap.latest["KU002"].grading_scale == "7-step" and snap.latest["MA100"].ects == 2.5
    assert "bsc-data-science-and-management" in snap.study_lines


def test_second_publish_and_rollback(session: Session, pipeline_store: RawStore) -> None:
    first = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    second = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    third = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert first.release_id < second.release_id < third.release_id and third.published
    assert second.vocabulary_added == 0  # seeding is idempotent
    assert current_release_id(session) == third.release_id
    assert third.report.previous == {"release_id": second.release_id, "offerings": 5}
    replaced = dict(
        session.execute(select(m.DatasetRelease.id, m.DatasetRelease.replaced_release_id)).all()
    )
    assert replaced == {
        first.release_id: None,
        second.release_id: first.release_id,
        third.release_id: second.release_id,
    }

    # rollback goes to the release that was live before, and can be repeated
    assert rollback(session) == (third.release_id, second.release_id)
    assert current_release_id(session) == second.release_id
    assert Snapshot.build(load_data(session, second.release_id)).release_id == second.release_id
    assert count(session, m.Course, third.release_id) == 5  # kept for inspection
    assert rollback(session) == (second.release_id, first.release_id)
    statuses = dict(session.execute(select(m.DatasetRelease.id, m.DatasetRelease.status)).all())
    assert statuses == {
        first.release_id: "published",
        second.release_id: "rolled_back",
        third.release_id: "rolled_back",
    }
    with pytest.raises(PublishError, match="replaced no release"):
        rollback(session)
    with pytest.raises(PublishError, match="not a candidate"):
        publish(session, second.release_id)


def test_publish_and_rollback_purge_the_cdn_tag_for_the_live_release(
    session: Session, pipeline_store: RawStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    purged: list[int] = []
    monkeypatch.setattr("dtuca.pipeline.publish.purge_release_tag", purged.append)
    first = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    second = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert purged == [first.release_id, second.release_id]
    rollback(session)
    assert purged[-1] == first.release_id  # the id the api must now report, not the rolled-back one


def test_failed_validation_leaves_a_candidate_and_nothing_published(
    session: Session, pipeline_store: RawStore
) -> None:
    live = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    key = course_page("2026-2027", "02105")
    doc = pipeline_store.latest(key.key)
    assert doc is not None
    changed = doc.text().replace("Cybertechnology", "Underwater Basket Weaving")
    changed = changed.replace("Philip Bille", "Philip Renamed")
    pipeline_store.save(key.key, key.url, changed.encode(), 200)
    assert session.get(m.Person, "dtu-53341").name == "Philip Bille"  # type: ignore[union-attr]

    bad = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert not bad.report.ok and not bad.published
    assert any("Underwater Basket Weaving" in e for e in bad.report.errors)
    assert set(bad.report.unknown_vocabulary) == {  # two raw spellings of the renamed line
        "Technology Core Courses, Underwater Basket Weaving",
        "Programme specific course (BSc), Underwater Basket Weaving",
    }

    release = session.get(m.DatasetRelease, bad.release_id)
    assert release is not None and release.status == "candidate"
    assert release.validation_report_json is not None and not release.validation_report_json["ok"]
    assert current_release_id(session) == live.release_id  # nothing was switched
    assert count(session, m.Course, bad.release_id) == 5  # rows are there to review

    # a candidate that is never published leaves the live release's persons alone
    session.expire_all()
    assert session.get(m.Person, "dtu-53341").name == "Philip Bille"  # type: ignore[union-attr]

    with pytest.raises(PublishError, match="failed validation"):
        publish(session, bad.release_id)
    assert current_release_id(session) == live.release_id
    publish(session, bad.release_id, force=True)  # an admin reviewed it (DQ-01)
    session.expire_all()
    assert session.get(m.Person, "dtu-53341").name == "Philip Renamed"  # type: ignore[union-attr]
    assert current_release_id(session) == bad.release_id
    session.refresh(release)
    assert release.status == "published"
    assert release.validation_report_json is not None
    assert release.validation_report_json["published_despite_errors"] is True


def test_a_failing_write_leaves_no_partial_release(
    session: Session, pipeline_store: RawStore
) -> None:
    session.commit()
    vocabulary.seed(session)
    session.commit()
    rows = normalise(load_corpus(pipeline_store, YEARS), vocabulary.load(session))
    rows.course_persons.append({**rows.course_persons[0], "code": "NOPE1"})  # breaks a foreign key
    with pytest.raises(IntegrityError):
        write_candidate(session, rows, validate(rows, None))
    assert session.scalar(select(func.count()).select_from(m.DatasetRelease)) == 0
    assert session.scalar(select(func.count()).select_from(m.Course)) == 0


def test_only_one_run_at_a_time(engine: Engine, alembic_cfg: Config) -> None:
    with run_lock(engine):
        with pytest.raises(RunInProgress):
            with run_lock(engine):
                pass
    with run_lock(engine):  # released again
        pass


def test_seeded_vocabulary_never_overwrites_database_edits(session: Session) -> None:
    assert vocabulary.seed(session) > 100
    session.commit()
    row = session.scalars(
        select(m.VocabularyMap).where(m.VocabularyMap.canonical_value != "")
    ).first()
    assert row is not None
    row.canonical_value = "BSc, Edited by a human"
    session.commit()
    assert vocabulary.seed(session) == 0
    session.refresh(row)
    assert row.canonical_value == "BSc, Edited by a human"


def test_cli_run_publish_and_rollback(
    session: Session, pipeline_store: RawStore, capsys: pytest.CaptureFixture[str]
) -> None:
    store_dir = str(pipeline_store.root)
    run = ["--raw-store", store_dir, "run", "--years", "2021-2022..2026-2027", "--no-fetch"]
    assert cli.main(run) == 0  # valid, but not published without --publish
    out = capsys.readouterr().out
    assert "validation: OK" in out and "is a candidate" in out
    assert current_release_id(session) is None

    assert cli.main([*run, "--publish"]) == 0
    assert "is now live" in capsys.readouterr().out
    assert current_release_id(session) == 2

    # an older candidate was validated against another live release: refused without --force
    assert cli.main(["publish", "1"]) == 1
    assert "older than the live release 2" in capsys.readouterr().out
    assert current_release_id(session) == 2
    assert cli.main(["publish", "1", "--force"]) == 0
    assert current_release_id(session) == 1
    assert cli.main(["rollback"]) == 0  # back to the release that was live before: 2
    assert current_release_id(session) == 2
    assert cli.main(["rollback"]) == 1  # release 2 replaced nothing
    assert "replaced no release" in capsys.readouterr().out
