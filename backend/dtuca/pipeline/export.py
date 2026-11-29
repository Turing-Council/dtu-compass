"""Export one release to a file and import it back (OPS-04, issue #23).

Lets a fresh checkout have a published catalogue without scraping DTU: a release's rows are
dumped to gzipped JSON lines, committed (small demo) or kept locally (full), and imported into any
database through the normal publish path.

Format ``dtuca-release`` version 1, one JSON document per line, deterministic (same release, same
bytes): line 1 is the header ``{"format", "version", "release": {...}, "counts": {table: n}}``,
every other line ``{"t": table, "r": {column: value}}`` in foreign-key order (the ``person`` rows
the release references first, then the release tables without ``release_id``). Decimals are
strings, dates ISO strings, bytes base64.

Import is idempotent: the release it creates remembers the SHA-256 of the uncompressed file in
``sources_json["imported"]``; importing the same file again finds it and changes nothing.
``vocabulary_map`` is not exported: no release row references it and ``pipeline run`` seeds it.
"""

import base64
import gzip
import hashlib
import json
import os
import tempfile
from collections.abc import Iterator
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import Date as SqlDate
from sqlalchemy import (
    DateTime,
    LargeBinary,
    Numeric,
    Table,
    func,
    insert,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from dtuca.db import models as m
from dtuca.pipeline.embed import embed_candidate
from dtuca.pipeline.normalise.rows import ReleaseRows
from dtuca.pipeline.publish import PUBLISH_LOCK, current_release_id, load_previous, publish
from dtuca.pipeline.validate import validate

FORMAT = "dtuca-release"
VERSION = 1
CHUNK = 500
_META = m.Base.metadata.tables
PERSON = _META["person"]
# Parents before children (composite foreign keys), like ``publish.write_candidate``.
TABLES = tuple(
    _META[n]
    for n in (
        "study_line",
        "course",
        "course_person",
        "course_study_line",
        "prereq_hint",
        "prereq_edge",
        "course_term_stats",
        "course_embedding",
    )
)
# validation_report_json is exported for reading but never imported: the importer re-validates.
_RELEASE_COLUMNS = ("info_as_of", "grades_as_of", "evals_as_of", "embedding_model")
MAX_LINE_BYTES = 8 << 20
MAX_TOTAL_BYTES = 2 << 30


class ExportError(RuntimeError):
    pass


class ImportFormatError(ExportError):
    pass


def _encode(value: Any) -> Any:
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, date | datetime):
        return value.isoformat()
    if isinstance(value, bytes):
        return base64.b64encode(value).decode("ascii")
    return value


def _decode(table: Table, column: str, value: Any) -> Any:
    kind = table.c[column].type
    if value is None:
        return None
    if isinstance(kind, Numeric):
        return Decimal(value)
    if isinstance(kind, DateTime):
        return datetime.fromisoformat(value)
    if isinstance(kind, SqlDate):
        return date.fromisoformat(value)
    if isinstance(kind, LargeBinary):
        return base64.b64decode(value)
    return value


def _line(obj: Any) -> bytes:
    return (json.dumps(obj, separators=(",", ":"), ensure_ascii=False) + "\n").encode()


def _data_columns(table: Table) -> list[str]:
    return [c.name for c in table.columns if c.name != "release_id"]


def _select(table: Table, release_id: int) -> Any:
    """Rows of one table for a release; ``person`` is global, so only the people it references."""
    if table is PERSON:
        used = select(m.CoursePerson.person_id).where(m.CoursePerson.release_id == release_id)
        return select(PERSON).where(PERSON.c.id.in_(used)).order_by(PERSON.c.id)
    cols = [table.c[n] for n in _data_columns(table)]
    where = table.c.release_id == release_id
    return select(*cols).where(where).order_by(*table.primary_key.columns)


def _count(session: Session, table: Table, release_id: int) -> int:
    sub = _select(table, release_id).order_by(None).subquery()
    return session.scalar(select(func.count()).select_from(sub)) or 0


def export_release(
    session: Session, release_id: int | None, out: Path
) -> tuple[int, dict[str, int]]:
    """Write release ``release_id`` (None: the live one) to ``out``; returns ``(id, counts)``."""
    release_id = release_id if release_id is not None else current_release_id(session)
    if release_id is None:
        raise ExportError("nothing is published; pass --release ID")
    release = session.get(m.DatasetRelease, release_id)
    if release is None:
        raise ExportError(f"release {release_id} does not exist")
    sources = {
        k: v for k, v in release.sources_json.items() if k not in ("person_updates", "imported")
    }
    tables = (PERSON, *TABLES)
    # Release rows never change, so counting up front (the header comes first) is safe.
    counts = {t.name: _count(session, t, release_id) for t in tables}
    header = {
        "format": FORMAT,
        "version": VERSION,
        "release": {
            "sources_json": sources,
            **{c: _encode(getattr(release, c)) for c in _RELEASE_COLUMNS},
            "validation_report_json": release.validation_report_json,
        },
        "counts": counts,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=out.parent, prefix=".tmp-")
    try:
        with (
            os.fdopen(fd, "wb") as raw,
            gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=9) as gz,
        ):
            gz.write(_line(header))
            for table in tables:
                stmt = _select(table, release_id).execution_options(yield_per=CHUNK)
                for row in session.execute(stmt):
                    values = {k: _encode(v) for k, v in row._mapping.items()}
                    gz.write(_line({"t": table.name, "r": values}))
        os.chmod(tmp, 0o644)  # mkstemp makes it 0600; a bind-mounted seed must be readable
        os.replace(tmp, out)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
    return release_id, counts


def _digest(path: Path) -> str:
    """SHA-256 of the decompressed file; also proves the gzip stream is intact and within
    ``MAX_TOTAL_BYTES`` before anything is written."""
    h = hashlib.sha256()
    total = 0
    try:
        with gzip.open(path, "rb") as f:
            while chunk := f.read(1 << 20):
                total += len(chunk)
                if total > MAX_TOTAL_BYTES:
                    raise ImportFormatError(
                        f"{path}: more than {MAX_TOTAL_BYTES} bytes decompressed"
                    )
                h.update(chunk)
    except (OSError, EOFError) as e:  # BadGzipFile, truncated stream
        raise ImportFormatError(f"{path}: not a readable {FORMAT} file ({e})") from e
    return h.hexdigest()


def _lines(f: Any) -> Iterator[bytes]:
    """Lines of the decompressed stream, none longer than ``MAX_LINE_BYTES``."""
    while line := f.readline(MAX_LINE_BYTES + 1):
        if len(line) > MAX_LINE_BYTES:
            raise ImportFormatError(f"a line is longer than {MAX_LINE_BYTES} bytes")
        yield line


def import_release(
    session: Session, path: Path, *, publish_it: bool = False, force: bool = False
) -> tuple[int, bool]:
    """Import ``path`` as a candidate release and optionally publish it (the normal publish
    path: advisory lock, pointer switch). Returns ``(release_id, created)``.

    The release gets a fresh validation report: the file's stored one is not trusted (a file can
    say anything), so ``validate()`` runs on the imported rows against the live release (PIPE-06
    gates, DQ-01) and a failing release stays a candidate unless ``force``.

    The same file again creates nothing while an import of it is live or still a candidate (a
    candidate is then published if asked). If every import of it was replaced or rolled back, it
    is imported anew, so it goes through validation against today's live release."""
    digest = _digest(path)
    with gzip.open(path, "rb") as f:
        lines = _lines(f)
        try:
            header = json.loads(next(lines, b""))
        except ValueError as e:
            raise ImportFormatError(f"{path}: not a {FORMAT} file ({e})") from e
        if not isinstance(header, dict) or header.get("format") != FORMAT:
            raise ImportFormatError(f"{path}: not a {FORMAT} file")
        if header.get("version") != VERSION:
            raise ImportFormatError(
                f"{path}: format version {header.get('version')!r}, this code reads {VERSION}; "
                "re-export it with a matching version"
            )
        earlier = session.execute(
            select(m.DatasetRelease.id, m.DatasetRelease.status)
            .where(m.DatasetRelease.sources_json["imported"]["sha256"].astext == digest)
            .order_by(m.DatasetRelease.id.desc())
        ).all()
        live = current_release_id(session)
        reuse = next((rid for rid, _ in earlier if rid == live), None) or next(
            (rid for rid, status in earlier if status == "candidate"), None
        )
        try:
            rid = reuse if reuse is not None else _write(session, header, lines, digest)
        except (KeyError, TypeError, ValueError, ArithmeticError) as e:  # malformed line or value
            raise ImportFormatError(f"{path}: malformed content ({type(e).__name__}: {e})") from e
    if publish_it and rid != live:
        embed_candidate(session, rid)  # PIPE-09: adds what the file lacks; no-op without a model
        publish(session, rid, force=force)
    return rid, reuse is None


# ReleaseRows field each table's rows go to, so the importer can run ``validate()`` on them.
_ROW_LISTS = {
    "course": "courses",
    "course_term_stats": "term_stats",
    "prereq_edge": "prereq_edges",
    "prereq_hint": "prereq_hints",
    "course_person": "course_persons",
    "course_study_line": "course_study_lines",
}


def _write(session: Session, header: dict[str, Any], lines: Iterator[bytes], digest: str) -> int:
    meta, counts = header["release"], header["counts"]
    tables = {t.name: t for t in (PERSON, *TABLES)}
    if set(counts) != set(tables):
        raise ImportFormatError(f"tables {sorted(counts)} do not match {sorted(tables)}")
    seen = dict.fromkeys(tables, 0)
    pending: list[dict[str, Any]] = []
    current = ""
    rid = 0
    # shortcut: every row is held in memory for validate(), like a normal run holds its
    # ReleaseRows; stream it if a release ever outgrows that.
    rows = ReleaseRows(sources=meta["sources_json"])

    def flush() -> None:
        if pending and current == "person":  # global table: keep what is there
            session.execute(pg_insert(PERSON).values(pending).on_conflict_do_nothing())
        elif pending:
            session.execute(insert(tables[current]), [{**r, "release_id": rid} for r in pending])
        pending.clear()

    try:
        session.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": PUBLISH_LOCK})
        previous = load_previous(session)
        release = m.DatasetRelease(
            status="candidate",
            sources_json={**meta["sources_json"], "imported": {"sha256": digest}},
            **{c: _decode(_META["dataset_release"], c, meta[c]) for c in _RELEASE_COLUMNS},
        )
        session.add(release)
        session.flush()
        rid = release.id
        for raw in lines:
            line = json.loads(raw)
            name = line["t"]
            if name not in tables:
                raise ImportFormatError(f"unknown table {name!r}")
            if name != current:
                flush()
                current = name
            if unknown := set(line["r"]) - set(tables[name].c.keys()):
                raise ImportFormatError(f"{name}: unknown columns {sorted(unknown)}")
            row = {k: _decode(tables[name], k, v) for k, v in line["r"].items()}
            pending.append(row)
            seen[name] += 1
            if name == "person":
                rows.persons[row["id"]] = row
            elif name == "study_line":
                rows.study_lines[row["code"]] = row
            elif name in _ROW_LISTS:
                getattr(rows, _ROW_LISTS[name]).append(row)
            if len(pending) >= CHUNK:
                flush()
        flush()
        if seen != counts:
            raise ImportFormatError(f"row counts {seen} differ from the header {counts}")
        release.validation_report_json = validate(rows, previous).model_dump(mode="json")
        session.commit()
    except BaseException:
        session.rollback()
        raise
    return rid
