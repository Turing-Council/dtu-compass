"""v1 excerpts + our saved pages -> release -> Snapshot: history from v1, current info from us."""

import gzip
import json
from collections.abc import Callable, Iterator
from datetime import date
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import Snapshot, load_data
from dtuca.db import models as m
from dtuca.domain.metrics import GradeCounts
from dtuca.pipeline.export import export_release
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.publish import current_release_id, publish
from dtuca.pipeline.run import normalise_and_store
from dtuca.pipeline.sources.v1 import COMMIT

pytestmark = pytest.mark.db

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


@pytest.fixture
def session(alembic_cfg: Config, engine: Engine) -> Iterator[Session]:
    command.upgrade(alembic_cfg, "head")
    with Session(engine, expire_on_commit=False) as s:
        yield s


@pytest.fixture
def store(pipeline_store: RawStore, add_v1: Callable[[RawStore], None]) -> RawStore:
    add_v1(pipeline_store)
    return pipeline_store


def test_snapshot_has_v1_history_and_our_current_pages(session: Session, store: RawStore) -> None:
    result = normalise_and_store(session, store, YEARS, publish_if_valid=True, v1_commit=COMMIT)
    assert result.report.ok and result.published, result.report.errors
    release = session.get(m.DatasetRelease, result.release_id)
    assert release is not None
    v1 = release.sources_json["v1"]
    assert v1["commit"] == COMMIT and len(v1["files"]) == 13 and v1["used"]["offerings"] == 7
    assert release.sources_json["fetched"]["info"] == date.today().isoformat()  # our fetch dates
    assert {"v1_info", "v1_grades", "v1_evals"} <= set(result.report.parse)

    snap = Snapshot.build(load_data(session, result.release_id))
    # history from v1, the years we fetched from us
    assert snap.years["02105"] == ("2026-2027", "2025-2026", "2022-2023")
    assert snap.offerings[("02105", "2022-2023")].title_en == "Algorithms and Data Structures 1"
    assert snap.offerings[("02105", "2022-2023")].slots == ("F2B",)

    def teachers(year: str) -> list[str]:
        return [t.name for t in snap.offerings[("02105", year)].teachers]

    assert teachers("2026-2027") == ["Philip Bille", "Inge Li Gørtz"]  # our page
    assert teachers("2025-2026") == ["Ole Gammel", "Eva Gammel"]  # ours beats v1's row
    assert teachers("2022-2023") == ["Philip Bille", "Inge Li Gørtz"]  # v1's year-specific cells
    assert snap.teachers["dtu-53341"] >= {"02105"}  # one person across our pages and v1's
    # a code only v1 knows for the latest year, with its study lines
    assert snap.latest["KU101"].study_lines
    # terms: v1's 2023-spring and our 2025-spring pool into one history
    terms = {t.term: t for t in snap.term_stats["02105"]}
    assert {"2023-spring", "2025-spring", "2026-spring"} <= set(terms)
    assert terms["2023-spring"].counts == GradeCounts(45, 71, 97, 52, 40, 60, 8, absent=42)
    assert terms["2023-spring"].eval_counts is not None  # from v1
    stats = snap.latest["02105"].stats
    assert stats.terms_run >= 3 and stats.grade.state == "ok"
    # our hidden marker is still there and v1 did not turn its all-"No data" rows into one
    assert {t.term: t.grade.state for t in snap.term_stats["01005"]}["2024-autumn"] == "hidden"
    assert "2023-spring" not in {t.term for t in snap.term_stats["KU002"]}  # unknown, not hidden


def test_portraits_reach_existing_persons_on_publish(session: Session, store: RawStore) -> None:
    first = normalise_and_store(session, store, YEARS, publish_if_valid=True)  # without v1
    assert session.get(m.Person, "dtu-53341").photo_url is None  # type: ignore[union-attr]

    second = normalise_and_store(session, store, YEARS, v1_commit=COMMIT)
    release = session.get(m.DatasetRelease, second.release_id)
    assert release is not None
    updates = release.sources_json["person_updates"]
    assert updates["dtu-53341"]["photo_url"].startswith("https://orbit.dtu.dk/files-asset/")
    session.expire_all()
    assert session.get(m.Person, "dtu-53341").photo_url is None  # type: ignore[union-attr]
    assert current_release_id(session) == first.release_id  # a candidate changes nothing live

    publish(session, second.release_id)
    session.expire_all()
    person = session.get(m.Person, "dtu-53341")
    assert person is not None and person.photo_url and person.photo_url.startswith("https://")

    # dropping v1 from a later run would lose its offerings: the loss check blocks that release
    third = normalise_and_store(session, store, YEARS)
    assert not third.report.ok and any("are missing" in e for e in third.report.errors)


def test_the_export_carries_the_portrait_url(
    session: Session, store: RawStore, tmp_path: Path
) -> None:
    result = normalise_and_store(session, store, YEARS, publish_if_valid=True, v1_commit=COMMIT)
    out = tmp_path / "release.jsonl.gz"
    export_release(session, result.release_id, out)
    with gzip.open(out, "rt", encoding="utf-8") as f:
        docs = [json.loads(line) for line in f]
    people = {d["r"]["id"]: d["r"] for d in docs if d.get("t") == "person"}
    assert people["dtu-53341"]["photo_url"].startswith("https://orbit.dtu.dk/")
    assert docs[0]["release"]["sources_json"]["v1"]["commit"] == COMMIT
