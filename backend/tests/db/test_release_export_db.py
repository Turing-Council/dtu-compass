"""export -> import into an empty database -> the Snapshot loads identical courses (OPS-04)."""

import gzip
import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, func, select, text
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import SnapshotData, load_data
from dtuca.db import models as m
from dtuca.pipeline import cli, export
from dtuca.pipeline.export import ImportFormatError, import_release
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.publish import current_release_id
from dtuca.pipeline.run import normalise_and_store

pytestmark = pytest.mark.db

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


@pytest.fixture
def session(alembic_cfg: Config, engine: Engine) -> Iterator[Session]:
    command.upgrade(alembic_cfg, "head")
    with Session(engine, expire_on_commit=False) as s:
        yield s


def _empty_database(engine: Engine, alembic_cfg: Config) -> None:
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    command.upgrade(alembic_cfg, "head")


def _canonical(data: SnapshotData) -> str:
    """The loader's queries have no ORDER BY, so row order is storage order: compare as sets."""

    def norm(x: object) -> object:
        if isinstance(x, dict):
            return {k: norm(v) for k, v in x.items()}
        if isinstance(x, list):
            return sorted((norm(v) for v in x), key=lambda v: json.dumps(v, sort_keys=True))
        return x

    return json.dumps(norm(data.model_dump(mode="json") | {"release_id": 0}), sort_keys=True)


def _write(path: Path, *lines: object) -> Path:
    with gzip.open(path, "wb") as f:
        f.write(b"".join(json.dumps(x).encode() + b"\n" for x in lines))
    return path


def test_export_import_roundtrip_is_identical_and_idempotent(
    session: Session, engine: Engine, alembic_cfg: Config, pipeline_store: RawStore, tmp_path: Path
) -> None:
    result = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert result.published
    before = load_data(session, result.release_id)
    out = tmp_path / "release.jsonl.gz"
    assert cli.main(["export", "--release", "current", "--out", str(out)]) == 0
    again = tmp_path / "again.jsonl.gz"
    assert cli.main(["export", "--release", str(result.release_id), "--out", str(again)]) == 0
    assert out.read_bytes() == again.read_bytes()  # deterministic

    session.close()
    _empty_database(engine, alembic_cfg)
    assert cli.main(["import", "--in", str(out), "--publish"]) == 0
    with Session(engine) as s:
        rid = current_release_id(s)
        assert rid is not None
        after = load_data(s, rid)
        assert _canonical(after) == _canonical(before)
        assert after.offerings and after.term_stats and after.study_lines
        assert s.get(m.DatasetRelease, rid).status == "published"  # type: ignore[union-attr]
        assert s.scalar(select(func.count()).select_from(m.Person)) == 11

        # Same file again: nothing new, even though the live pointer already moved on.
        assert cli.main(["import", "--in", str(out), "--publish"]) == 0
        assert s.scalar(select(func.count()).select_from(m.DatasetRelease)) == 1
        assert s.scalar(select(func.count()).select_from(m.Course)) == len(after.offerings)
        assert import_release(s, out, publish_it=True) == (rid, False)


def test_import_without_publish_leaves_a_candidate(
    session: Session, pipeline_store: RawStore, tmp_path: Path
) -> None:
    live = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    out = tmp_path / "r.jsonl.gz"
    assert cli.main(["export", "--out", str(out)]) == 0
    assert cli.main(["export", "--release", "latest", "--out", str(out)]) == 0
    assert cli.main(["import", "--in", str(out), "--publish", "--if-empty"]) == 0
    assert session.scalar(select(func.count()).select_from(m.DatasetRelease)) == 1  # skipped
    rid, created = import_release(session, out)
    assert created and rid != live.release_id
    assert current_release_id(session) == live.release_id
    release = session.get(m.DatasetRelease, rid)
    assert release is not None and release.status == "candidate"
    assert release.sources_json["imported"]["sha256"]


def test_import_rejects_other_versions_and_broken_files(session: Session, tmp_path: Path) -> None:
    header = {"format": "dtuca-release", "version": 1, "release": {}, "counts": {}}
    with pytest.raises(ImportFormatError, match="format version 2"):
        import_release(session, _write(tmp_path / "v2.gz", {**header, "version": 2}))
    with pytest.raises(ImportFormatError, match="not a dtuca-release file"):
        import_release(session, _write(tmp_path / "other.gz", {"hello": 1}))
    plain = tmp_path / "plain.gz"
    plain.write_text("not gzip")
    with pytest.raises(ImportFormatError, match="not a readable"):
        import_release(session, plain)
    release: dict[str, object] = {
        "sources_json": {},
        "info_as_of": None,
        "grades_as_of": None,
        "evals_as_of": None,
        "validation_report_json": None,
        "embedding_model": None,
    }
    empty = {**header, "release": release}
    tables = {t: 0 for t in ("person", "study_line", "course", "course_person")}
    with pytest.raises(ImportFormatError, match="do not match"):
        import_release(session, _write(tmp_path / "t.gz", {**empty, "counts": tables}))
    # A count that disagrees with the rows rolls everything back.
    counts = {
        t: 0
        for t in (
            "person study_line course course_person course_study_line "
            "prereq_hint prereq_edge course_term_stats course_embedding"
        ).split()
    }
    with pytest.raises(ImportFormatError, match="row counts"):
        import_release(
            session,
            _write(
                tmp_path / "c.gz",
                {**empty, "counts": counts},
                {"t": "study_line", "r": {"code": "X", "name": "X", "level": None}},
            ),
        )
    assert session.scalar(select(func.count()).select_from(m.DatasetRelease)) == 0
    assert session.scalar(select(func.count()).select_from(m.StudyLine)) == 0


def test_export_cli_reports_unpublished_database(session: Session, tmp_path: Path) -> None:
    assert cli.main(["export", "--out", str(tmp_path / "x.gz")]) == 1
    assert cli.main(["export", "--release", "latest", "--out", str(tmp_path / "x.gz")]) == 1
    assert cli.main(["export", "--release", "abc", "--out", str(tmp_path / "x.gz")]) == 2
    assert not (tmp_path / "x.gz").exists()


def _rewrite(src: Path, dst: Path, edit: Callable[[dict[str, Any]], dict[str, Any] | None]) -> Path:
    """Copy an export, passing every row (not the header) through ``edit``; None drops the row.
    The header counts follow."""
    with gzip.open(src, "rt") as f:
        header, *rest = (json.loads(line) for line in f)
    kept = [row for row in map(edit, rest) if row is not None]
    header["counts"] = {t: sum(1 for r in kept if r["t"] == t) for t in header["counts"]}
    return _write(dst, header, *kept)


def _newest_report(session: Session) -> dict[str, Any]:
    stmt = select(m.DatasetRelease.validation_report_json).order_by(m.DatasetRelease.id.desc())
    report = session.scalars(stmt).first()
    assert report is not None
    return dict(report)


def test_import_revalidates_against_the_live_release(
    session: Session, pipeline_store: RawStore, tmp_path: Path
) -> None:
    live = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    full = tmp_path / "full.jsonl.gz"
    assert cli.main(["export", "--out", str(full)]) == 0

    # A "demo" that lacks one of the live release's five offerings: over the 5 % loss gate.
    def drop_02105(row: dict[str, Any]) -> dict[str, Any] | None:
        r = row["r"]
        return None if "02105" in (r.get("code"), r.get("to_code")) else row

    small = _rewrite(full, tmp_path / "small.jsonl.gz", drop_02105)
    assert cli.main(["import", "--in", str(small), "--publish"]) == 1
    assert current_release_id(session) == live.release_id
    newest = session.scalars(select(m.DatasetRelease).order_by(m.DatasetRelease.id.desc())).first()
    assert newest is not None and newest.status == "candidate"
    report = _newest_report(session)
    assert not report["ok"] and any("missing" in e for e in report["errors"])
    candidate = newest.id
    session.expire_all()
    assert cli.main(["import", "--in", str(small), "--publish", "--force"]) == 0
    assert current_release_id(session) == candidate  # the same candidate, now forced


def test_a_forged_ok_report_is_not_trusted(
    session: Session, pipeline_store: RawStore, tmp_path: Path
) -> None:
    normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    full = tmp_path / "full.jsonl.gz"
    assert cli.main(["export", "--out", str(full)]) == 0

    def break_stats(row: dict[str, Any]) -> dict[str, Any] | None:
        if row["t"] == "course":
            row["r"]["stats_json"] = {"nonsense": True}
        return row

    forged = _rewrite(full, tmp_path / "forged.jsonl.gz", break_stats)
    with gzip.open(forged, "rt") as f:
        assert json.loads(f.readline())["release"]["validation_report_json"]["ok"] is True
    before = current_release_id(session)
    assert cli.main(["import", "--in", str(forged), "--publish"]) == 1
    assert current_release_id(session) == before
    report = _newest_report(session)
    assert not report["ok"] and "stats_json invalid" in report["errors"][0]


def test_reseeding_a_replaced_file_makes_it_live_again(
    session: Session, pipeline_store: RawStore, tmp_path: Path
) -> None:
    normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    out = tmp_path / "a.jsonl.gz"
    assert cli.main(["export", "--out", str(out)]) == 0
    first, created = import_release(session, out, publish_it=True)
    assert created and current_release_id(session) == first
    newer = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert current_release_id(session) == newer.release_id
    again, created = import_release(session, out, publish_it=True)
    assert created and again not in (first, newer.release_id)
    assert current_release_id(session) == again  # re-validated and republished, not a silent no-op


def test_import_refuses_oversized_lines_and_files(
    session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    counts = {t.name: 0 for t in (export.PERSON, *export.TABLES)}
    release: dict[str, Any] = {"sources_json": {}, **dict.fromkeys(export._RELEASE_COLUMNS)}
    header = {"format": "dtuca-release", "version": 1, "release": release, "counts": counts}
    big = _write(tmp_path / "big.gz", header, {"t": "person", "r": {"id": "x" * 5000}})
    monkeypatch.setattr(export, "MAX_LINE_BYTES", 1000)
    with pytest.raises(ImportFormatError, match="longer than 1000"):
        import_release(session, big)
    monkeypatch.setattr(export, "MAX_LINE_BYTES", 8 << 20)
    monkeypatch.setattr(export, "MAX_TOTAL_BYTES", 1000)
    with pytest.raises(ImportFormatError, match="more than 1000 bytes"):
        import_release(session, big)
