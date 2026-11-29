from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from dtuca.api.app import app
from dtuca.catalogue.payloads import TermEvalCounts
from dtuca.catalogue.snapshot import (
    PrereqRef,
    Snapshot,
    SnapshotHolder,
    StudyLineRec,
    Teacher,
    TermStatRec,
    read_cache,
    write_cache,
)
from dtuca.domain.metrics import EvalCounts

from .factories import offering, snapshot


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering(
            "01002",
            "2025-2026",
            prereqs=(PrereqRef(from_code="01001", kind="mandatory", group_id=1),),
            teachers=(Teacher(person_id="p1", name="Ann", role="main"),),
        ),
        offering("01002", "2023-2024", title_en="Older"),
        offering("01001", "2025-2026"),
        offering(
            "04001",
            "2025-2026",
            prereqs=(PrereqRef(from_code="01001", kind="recommended", group_id=1),),
        ),
        term_stats=(
            TermStatRec(
                code="01001", term="2025-spring", grade_counts=(5, 0, 0, 0, 0, 5, 0, 0, 0, 0)
            ),
            TermStatRec(code="01001", term="2024-autumn", grades_hidden=True),
            TermStatRec(
                code="01001",
                term="2023-autumn",
                eval_counts=TermEvalCounts.from_domain(workload=EvalCounts(0, 0, 0, 0, 2)),
                inherited_from_code="01000",
            ),
        ),
        study_lines=(StudyLineRec(code="MATH", name="Mathematics"),),
        release_id=7,
    )


def test_indexes(snap: Snapshot) -> None:
    assert snap.release_id == 7
    assert snap.codes == ("01001", "01002", "04001")
    assert snap.latest["01002"].academic_year == "2025-2026"
    assert snap.offerings[("01002", "2023-2024")].title_en == "Older"
    assert snap.years["01002"] == ("2025-2026", "2023-2024")
    assert snap.unlocks["01001"] == (("01002", "mandatory"), ("04001", "recommended"))
    assert snap.teachers["p1"] == frozenset({"01002"})
    assert snap.study_lines["MATH"].name == "Mathematics"


def test_term_stats_are_ordered_and_derived(snap: Snapshot) -> None:
    views = snap.term_stats["01001"]
    assert [v.term for v in views] == ["2023-autumn", "2024-autumn", "2025-spring"]
    assert views[0].evals is not None and views[0].evals.overworked_pct == 100.0
    assert views[0].inherited_from_code == "01000"
    assert views[1].grade.state == "hidden"
    assert views[2].grade.fail_pct == 50.0


def test_cache_roundtrip_rebuilds_an_equal_snapshot(snap: Snapshot, tmp_path: Path) -> None:
    path = tmp_path / "sub" / "snapshot.msgpack"
    write_cache(snap.data, path)
    assert not list(path.parent.glob("*.tmp"))
    data = read_cache(path)
    assert data == snap.data
    again = Snapshot.build(data)
    assert again.rows == snap.rows and again.unlocks == snap.unlocks


def test_cache_missing_or_corrupt_is_none(tmp_path: Path) -> None:
    assert read_cache(tmp_path / "nope") is None
    bad = tmp_path / "bad"
    bad.write_bytes(b"\xc1not msgpack")
    assert read_cache(bad) is None


def test_readyz_follows_the_holder(snap: Snapshot) -> None:
    holder = SnapshotHolder.__new__(SnapshotHolder)  # no database involved
    holder.snapshot = None
    app.state.snapshots = holder
    try:
        client = TestClient(app)
        assert client.get("/readyz").status_code == 503
        holder.snapshot = snap
        r = client.get("/readyz")
        assert r.status_code == 200
        assert r.json() == {
            "ready": True,
            "release_id": 7,
            "data_as_of": {"info": None, "grades": None, "evals": None},
        }
    finally:
        app.state.snapshots = None
