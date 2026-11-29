"""What the normaliser produces: plain row dicts keyed like the ``dtuca.db.models`` columns
(without ``release_id``, which the writer adds) plus the issues found on the way."""

from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

Row = dict[str, Any]


class Issue(BaseModel):
    """Something the normaliser could not map cleanly. ``error`` blocks publishing (CAT-08)."""

    model_config = ConfigDict(frozen=True)

    kind: str  # unknown_study_line, ambiguous_span, unknown_language, ...
    severity: Literal["error", "warning"]
    code: str | None = None
    academic_year: str | None = None
    detail: str


@dataclass
class ReleaseRows:
    courses: list[Row] = field(default_factory=list)
    term_stats: list[Row] = field(default_factory=list)
    prereq_edges: list[Row] = field(default_factory=list)
    prereq_hints: list[Row] = field(default_factory=list)
    persons: dict[str, Row] = field(default_factory=dict)  # id -> row (global table)
    course_persons: list[Row] = field(default_factory=list)
    study_lines: dict[str, Row] = field(default_factory=dict)  # code -> row
    course_study_lines: list[Row] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)
    info_as_of: date | None = None
    grades_as_of: date | None = None
    evals_as_of: date | None = None
    sources: dict[str, Any] = field(default_factory=dict)  # recorded as sources_json
