"""Vocabulary as data (CAT-08): ``vocabulary_map(kind, raw_value, canonical_value)``.

``<kind>.csv`` in this directory (columns ``raw_value, canonical_value``) is the seed. Every
pipeline run inserts seed rows that are missing from the table and never overwrites a row that
is already there, so edits made in the database stick. An empty ``canonical_value`` means "this
name is not a study line, ignore it". ``study_line.csv`` was derived from v1's replacement chain
(format_study_lines.py) applied to every name v1 had scraped; a name outside it stops the
publish until a row is added.
"""

import csv
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from dtuca.db import models as m

STUDY_LINE = "study_line"
_DIR = Path(__file__).parent


def seed_rows() -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for path in sorted(_DIR.glob("*.csv")):
        with path.open(encoding="utf-8", newline="") as f:
            rows += [{"kind": path.stem, **r} for r in csv.DictReader(f)]
    return rows


def seed(session: Session) -> int:
    """Insert the seed rows that are missing; returns how many were added."""
    rows = seed_rows()
    added = 0
    for start in range(0, len(rows), 1000):
        stmt = (
            insert(m.VocabularyMap)
            .values(rows[start : start + 1000])
            .on_conflict_do_nothing()
            .returning(m.VocabularyMap.raw_value)
        )
        added += len(session.execute(stmt).all())
    return added


def load(session: Session, kind: str = STUDY_LINE) -> dict[str, str]:
    stmt = select(m.VocabularyMap.raw_value, m.VocabularyMap.canonical_value)
    return {
        raw: canonical
        for raw, canonical in session.execute(stmt.where(m.VocabularyMap.kind == kind))
    }
