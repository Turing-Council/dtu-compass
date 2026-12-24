"""Catalogue metrics (CAT-03..06, CAT-11); formulas from extraction/extract_pipeline.md §3.

Missing is always `None` (CAT-11). "Grades hidden" (`HIDDEN_MAX_STUDENTS`) and "no data" are
separate `GradeState`s. Rounding follows v1: averages 2 dp, percentages and ratios 1 dp.
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from functools import lru_cache
from statistics import mean, median
from typing import Literal

# --- thresholds ---------------------------------------------------------------------------------
# Named once here; `formulas.py` publishes them. Used by the backend: MIN_VOTES_BEST_VALUE,
# PASS_FAIL_ONLY_RATIO, REAL_RUN_*. Documented only: HIDDEN_MAX_STUDENTS (DTU hides the grades;
# the pipeline reads DTU's marker, it does not count) and MIN_SHARE_N, SMALL_SAMPLE, FEW_RESPONSES
# (display thresholds the web applies; it reads them from get_dataset_info's formulas, #76).

HIDDEN_MAX_STUDENTS = 3  # DTU hides a term's grades when this many students or fewer sat the exam
MIN_SHARE_N = 5  # web: below this many students no average, pass rate or shares are shown
SMALL_SAMPLE = 30  # web: below this many students or responses a number is marked "small sample"
FEW_RESPONSES = 10  # web: below this many evaluation responses a warning shows and overworked hides
MIN_VOTES_BEST_VALUE = 10  # evaluation votes a course needs to be in the best-value pool
PASS_FAIL_ONLY_RATIO = 10  # pass/fail-only when numeric grades * this <= passed + failed
REAL_RUN_BASE = 0.05  # real-term threshold: mean(students) * (this + mean(share not passed)) * ...
REAL_RUN_FACTOR = 1.5  # ... * this

# --- level words (CRS-02) ----------------------------------------------------------------------
# The one place that says what is Low or High (workload: Light or Heavy). The limits are the lowest
# and the highest quarter of the DTU courses with at least SMALL_SAMPLE grades or answers (release
# of December 2026). They are fixed, not computed per release: a course's word must not change
# because another course was added. Check them once a year, after the summer evaluations.

LevelMetric = Literal["avg_grade", "pass_pct", "rating", "workload"]  # the names search uses


class Level(StrEnum):
    LOW = "low"  # workload: light
    NORMAL = "normal"
    HIGH = "high"  # workload: heavy
    SMALL_SAMPLE = "small_sample"  # too few grades or answers for a word


@dataclass(frozen=True, slots=True)
class MetricLimits:
    metric: LevelMetric
    low_max: float  # low at this shown value or lower
    high_min: float  # high at this shown value or higher
    usual: float  # the median course
    decimals: int  # the page shows this many, and the words and filters compare that number
    min_sample: int = SMALL_SAMPLE  # grades (avg_grade, pass_pct) or answers (rating, workload)


METRIC_LIMITS: Mapping[LevelMetric, MetricLimits] = {
    x.metric: x
    for x in (
        MetricLimits("avg_grade", low_max=6.9, high_min=9.3, usual=8.3, decimals=1),
        MetricLimits("pass_pct", low_max=85, high_min=98, usual=94, decimals=0),
        MetricLimits("rating", low_max=3.5, high_min=4.2, usual=3.9, decimals=1),
        MetricLimits("workload", low_max=3.1, high_min=3.7, usual=3.4, decimals=1),
    )
}


@lru_cache(maxsize=8192)  # filters ask for every course's number on every search
def shown(value: float, metric: LevelMetric) -> float:
    """The number as the page shows it: rounded half up on its decimal digits.

    Not ``round``: it gives 3.1 for 3.15 (the float is a little below), and the page shows 3.2.
    """
    step = Decimal(1).scaleb(-METRIC_LIMITS[metric].decimals)
    return float(Decimal(str(value)).quantize(step, ROUND_HALF_UP))


def level(metric: LevelMetric, value: float | None, sample: int | None) -> Level | None:
    """The word for one number; ``None`` without a number (CAT-11).

    ``sample`` is what the number is based on: every grade of the course for ``avg_grade`` and
    ``pass_pct`` (not students per term), evaluation answers (``votes``) for the other two.
    """
    if value is None:
        return None
    limits = METRIC_LIMITS[metric]
    if sample is None or sample < limits.min_sample:
        return Level.SMALL_SAMPLE
    number = shown(value, metric)
    if number <= limits.low_max:
        return Level.LOW
    return Level.HIGH if number >= limits.high_min else Level.NORMAL


# --- grades -----------------------------------------------------------------------------------

NUMERIC_GRADES = (12, 10, 7, 4, 2, 0, -3)


class GradeState(StrEnum):
    OK = "ok"
    HIDDEN = "hidden"  # DTU hides grades for <= 3 students (the page has only 2 tables)
    NO_DATA = "no_data"


@dataclass(frozen=True, slots=True)
class GradeCounts:
    """Raw counts of one exam term (or a sum of terms). Absent = sick + no-show + not approved."""

    g12: int = 0
    g10: int = 0
    g7: int = 0
    g4: int = 0
    g02: int = 0
    g00: int = 0
    g_minus3: int = 0
    passed: int = 0
    failed: int = 0
    absent: int = 0

    @property
    def numeric(self) -> tuple[int, ...]:
        """Counts of the 7-step grades, aligned with `NUMERIC_GRADES`."""
        return (self.g12, self.g10, self.g7, self.g4, self.g02, self.g00, self.g_minus3)

    @property
    def total(self) -> int:
        """Every category, including pass/fail/absent."""
        return sum(self.numeric) + self.passed + self.failed + self.absent

    def __add__(self, other: GradeCounts) -> GradeCounts:
        return GradeCounts(
            self.g12 + other.g12,
            self.g10 + other.g10,
            self.g7 + other.g7,
            self.g4 + other.g4,
            self.g02 + other.g02,
            self.g00 + other.g00,
            self.g_minus3 + other.g_minus3,
            self.passed + other.passed,
            self.failed + other.failed,
            self.absent + other.absent,
        )


_NUMERIC_FIELDS = {
    "12": "g12",
    "10": "g10",
    "7": "g7",
    "4": "g4",
    "02": "g02",
    "00": "g00",
    "-3": "g_minus3",
}
_TEXT_FIELDS = {
    "bestået": "passed",
    "passed": "passed",
    "ikke bestået": "failed",
    "failed": "failed",
    "ej mødt": "absent",
    "syg": "absent",
    "ikke godkendt": "absent",
    "absent": "absent",
}


def normalise_grade_label(raw: object) -> str | None:
    """Map a scraped grade label to a `GradeCounts` field name; `None` if unknown.

    Case-insensitive, so `Ikke Godkendt` matches (§5 #13: v1 capitalised keys before comparing).
    `0` and `2` (parsed as ints) become `00` and `02`. `Syg`, `Ej mødt` and `Ikke godkendt` are
    absent. `Godkendt` is deliberately unknown: v1 expected it to be 0 and warned otherwise.
    """
    label = str(raw).strip().casefold().replace("\u2212", "-")
    label = {"0": "00", "2": "02"}.get(label, label)
    return _NUMERIC_FIELDS.get(label) or _TEXT_FIELDS.get(label)


def grade_counts_from_labels(
    labelled: Mapping[object, int | None],
) -> tuple[GradeCounts, tuple[str, ...]]:
    """Build counts from `{label: count}`; returns the labels it did not recognise (count > 0).

    Labels that map to the same category are summed (`Syg` + `Ej mødt` + `Ikke godkendt`).
    """
    fields: dict[str, int] = {}
    unknown: list[str] = []
    for label, count in labelled.items():
        if not count:
            continue
        if (field := normalise_grade_label(label)) is None:
            unknown.append(str(label))
        else:
            fields[field] = fields.get(field, 0) + count
    return GradeCounts(**fields), tuple(unknown)


def sum_grade_counts(counts: Iterable[GradeCounts]) -> GradeCounts:
    return sum(counts, GradeCounts())


@dataclass(frozen=True, slots=True)
class GradeStats:
    state: GradeState
    total_students: int | None
    average: float | None  # None for pass/fail-only courses, hidden and no data
    pass_fail_only: bool
    pass_pct: float | None
    fail_pct: float | None
    absent_pct: float | None


def _pct(part: int, total: int) -> float:
    return round(100 * part / total, 1)


def grade_stats(counts: GradeCounts | None, *, hidden: bool = False) -> GradeStats:
    """Derived grade values.

    - average = Σ(weight·count) / numeric count, weights 12,10,7,4,2,0,-3
    - pass/fail only when numeric count * `PASS_FAIL_ONLY_RATIO` <= passed + failed (and there
      are passed/failed)
    - passed = 12+10+7+4+02+Bestået; failed = 00 + -3 + Ikke bestået; absent = absent
    - percentages are of every category (including absent)

    `hidden` (<= 3 students) wins over counts. No counts or a zero total is `NO_DATA`: every
    value is `None`, never 0% fail (§5 #19).
    """
    if hidden:
        return GradeStats(GradeState.HIDDEN, None, None, False, None, None, None)
    if counts is None or counts.total == 0:
        return GradeStats(GradeState.NO_DATA, None, None, False, None, None, None)
    total = counts.total
    numeric = sum(counts.numeric)
    pass_fail = counts.passed + counts.failed
    # v1 also called an absent-only course "Pass/Fail"; it has no average either way.
    pass_fail_only = pass_fail > 0 and numeric * PASS_FAIL_ONLY_RATIO <= pass_fail
    average = None
    if numeric and not pass_fail_only:
        average = round(
            sum(w * n for w, n in zip(NUMERIC_GRADES, counts.numeric, strict=True)) / numeric, 2
        )
    passed = counts.g12 + counts.g10 + counts.g7 + counts.g4 + counts.g02 + counts.passed
    failed = counts.g00 + counts.g_minus3 + counts.failed
    return GradeStats(
        GradeState.OK,
        total,
        average,
        pass_fail_only,
        _pct(passed, total),
        _pct(failed, total),
        _pct(counts.absent, total),
    )


@dataclass(frozen=True, slots=True)
class TermActivity:
    students_per_term: int | None  # None when no real term
    terms_run: int


def term_activity(per_term: Sequence[GradeCounts | None]) -> TermActivity:
    """Students per (graded) term and number of terms run (CAT-05).

    Over terms with students: a term is a real run, not a re-exam-only term, if
    `students > mean(students) · (REAL_RUN_BASE + mean(share not passed)) · REAL_RUN_FACTOR`.
    `students_per_term` is the rounded mean over real terms. Hidden/no-data terms are skipped.

    Documented replacement for one v1 quirk (CAT-05): the largest term always counts as a
    real run. In v1 a course with a high not-passed share (above ~62%) cleared no
    threshold and showed 0 students and 0 terms although it had run.
    """
    flags = _real_runs(per_term)
    real = [c.total for c, f in zip(per_term, flags, strict=True) if c and f]
    return TermActivity(round(mean(real)), len(real)) if real else TermActivity(None, 0)


def reexam_only(per_term: Sequence[GradeCounts | None]) -> list[bool]:
    """Per term: True when it has students but is not a real run (a re-exam-only term, CRS-04).

    Same heuristic as `term_activity`; hidden/no-data terms are False (unknown, not re-exam).
    """
    return [f is False for f in _real_runs(per_term)]


def _real_runs(per_term: Sequence[GradeCounts | None]) -> list[bool | None]:
    """Per term: None without students, else whether it is a real run (see `term_activity`)."""
    stats = [
        (c.total, grade_stats(c).pass_pct or 0.0) if c and c.total > 0 else None for c in per_term
    ]
    present = [s for s in stats if s]
    if not present:
        return [None] * len(stats)
    share_not_passed = mean(1 - p / 100 for _, p in present)
    threshold = mean(t for t, _ in present) * (REAL_RUN_BASE + share_not_passed) * REAL_RUN_FACTOR
    flags: list[bool | None] = [None if s is None else s[0] > threshold for s in stats]
    if not any(flags):  # the largest term always counts as a real run
        totals = [s[0] if s else -1 for s in stats]
        flags[totals.index(max(totals))] = True
    return flags


# --- evaluations ------------------------------------------------------------------------------

_TIER_BOUNDS = (1.25, 1.75, 2.25, 2.75, 3.25, 3.75, 4.25, 4.75)


@dataclass(frozen=True, slots=True)
class EvalCounts:
    """Answer counts 1..5 of one question (workload: 1 = much less time, 5 = much more)."""

    c1: int = 0
    c2: int = 0
    c3: int = 0
    c4: int = 0
    c5: int = 0

    @property
    def votes(self) -> int:
        return self.c1 + self.c2 + self.c3 + self.c4 + self.c5

    def __add__(self, other: EvalCounts) -> EvalCounts:
        return EvalCounts(
            self.c1 + other.c1,
            self.c2 + other.c2,
            self.c3 + other.c3,
            self.c4 + other.c4,
            self.c5 + other.c5,
        )


@dataclass(frozen=True, slots=True)
class EvalStats:
    votes: int
    average: float | None
    share_4_5_pct: float | None  # 0..100
    tier: int  # 0 = no data, 1..9


def sum_eval_counts(counts: Iterable[EvalCounts]) -> EvalCounts:
    """Pool counts, e.g. across terms (overall stats pool counts, they do not average averages)."""
    return sum(counts, EvalCounts())


def eval_tier(average: float | None) -> int:
    """0 for no data, else 1..9 in half-star bands: <1.25 -> 1, <1.75 -> 2, ... , >=4.75 -> 9."""
    if average is None:
        return 0
    return 1 + sum(average >= bound for bound in _TIER_BOUNDS)


def eval_stats(counts: EvalCounts | None) -> EvalStats:
    """average = Σ k·c_k / votes (2 dp); share of 4-5 in % = 100(c4+c5)/votes (1 dp); tier."""
    if counts is None or counts.votes == 0:
        return EvalStats(0, None, None, 0)
    votes = counts.votes
    average = round(
        (counts.c1 + 2 * counts.c2 + 3 * counts.c3 + 4 * counts.c4 + 5 * counts.c5) / votes, 2
    )
    return EvalStats(
        votes, average, round(100 * (counts.c4 + counts.c5) / votes, 1), eval_tier(average)
    )


@dataclass(frozen=True, slots=True)
class CourseEvalSummary:
    learning: EvalStats
    motivation: EvalStats
    feedback: EvalStats
    workload: EvalStats
    rating: EvalStats  # pooled learning + motivation + feedback; workload is NOT part of it
    overworked_pct: float | None


def overworked_pct(workload: EvalCounts | None) -> float | None:
    """100·(w4 + w5) / **workload** votes, 1 dp; `None` without workload votes (§5 #9).

    v1 divided by learning votes.
    """
    if workload is None or workload.votes == 0:
        return None
    return round(100 * (workload.c4 + workload.c5) / workload.votes, 1)


def summarise_evals(
    *,
    learning: EvalCounts | None,
    motivation: EvalCounts | None,
    feedback: EvalCounts | None,
    workload: EvalCounts | None,
) -> CourseEvalSummary:
    """All derived evaluation values of one course (or one term) from raw counts."""
    pooled = sum_eval_counts(c for c in (learning, motivation, feedback) if c is not None)
    return CourseEvalSummary(
        learning=eval_stats(learning),
        motivation=eval_stats(motivation),
        feedback=eval_stats(feedback),
        workload=eval_stats(workload),
        rating=eval_stats(pooled),
        overworked_pct=overworked_pct(workload),
    )


# --- result-set summary -----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class SummaryStats:
    count: int
    mean: float | None
    median: float | None
    minimum: float | None
    maximum: float | None


def summarise(values: Iterable[float | None]) -> SummaryStats:
    """Summary of a metric over a result set.

    `None` (no data) is excluded; `0.0` (e.g. a 0% fail course) is a real value and is included
    (§5 #10: v1 skipped falsy values).
    """
    present = [v for v in values if v is not None]
    if not present:
        return SummaryStats(0, None, None, None, None)
    return SummaryStats(len(present), mean(present), median(present), min(present), max(present))
