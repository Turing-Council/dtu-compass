"""Non-semantic course search over a ``Snapshot`` (02-architecture §4.3; SRCH-01/02/05/06/08/09).

Pure functions of ``(snapshot, request)``: no I/O, so it is cheap to call from REST, MCP and the
assistant. Filtering is set algebra (OR within a facet, AND across facets), ranges compare flat
values, free text is a case-insensitive code prefix, else rapidfuzz on the en + da titles. User
input is never compiled into a regular expression (SEC-02, §5 #5).

A bound on the average grade, pass rate, rating or workload compares the number as the pages show
it (``metrics.shown``): 3.12 is shown as 3.1 and is found by "at most 3.1" (SRCH-02).

``schedule`` orders by the earliest slot in the week (Monday 8-12 first, Tuesday evening after
Tuesday afternoon, ...); a course without a known slot has no schedule and sorts last.

Sorting puts courses with no data last in either direction (§5 #19). Equal matches and equal
values put the course with the most students per term first, then go by code (SRCH-06); a sort by
code is by code alone, as is a listing without words.

Semantic stage (§4.3, SRCH-01): ``mode="semantic"`` always embeds the query; ``mode="submit"`` (an
explicit Enter, not autocomplete) does so for a query of 3+ words whose best fuzzy score is below
``FUZZY_LOW``; ``mode="auto"`` never does. Cosine against the course vectors ranks the courses that
pass the filters (the best ``SEMANTIC_TOP_K``), then reciprocal-rank fusion merges that ranking with
the fuzzy one. An exact course-code hit skips the stage. Without vectors or an embedder the search
stays fuzzy (``SearchPage.semantic`` is False).

``best_value`` (SRCH-06 preset) = z(rating) - z(workload). The z-scores use the population mean
and standard deviation over every course in the snapshot that has at least
`MIN_VOTES_BEST_VALUE` evaluation votes and both a rating and a workload average; courses
outside that pool have no ``best_value`` and sort last.
Workload runs 1 (much less time than expected) to 5 (much more), so a high
rating and a light workload score high.
"""

import base64
import binascii
import hashlib
import json
from bisect import bisect_left
from collections.abc import Callable, Iterable
from dataclasses import asdict
from typing import Annotated, Literal

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator
from rapidfuzz import fuzz, process
from rapidfuzz.utils import default_process

from dtuca.catalogue.fit import PlanFit
from dtuca.catalogue.snapshot import FACETS, Row, Snapshot
from dtuca.domain.intent import LIGHT_WORKLOAD_MAX, WELL_RATED_MIN
from dtuca.domain.metrics import (
    GradeState,
    LevelMetric,
    SummaryStats,
    shown,
    sum_grade_counts,
    summarise,
)
from dtuca.domain.slots import Weekday
from dtuca.domain.terms import parse_term

MAX_LIMIT = 50
FUZZY_CUTOFF = 60.0
FUZZY_LOW = 99.0  # WRatio on titles only reaches this when the query is (about) a title
SEMANTIC_MIN_WORDS = 3
SEMANTIC_TOP_K = 100
RRF_K = 60
SUMMARY_METRICS = ("rating", "workload", "avg_grade", "fail_pct")

SortKey = Literal[
    "relevance",
    "code",
    "title",
    "rating",
    "workload",
    "avg_grade",
    "ects",
    "students_per_term",
    "schedule",
    "fail_pct",
    "votes",
    "learning",
    "motivation",
    "feedback",
    "best_value",
    "random",
]
# Sorts whose natural direction is "best first"; everything else defaults to ascending.
_DEFAULT_DESC = frozenset({"relevance", "best_value"})


_DAY_ALIASES = {
    "monday": "mon",
    "tuesday": "tue",
    "tues": "tue",
    "wednesday": "wed",
    "thursday": "thu",
    "thur": "thu",
    "thurs": "thu",
    "friday": "fri",
    "saturday": "sat",
    "sunday": "sun",
}


def _day_alias(v: object) -> object:
    """Accept "Tuesday" / "Tues" / "tue"; anything that is not a weekday stays and fails."""
    if not isinstance(v, str):
        return v
    v = v.strip().lower()
    return _DAY_ALIASES.get(v, v)


# On the type, not on the model, so the flattened GET query model carries it too.
DayName = Annotated[Weekday, BeforeValidator(_day_alias)]


QueryEmbed = Callable[[str], NDArray[np.float32]]  # text -> unit vector (a cached ONNX call)
SearchMode = Literal["auto", "submit", "semantic"]


class InvalidCursorError(ValueError):
    """The cursor is not one this service produced."""


class CourseFilter(BaseModel):
    """The shared flat filter (SRCH-02/03). Unset or empty = no restriction.

    OR within a field, AND across fields. ``exclude_*`` drop every course with any matching
    slot / day. Courses with no data for a range field fail that range (never "0").
    """

    model_config = ConfigDict(extra="forbid")

    languages: list[str] = Field(
        default_factory=list, max_length=10, description="Teaching languages, e.g. English."
    )
    levels: list[str] = Field(
        default_factory=list, max_length=10, description="Course levels, e.g. BSc, MSc."
    )
    periods: list[str] = Field(
        default_factory=list, max_length=10, description="Offered periods, e.g. autumn, spring."
    )
    slots: list[str] = Field(
        default_factory=list,
        max_length=40,
        description="Schedule slots, e.g. E1A, F3B. Course has any of them.",
    )
    exclude_slots: list[str] = Field(
        default_factory=list,
        max_length=40,
        description="Drop every course with any of these slots (avoid clashes).",
    )
    exclude_days: list[DayName] = Field(
        default_factory=list,
        max_length=7,
        description="Drop every course with a slot on any of these weekdays.",
    )
    exam_forms: list[str] = Field(
        default_factory=list, max_length=20, description="Exam forms, from get_dataset_info."
    )
    grading_scales: list[str] = Field(
        default_factory=list, max_length=10, description="Grading scales, from get_dataset_info."
    )
    campuses: list[str] = Field(
        default_factory=list, max_length=10, description="Campuses, from get_dataset_info."
    )
    departments: list[str] = Field(
        default_factory=list,
        max_length=60,
        description="Department codes, from get_dataset_info.",
    )
    study_lines: list[str] = Field(
        default_factory=list,
        max_length=60,
        description="Study line codes, from get_dataset_info.",
    )
    aids: list[str] = Field(
        default_factory=list, max_length=20, description="Exam aids, from get_dataset_info."
    )
    examiners: list[str] = Field(
        default_factory=list, max_length=20, description="Examiners, from get_dataset_info."
    )
    durations: list[int] = Field(
        default_factory=list, max_length=20, description="Course length in weeks, e.g. 3, 13."
    )  # weeks
    ects_min: float | None = Field(default=None, ge=0, description="Minimum ECTS points.")
    ects_max: float | None = Field(default=None, ge=0, description="Maximum ECTS points.")
    avg_grade_min: float | None = Field(
        default=None,
        ge=-3,
        le=12,
        description="Minimum average grade (7-step scale, -3..12), on the number as shown "
        "(1 decimal).",
    )
    avg_grade_max: float | None = Field(
        default=None,
        ge=-3,
        le=12,
        description="Maximum average grade (7-step scale, -3..12), on the number as shown "
        "(1 decimal).",
    )
    pass_pct_min: float | None = Field(
        default=None,
        ge=0,
        le=100,
        description="Minimum pass rate in percent, on the number as shown (whole percent).",
    )
    rating_min: float | None = Field(
        default=None,
        ge=1,
        le=5,
        description="Minimum student rating, 1..5, on the number as shown (1 decimal).",
    )
    workload_max: float | None = Field(
        default=None,
        ge=1,
        le=5,
        description="Maximum workload, 1 (much less than expected) .. 5 (much more), on the number "
        "as shown (1 decimal).",
    )
    min_votes: int | None = Field(
        default=None, ge=0, description="Minimum number of evaluation responses."
    )
    within_codes: list[str] = Field(
        default_factory=list,
        max_length=100,
        description="Restrict to these course codes, e.g. a list read from the study regulations.",
    )
    teacher_id: str | None = Field(
        default=None, max_length=200, description="person_id from get_courses(detail=full)."
    )
    include_discontinued: bool = Field(
        default=False, description="Also return courses that are no longer offered."
    )
    fits_terms: list[str] = Field(
        default_factory=list,
        max_length=12,
        description="Terms like 2027-autumn, 2028-jan, 2028-spring. Needs a plan (plan_json, "
        "plan_link or plan_id): keeps courses that could start in any of them, offered then with "
        "no schedule clash with the plan's courses. Courses already in the plan fit no term. "
        "Each result lists which of these terms it fits.",
    )
    prereqs_met: bool = Field(
        default=False,
        description="Needs a plan: keep courses whose mandatory prerequisites the plan covers "
        "(passed, or planned before the term; with fits_terms, per term). Without fits_terms: "
        "any course of the plan counts.",
    )

    @field_validator("slots", "exclude_slots", "within_codes")
    @classmethod
    def _upper(cls, v: list[str]) -> list[str]:
        return [x.strip().upper() for x in v]

    @field_validator("fits_terms")
    @classmethod
    def _terms(cls, v: list[str]) -> list[str]:
        terms = [parse_term(x) for x in v]
        if None in terms:
            raise ValueError("fits_terms are like 2027-autumn, 2028-jan, 2028-spring")
        return [str(t) for t in terms]


class SearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    filter: CourseFilter = Field(default_factory=CourseFilter)
    q: str | None = Field(default=None, max_length=200)
    mode: SearchMode = "auto"  # see the module docstring
    sort: SortKey = "relevance"  # without q, relevance falls back to code
    order: Literal["asc", "desc"] | None = None  # default: desc for relevance/best_value, else asc
    limit: int = Field(default=20, ge=1, le=MAX_LIMIT)
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1)  # sort=random only
    cursor: str | None = Field(default=None, max_length=200)
    facets: bool = False
    summary: bool = False
    grade_counts: bool = False


class Reason(BaseModel):
    """Why a course is in a result: one machine-readable fact, set only from data it has.

    ``kind``: ``fits_terms`` (``terms``), ``prereqs_met``, ``study_line`` (``study_lines``),
    ``well_rated`` (``value`` = rating 1..5), ``light_workload`` (``value`` = workload 1..5), the
    last two with ``votes`` (the n behind them), ``similar_to`` (``similar_to`` = a basket code, or
    null for the interests text).
    """

    kind: Literal[
        "fits_terms", "prereqs_met", "study_line", "well_rated", "light_workload", "similar_to"
    ]
    terms: list[str] | None = None
    study_lines: list[str] | None = None
    value: float | None = None
    votes: int | None = None
    similar_to: str | None = None


class GradeCountsOut(BaseModel):
    """Students per grade; JSON keys are the grade labels."""

    model_config = ConfigDict(extra="forbid", serialize_by_alias=True, validate_by_name=True)

    g12: int = Field(alias="12")
    g10: int = Field(alias="10")
    g7: int = Field(alias="7")
    g4: int = Field(alias="4")
    g02: int = Field(alias="02")
    g00: int = Field(alias="00")
    g_minus3: int = Field(alias="-3")
    passed: int
    failed: int
    absent: int


class CourseHit(BaseModel):
    """One result row: the latest offering's identity plus the numbers lists sort on."""

    code: str
    academic_year: str
    title_en: str | None
    title_da: str | None
    ects: float | None
    level: list[str]
    language: list[str]
    campus: str | None
    department_code: str | None
    offered_periods: list[str]
    slots: list[str]
    schedule_groups: list[list[str]]  # alternative schedules; see CourseOut
    exam_form: list[str]
    grading_scale: str | None
    discontinued: bool
    grade_state: GradeState  # "hidden" (<= 3 students) is not "no_data"
    grade_students: int | None = Field(
        description="Every grade and pass/fail result of the course over all terms (get_courses "
        "stats.grade.students): the sample behind avg_grade and pass_pct, not students per term. "
        "Null when hidden or no data."
    )
    avg_grade: float | None
    pass_pct: float | None
    fail_pct: float | None
    rating: float | None
    workload: float | None
    learning: float | None
    motivation: float | None
    feedback: float | None
    votes: int | None
    students_per_term: int | None
    best_value: float | None
    fits_terms: list[str] | None = Field(
        default=None,
        description="The terms of filter.fits_terms this course fits (a plan is needed); null "
        "when the filter did not ask.",
    )
    reasons: list[Reason] = Field(
        default_factory=list,
        description="Why it was picked, from the filter and sort that were asked for; empty for "
        "a plain listing.",
    )
    grade_counts: GradeCountsOut | None = Field(
        default=None,
        exclude_if=lambda v: v is None,
        description="Students per grade over all terms, without the hidden ones. Only with "
        "include=['grade_counts'], and only when there are grades.",
    )


class SearchPage(BaseModel):
    release_id: int
    total: int
    items: list[CourseHit]
    next_cursor: str | None
    facets: dict[str, dict[str, int]] | None = None  # facet -> value -> count given the others
    summary: dict[str, SummaryStats] | None = None  # over the whole result set, not the page
    semantic: bool = False  # the embedding stage ran and contributed to the ranking


def why(
    snap: Snapshot, code: str, f: CourseFilter, sort: SortKey, fit: PlanFit | None
) -> list[Reason]:
    """The asked-for criteria this course meets (it passed the filter, so every set one holds).
    ``well_rated`` / ``light_workload`` need the value to meet the filter's bound, or the default
    bound of the intent rules when only ``sort=best_value`` asked: a course is never called light
    or well rated when its own numbers say otherwise. ``votes`` is the n of that average."""
    o, r = snap.latest[code], snap.rows[code]
    ev = o.stats.eval
    out = []
    if fit and (terms := fit.fits(code)):
        out.append(Reason(kind="fits_terms", terms=terms))
    if f.prereqs_met:
        out.append(Reason(kind="prereqs_met"))
    if lines := sorted(set(f.study_lines) & set(o.study_lines)):
        out.append(Reason(kind="study_line", study_lines=lines))
    if r.rating is not None and shown(r.rating, "rating") >= (f.rating_min or WELL_RATED_MIN):
        if f.rating_min is not None or sort == "best_value":
            out.append(Reason(kind="well_rated", value=r.rating, votes=ev.rating.votes))
    light = f.workload_max or LIGHT_WORKLOAD_MAX
    if r.workload is not None and shown(r.workload, "workload") <= light:
        if f.workload_max is not None or sort == "best_value":
            out.append(Reason(kind="light_workload", value=r.workload, votes=ev.workload.votes))
    return out


def _all_grades(snap: Snapshot, code: str) -> GradeCountsOut | None:
    """The terms behind ``avg_grade`` and ``pass_pct``, added up; None without any grade."""
    terms = (v for v in snap.term_stats.get(code, ()) if v.grade.state is GradeState.OK)
    counts = sum_grade_counts(v.counts for v in terms if v.counts)
    return GradeCountsOut(**asdict(counts)) if counts.total else None


def hit(
    snap: Snapshot,
    code: str,
    fit: PlanFit | None = None,
    f: CourseFilter | None = None,
    sort: SortKey = "relevance",
    grade_counts: bool = False,
) -> CourseHit:
    o, r = snap.latest[code], snap.rows[code]
    return CourseHit(
        code=code,
        academic_year=o.academic_year,
        title_en=o.title_en,
        title_da=o.title_da,
        ects=o.ects,
        level=list(o.level),
        language=list(o.language),
        campus=o.campus,
        department_code=o.department_code,
        offered_periods=list(o.offered_periods),
        slots=list(o.slots),
        schedule_groups=[list(g) for g in o.schedule_groups],
        exam_form=list(o.exam_form),
        grading_scale=o.grading_scale,
        discontinued=o.discontinued,
        grade_state=o.stats.grade.state,
        grade_students=o.stats.grade.total_students,
        avg_grade=r.avg_grade,
        pass_pct=r.pass_pct,
        fail_pct=r.fail_pct,
        rating=r.rating,
        workload=r.workload,
        learning=r.learning,
        motivation=r.motivation,
        feedback=r.feedback,
        votes=r.votes,
        students_per_term=r.students_per_term,
        best_value=r.best_value,
        fits_terms=fit.fits(code) if fit else None,
        reasons=why(snap, code, f, sort, fit) if f is not None else [],
        grade_counts=_all_grades(snap, code) if grade_counts else None,
    )


# --- free text ------------------------------------------------------------------------------


def _text_scores(snap: Snapshot, q: str) -> dict[str, float]:
    """Code -> relevance. A code prefix wins outright; otherwise fuzzy match on titles."""
    q = q.strip()
    if q.isalnum():
        prefix = q.upper()
        i = bisect_left(snap.codes, prefix)
        hits = []
        while i < len(snap.codes) and snap.codes[i].startswith(prefix):
            hits.append(snap.codes[i])
            i += 1
        if hits:
            return {c: 1000.0 if c == prefix else 100.0 for c in hits}
    needle = default_process(q)
    if not needle:
        return {}
    scores: dict[str, float] = {}
    for _, score, idx in process.extract(
        needle,
        snap.title_choices,
        scorer=fuzz.WRatio,
        processor=None,
        score_cutoff=FUZZY_CUTOFF,
        limit=None,
    ):
        code = snap.title_codes[idx]
        scores[code] = max(score, scores.get(code, 0.0))
    return scores


# --- semantic stage -------------------------------------------------------------------------


def _wants_semantic(req: SearchRequest, text: dict[str, float] | None) -> bool:
    best = max((text or {}).values(), default=0.0)
    if not req.q or best >= 1000.0:  # an exact code
        return False
    if req.mode == "semantic":
        return True
    return req.mode == "submit" and len(req.q.split()) >= SEMANTIC_MIN_WORDS and best < FUZZY_LOW


def _fuse(*rankings: list[str]) -> dict[str, float]:
    """Reciprocal-rank fusion: the score of a code is the sum of 1 / (RRF_K + rank)."""
    out: dict[str, float] = {}
    for ranking in rankings:
        for rank, code in enumerate(ranking, start=1):
            out[code] = out.get(code, 0.0) + 1.0 / (RRF_K + rank)
    return out


def most_taken_first(snap: Snapshot, codes: Iterable[str]) -> list[str]:
    """The order among equals (SRCH-06): most students per term, none counts as least, then code."""

    def key(code: str) -> tuple[bool, int, str]:
        students = snap.rows[code].students_per_term
        return students is None, -(students or 0), code

    return sorted(codes, key=key)


def _semantic_ranking(
    snap: Snapshot, q: str, embed: QueryEmbed, among: frozenset[str], min_cosine: float
) -> list[str]:
    """The ``SEMANTIC_TOP_K`` codes of ``among`` closest to the query (cosine >= ``min_cosine``),
    best first."""
    emb = snap.embeddings
    codes = sorted(c for c in among if emb and c in emb.index)
    if emb is None or not codes:
        return []
    sims = emb.matrix[[emb.index[c] for c in codes]] @ embed(q)
    k = min(SEMANTIC_TOP_K, len(codes))
    best = [i for i in np.argpartition(-sims, k - 1)[:k] if sims[i] >= min_cosine]
    scores = {codes[i]: float(sims[i]) for i in best}
    return sorted(most_taken_first(snap, scores), key=lambda c: -scores[c])


# --- filtering ------------------------------------------------------------------------------


def _union(sets: Iterable[frozenset[str]]) -> frozenset[str]:
    return frozenset().union(*sets)


def _in_ranges(r: Row, f: CourseFilter) -> bool:
    def ok(
        v: float | None,
        lo: float | None = None,
        hi: float | None = None,
        metric: LevelMetric | None = None,
    ) -> bool:
        if lo is None and hi is None:
            return True
        if v is None:
            return False
        if metric:
            v = shown(v, metric)
        return (lo is None or v >= lo) and (hi is None or v <= hi)

    return (
        ok(r.ects, f.ects_min, f.ects_max)
        and ok(r.avg_grade, f.avg_grade_min, f.avg_grade_max, "avg_grade")
        and ok(r.pass_pct, f.pass_pct_min, metric="pass_pct")
        and ok(r.rating, f.rating_min, metric="rating")
        and ok(r.workload, hi=f.workload_max, metric="workload")
        and ok(r.votes, f.min_votes)
    )


def _filter(
    snap: Snapshot, f: CourseFilter, fit: PlanFit | None = None
) -> tuple[frozenset[str], dict[str, frozenset[str]]]:
    """Returns (codes passing every constraint but the facet fields, the facet constraints).
    ``fit`` is the plan behind ``fits_terms`` / ``prereqs_met``, which need one."""
    if (f.fits_terms or f.prereqs_met) and fit is None:
        raise ValueError("fits_terms and prereqs_met need a plan")
    base = snap.all_codes if f.include_discontinued else snap.current
    if f.within_codes:
        base = base.intersection(f.within_codes)
    if f.teacher_id is not None:
        base = base & snap.teachers.get(f.teacher_id, frozenset())
    if f.exclude_slots:
        base = base - _union(snap.facets["slots"].get(s, frozenset()) for s in f.exclude_slots)
    if f.exclude_days:
        base = base - _union(snap.days.get(d, frozenset()) for d in f.exclude_days)
    base = frozenset(c for c in base if _in_ranges(snap.rows[c], f))
    if fit:
        base = frozenset(c for c in base if fit.accepts(c))
    facet_sets = {
        name: _union(snap.facets[name].get(str(v), frozenset()) for v in values)
        for name in FACETS
        if (values := getattr(f, name))
    }
    return base, facet_sets


def matching(snap: Snapshot, f: CourseFilter, fit: PlanFit | None = None) -> frozenset[str]:
    """Codes passing the whole filter (shared with ``recommend``: REC-03)."""
    base, facet_sets = _filter(snap, f, fit)
    return base.intersection(*facet_sets.values())


def _facet_counts(
    snap: Snapshot, f: CourseFilter, base: frozenset[str], facet_sets: dict[str, frozenset[str]]
) -> dict[str, dict[str, int]]:
    """Per value: courses matching everything except that facet's own selection."""
    out: dict[str, dict[str, int]] = {}
    for name in FACETS:
        others = base.intersection(*(s for n, s in facet_sets.items() if n != name))
        selected = {str(v) for v in getattr(f, name)}
        counts = {v: len(others & cs) for v, cs in snap.facets[name].items()}
        out[name] = {v: n for v, n in sorted(counts.items()) if n or v in selected}
    return out


# --- sorting and paging ---------------------------------------------------------------------


def _order(
    snap: Snapshot,
    codes: Iterable[str],
    sort: SortKey,
    desc: bool,
    text: dict[str, float] | None,
    seed: int | None = None,
) -> list[str]:
    if sort == "random":  # a seeded hash order: stable for a seed + release, so cursors work
        salt = f"{seed or 0}|{snap.release_id}|"
        return sorted(sorted(codes), key=lambda c: hashlib.blake2s((salt + c).encode()).digest())
    if sort == "relevance" and text is None:
        sort, desc = "code", False  # nothing to rank by
    # Equal values keep this order, also in a reverse sort (Python's sort is stable).
    ordered = sorted(codes) if sort == "code" else most_taken_first(snap, codes)

    def value(code: str) -> float | str | None:
        if sort == "relevance":
            return text.get(code) if text else None
        if sort == "code":
            return code
        return getattr(snap.rows[code], sort)  # type: ignore[no-any-return]

    present = [c for c in ordered if value(c) is not None]
    missing = [c for c in ordered if value(c) is None]  # no data is last in both directions
    present.sort(key=value, reverse=desc)  # type: ignore[arg-type]
    return present + missing


def _fingerprint(req: SearchRequest, fit: PlanFit | None) -> str:
    raw = req.model_dump_json(exclude={"cursor", "limit", "facets", "summary", "grade_counts"})
    raw += fit.key if fit else ""
    return hashlib.blake2s(raw.encode(), digest_size=6).hexdigest()


def encode_cursor(release_id: int, fingerprint: str, offset: int) -> str:
    raw = json.dumps([release_id, fingerprint, offset]).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_offset(cursor: str, release_id: int, fingerprint: str) -> int:
    """Offset to resume from; 0 (restart) when the cursor is from another release or query."""
    try:
        rid, fp, offset = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
        if not (isinstance(rid, int) and isinstance(fp, str) and isinstance(offset, int)):
            raise ValueError("bad cursor fields")
        if offset < 0:
            raise ValueError("negative offset")
    except (binascii.Error, ValueError, TypeError, UnicodeDecodeError) as e:
        raise InvalidCursorError("invalid cursor") from e
    return offset if (rid, fp) == (release_id, fingerprint) else 0


def search(
    snap: Snapshot,
    req: SearchRequest,
    embed: QueryEmbed | None = None,
    min_cosine: float = 0.0,
    fit: PlanFit | None = None,
) -> SearchPage:
    """``embed`` is None when no model is loaded for this release: the semantic stage is skipped.
    ``fit`` is the plan for ``filter.fits_terms`` / ``prereqs_met`` (a ValueError without it)."""
    f = req.filter
    text = _text_scores(snap, req.q) if req.q and req.q.strip() else None
    base, facet_sets = _filter(snap, f, fit)
    semantic = False
    if embed and snap.embeddings and req.q and _wants_semantic(req, text):
        passing = base.intersection(*facet_sets.values())
        near = _semantic_ranking(snap, req.q, embed, passing, min_cosine)
        scores = text or {}
        fuzzy = sorted(most_taken_first(snap, passing & scores.keys()), key=lambda c: -scores[c])
        text, semantic = _fuse(near, fuzzy), True
    if text is not None:
        base = base.intersection(text)
    matched = base.intersection(*facet_sets.values())

    desc = req.order == "desc" or (req.order is None and req.sort in _DEFAULT_DESC)
    ordered = _order(snap, matched, req.sort, desc, text, req.seed)

    fp = _fingerprint(req, fit)
    start = decode_offset(req.cursor, snap.release_id, fp) if req.cursor else 0
    end = start + req.limit
    return SearchPage(
        release_id=snap.release_id,
        total=len(ordered),
        items=[hit(snap, c, fit, f, req.sort, req.grade_counts) for c in ordered[start:end]],
        next_cursor=encode_cursor(snap.release_id, fp, end) if end < len(ordered) else None,
        facets=_facet_counts(snap, f, base, facet_sets) if req.facets else None,
        summary=(
            {m: summarise(getattr(snap.rows[c], m) for c in matched) for m in SUMMARY_METRICS}
            if req.summary
            else None
        ),
        semantic=semantic,
    )
