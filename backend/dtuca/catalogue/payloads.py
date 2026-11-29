"""JSON payload contract of the catalogue tables (02-architecture §3.1).

The pipeline normaliser WRITES these, the snapshot loader VALIDATES them on read. Three
payloads, all versioned with ``schema_version`` (bump ``SCHEMA_VERSION`` on any change; the
loader refuses a payload with another version, so a release is never half-understood):

- ``CourseStats``      -> ``course.stats_json``: derived per-course numbers (grades, evaluations,
                          students per term) built from ``dtuca.domain.metrics``.
- ``CourseText``       -> ``course.text_json``: sanitised HTML sections (SEC-06: untrusted text).
- ``TermEvalCounts``   -> ``course_term_stats.eval_counts``: raw 1..5 answer counts per question.

Missing is ``None`` (CAT-11). "Grades hidden" is ``GradeState.HIDDEN``, not no data. Every
payload is built with ``model_dump(mode="json")`` and read with ``model_validate``.

Related column contracts the normaliser must follow, documented here because the schema cannot:

- ``course_term_stats.grade_counts`` is ``int[10]`` in the order of ``GRADE_COUNT_FIELDS``
  (``grade_counts_to_array`` / ``grade_counts_from_array``).
- ``prereq_edge``: ``to_code`` is the course (in ``academic_year``) that has the requirement,
  ``from_code`` is the course it requires; edges with the same ``group_id`` for one ``to_code``
  are alternatives (OR). A course's "unlocks" are the ``to_code``s of edges whose ``from_code``
  it is.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator

from dtuca.domain.metrics import (
    CourseEvalSummary,
    EvalCounts,
    GradeCounts,
    GradeState,
    GradeStats,
    grade_stats,
    sum_eval_counts,
    sum_grade_counts,
    summarise_evals,
    term_activity,
)

SCHEMA_VERSION = 1

# Order of course_term_stats.grade_counts (int[10]); the fields of domain GradeCounts.
GRADE_COUNT_FIELDS = (
    "g12",
    "g10",
    "g7",
    "g4",
    "g02",
    "g00",
    "g_minus3",
    "passed",
    "failed",
    "absent",
)

_SENTINELS = frozenset({"none", "no data", "no_data", "-", "\u2013"})  # CAT-11: never stored


class _Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    schema_version: int = SCHEMA_VERSION

    @field_validator("schema_version")
    @classmethod
    def _known_version(cls, v: int) -> int:
        if v != SCHEMA_VERSION:
            raise ValueError(f"payload schema_version {v} != supported {SCHEMA_VERSION}")
        return v


def grade_counts_to_array(counts: GradeCounts) -> list[int]:
    return [getattr(counts, f) for f in GRADE_COUNT_FIELDS]


def grade_counts_from_array(values: Sequence[int] | None) -> GradeCounts | None:
    """``None`` stays ``None`` (no data); anything but 10 values is a contract violation."""
    if values is None:
        return None
    if len(values) != len(GRADE_COUNT_FIELDS):
        raise ValueError(f"grade_counts needs {len(GRADE_COUNT_FIELDS)} values, got {len(values)}")
    return GradeCounts(**dict(zip(GRADE_COUNT_FIELDS, values, strict=True)))


# --- course_term_stats.eval_counts ---------------------------------------------------------

Counts5 = tuple[
    Annotated[int, Field(ge=0)],
    Annotated[int, Field(ge=0)],
    Annotated[int, Field(ge=0)],
    Annotated[int, Field(ge=0)],
    Annotated[int, Field(ge=0)],
]


class TermEvalCounts(_Payload):
    """Answer counts for answers 1..5 of each evaluation question in one term (``None`` = none)."""

    learning: Counts5 | None = None
    motivation: Counts5 | None = None
    feedback: Counts5 | None = None
    workload: Counts5 | None = None  # 1 = much less time than expected, 5 = much more

    @classmethod
    def from_domain(
        cls,
        *,
        learning: EvalCounts | None = None,
        motivation: EvalCounts | None = None,
        feedback: EvalCounts | None = None,
        workload: EvalCounts | None = None,
    ) -> Self:
        def arr(c: EvalCounts | None) -> Counts5 | None:
            return None if c is None else (c.c1, c.c2, c.c3, c.c4, c.c5)

        return cls(
            learning=arr(learning),
            motivation=arr(motivation),
            feedback=arr(feedback),
            workload=arr(workload),
        )

    def to_domain(self) -> dict[str, EvalCounts | None]:
        return {
            name: None if (v := getattr(self, name)) is None else EvalCounts(*v)
            for name in ("learning", "motivation", "feedback", "workload")
        }

    def summary(self) -> CourseEvalSummary:
        return summarise_evals(**self.to_domain())


# --- course.stats_json ---------------------------------------------------------------------


class CourseStats(_Payload):
    """Derived per-course numbers, pooled over every term with data (CAT-03..06)."""

    grade: GradeStats  # state ok|hidden|no_data; average/pass/fail/absent are None unless ok
    eval: CourseEvalSummary  # learning/motivation/feedback/workload/rating + overworked_pct
    students_per_term: int | None = None
    terms_run: int = Field(default=0, ge=0)
    # Slot code -> the weekday/time text DTU gives, e.g. {"F2A": "Tues 13-17"}; drives the
    # `exclude_days` filter. `None` when the schedule text names the slot without a time.
    slot_times: dict[str, str | None] = Field(default_factory=dict)

    @property
    def votes(self) -> int | None:
        """Evaluation responses: the largest answer count of any question; None without votes."""
        e = self.eval
        top = max(e.learning.votes, e.motivation.votes, e.feedback.votes, e.workload.votes)
        return top or None


@dataclass(frozen=True, slots=True)
class TermInput:
    """One exam term as the normaliser has it: raw counts in, derived numbers out."""

    grades: GradeCounts | None = None
    grades_hidden: bool = False
    evals: TermEvalCounts | None = None


def build_course_stats(
    terms: Sequence[TermInput], slot_times: Mapping[str, str | None] | None = None
) -> CourseStats:
    """Pool the terms into ``CourseStats``.

    Hidden terms (<= 3 students) contribute no counts; a course whose only data is hidden is
    ``GradeState.HIDDEN``. Evaluation counts are pooled per question across terms (overall
    stats pool counts, they do not average averages).
    """
    visible = [t.grades for t in terms if not t.grades_hidden]
    pooled = sum_grade_counts(c for c in visible if c is not None)
    hidden_only = pooled.total == 0 and any(t.grades_hidden for t in terms)
    grade = grade_stats(None if hidden_only else pooled, hidden=hidden_only)
    activity = term_activity(visible)

    per_question: dict[str, EvalCounts | None] = {}
    domain_evals = [t.evals.to_domain() for t in terms if t.evals is not None]
    for name in ("learning", "motivation", "feedback", "workload"):
        present = [d[name] for d in domain_evals if d[name] is not None]
        per_question[name] = (
            sum_eval_counts(c for c in present if c is not None) if present else None
        )
    return CourseStats(
        grade=grade,
        eval=summarise_evals(**per_question),
        students_per_term=activity.students_per_term,
        terms_run=activity.terms_run,
        slot_times=dict(slot_times or {}),
    )


# --- course.text_json ----------------------------------------------------------------------


class CourseText(_Payload):
    """Sanitised HTML sections of one offering (scraped, so untrusted: SEC-06)."""

    description: str | None = None
    objectives: str | None = None
    content: str | None = None
    remarks: str | None = None
    highlighted: str | None = None
    scope_and_form: str | None = None
    exam: str | None = None

    @field_validator(
        "description",
        "objectives",
        "content",
        "remarks",
        "highlighted",
        "scope_and_form",
        "exam",
    )
    @classmethod
    def _missing_is_none(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        if v.strip().casefold() in _SENTINELS:
            raise ValueError("use null for missing text, not a sentinel string (CAT-11)")
        return v


__all__ = [
    "GRADE_COUNT_FIELDS",
    "SCHEMA_VERSION",
    "CourseStats",
    "CourseText",
    "GradeState",
    "TermEvalCounts",
    "TermInput",
    "build_course_stats",
    "grade_counts_from_array",
    "grade_counts_to_array",
]
