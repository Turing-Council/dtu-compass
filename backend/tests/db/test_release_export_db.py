"""export -> import into an empty database -> the Snapshot loads identical courses (OPS-04)."""

import gzip
import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, func, select, text
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import SnapshotData, load_data
from dtuca.db import models as m
from dtuca.pipeline import cli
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
