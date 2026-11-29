"""Parity of our derived metrics with v1's final website table (DQ-02, 02-architecture §8).

``python -m dtuca.pipeline parity --release current|ID [--reference FILE]`` compares, for 50
reference courses, the metrics we derive from a release's per-term counts (``domain.metrics``,
via ``build_course_stats``) with v1's ``course_df.csv`` at the pinned commit. Every metric of
every course is *equal* (within one unit of the last published digit), *explained* (we differ on
purpose: a ``requirements §5`` bug we fixed or a documented CAT rule) or *unexplained*; the test
suite fails on the last (``tests/pipeline/test_pipeline_parity.py``).

An explanation is never a label: each one is a check that reproduces v1's number from our data
with v1's formula (``_explain_*``). A difference nothing reproduces stays unexplained. A release
built with live pages has newer data than the pinned table, so its differences are not claimed;
the committed report is made from the v1-only release (``fetch/run --sources v1``).

Pure except ``load_reference_file`` (reads a file) and ``fetch_reference`` (downloads it).
"""

import csv
import hashlib
import json
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from statistics import fmean, mean
from typing import Any, Final

import httpx

from dtuca.catalogue.payloads import TermInput, build_course_stats, grade_counts_from_array
from dtuca.catalogue.snapshot import SnapshotData, TermStatRec
from dtuca.domain.metrics import EvalCounts, GradeCounts, grade_stats, summarise
from dtuca.domain.terms import parse_term
from dtuca.pipeline.sources.v1 import files

PF_ONLY: Final = "pass/fail"  # v1's "Pass/Fail" average; ours: ``pass_fail_only``
SAMPLE_SIZE = 50
EQUAL, EXPLAINED, UNEXPLAINED = "equal", "explained", "unexplained"

# (key, label, tolerance): one unit of the last published digit (v1 and we round the same way).
METRICS: Final = (
    ("ects", "ECTS", 0.0),
    ("avg_grade", "average grade", 0.01),
    ("pass_pct", "passed %", 0.1),
    ("fail_pct", "failed %", 0.1),
    ("absent_pct", "absent %", 0.1),
    ("total_students", "graded students (all terms)", 0.0),
    ("students_per_term", "students per term", 0.0),
    ("terms_run", "terms run", 0.0),
    ("rating", "rating (learning + motivation + feedback)", 0.01),
    ("learning", "learning", 0.01),
    ("motivation", "motivation", 0.01),
    ("feedback", "feedback", 0.01),
    ("workload", "workload", 0.01),
    ("rating_votes", "rating votes", 0.0),
    ("learning_votes", "learning votes", 0.0),
    ("workload_votes", "workload votes", 0.0),
    ("overworked_pct", "overworked %", 0.1),
)
_TOLERANCE = {key: tol for key, _, tol in METRICS}
_LABEL = {key: label for key, label, _ in METRICS}

# Reasons a difference may be explained: id -> (title, where it is specified).
REASONS: Final = {
    "bug09_overworked_denominator": (
        "overworked % divides by workload votes; v1 divided by learning votes. v1's value is "
        "reconstructed as 100 x (4 + 5 star) / LEARNING_VOTES (the table has no overworked "
        "column); the independent check is that our 4 + 5 answers equal the table's star counts",
        "requirements §5 #9, CAT-06",
    ),
    "bug11_decimal_ects": (
        "ECTS with a decimal comma (1,5; 0,5) is read as 1.5; v1 read 15 (its /10 repair only "
        "covers values above 21)",
        "requirements §5 #11",
    ),
    "bug13_absent_undercount": (
        "'Ikke godkendt' counts as absent; v1's ABSENT leaves it out",
        "requirements §5 #13, CAT-04",
    ),
    "bug19_hidden_not_no_data": (
        "grades hidden for <= 3 students are 'hidden' (no number), not a pooled 0% fail",
        "requirements §5 #19, CAT-11",
    ),
    "cat04_absent_only_not_pass_fail": (
        "a course with only absent students has no grade data; v1 called it 'Pass/Fail'",
        "CAT-04",
    ),
    "cat17_predecessor_chain": (
        "back-fill is breadth first and reaches predecessors of predecessors; v1 took only the "
        "courses listed in the course's own Previous Course field. Reproduced by re-deriving the "
        "course without the terms a deeper predecessor supplied",
        "CAT-17",
    ),
    "v1_table_vs_scraped_input": (
        "v1's table disagrees with v1's own scraped file (the input we parse) for a term. Used "
        "only when v1's formula on the table's own counts reproduces the table's value, those "
        "counts differ from ours, and (for totals and votes) the difference equals the sum of the "
        "per-term differences",
        "pinned v1 commit",
    ),
    "merge_our_pages_win": (
        "a term of a page we fetched replaces v1's data for it (merge rule, issue #46); the "
        "table has v1's",
        "issue #46",
    ),
    "cat05_largest_term_runs": (
        "the largest term always counts as a run; v1 showed 0 students and 0 terms when every "
        "term was under its re-exam threshold",
        "CAT-05",
    ),
}

# What kind of difference a reason is, for the report.
BUG, RULE, DATA = "section 5 bug fixed", "documented rule", "data difference"
KIND: Final = {
    "bug09_overworked_denominator": BUG,
    "bug10_zero_fail_average": BUG,
    "bug11_decimal_ects": BUG,
    "bug13_absent_undercount": BUG,
    "bug19_hidden_not_no_data": BUG,
    "cat04_absent_only_not_pass_fail": RULE,
    "cat05_largest_term_runs": RULE,
    "cat17_predecessor_chain": RULE,
    "v1_table_vs_scraped_input": DATA,
    "merge_our_pages_win": DATA,
}


# --- the reference: v1's course_df.csv ---------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Reference:
    """One row of v1's table, in the vocabulary of ``METRICS``."""

    code: str
    name: str | None
    course_type: str | None
    time_of_week: str | None
    values: Mapping[str, Any]
    counts: GradeCounts  # v1's GRADE_12 .. ABSENT columns (all terms)
    w45: int | None  # WORKLOAD_4_STAR + WORKLOAD_5_STAR
    term_students: Mapping[str, int | None]  # semester code (E24) -> graded students
    term_votes: Mapping[str, int | None]  # semester code -> learning votes


def _text(value: str | None) -> str | None:
    return None if value is None or value.strip() in ("", "No data", "None") else value.strip()


def _number(value: str | None) -> float | None:
    text = _text(value)
    return None if text is None else float(text)


def _int(value: str | None) -> int | None:
    n = _number(value)
    return None if n is None else int(n)


def reference_row(row: Mapping[str, str]) -> Reference:
    """Parse one CSV row. v1 writes ``No data`` for missing values and ``Pass/Fail`` as the
    average of a pass/fail course; its overworked % is ``100*(4 + 5 star)/LEARNING_VOTES``."""
    avg_text = _text(row.get("AVERAGE_GRADE"))
    avg: float | str | None = PF_ONLY if avg_text == "Pass/Fail" else _number(avg_text)
    terms_run = _int(row.get("TOTAL_SEMESTERS"))
    students = _int(row.get("STUDENTS_PER_SEMESTER"))
    learning_votes = _int(row.get("LEARNING_VOTES"))
    w4, w5 = _int(row.get("WORKLOAD_4_STAR")), _int(row.get("WORKLOAD_5_STAR"))
    w45 = None if w4 is None or w5 is None else w4 + w5
    overworked = (
        round(100 * w45 / learning_votes, 1) if w45 is not None and learning_votes else None
    )
    values: dict[str, Any] = {
        "ects": _number(row.get("ECTS_POINTS")) or None,  # v1 writes 0 for "no ECTS"
        "avg_grade": avg,
        "pass_pct": _number(row.get("PERCENT_PASSED")),
        "fail_pct": _number(row.get("PERCENT_FAILED")),
        "absent_pct": _number(row.get("PERCENT_ABSENT")),
        "total_students": _int(row.get("TOTAL_STUDENTS")) or None,
        "students_per_term": students or None,  # v1: 0 without a run; ours: None
        "terms_run": terms_run,
        "rating": _number(row.get("RATING_AVERAGE_SCORE")),
        "learning": _number(row.get("LEARNING_AVERAGE_SCORE")),
        "motivation": _number(row.get("MOTIVATION_AVERAGE_SCORE")),
        "feedback": _number(row.get("FEEDBACK_AVERAGE_SCORE")),
        "workload": _number(row.get("WORKLOAD_AVERAGE_SCORE")),
        "rating_votes": _int(row.get("RATING_VOTES")),
        "learning_votes": learning_votes,
        "workload_votes": _int(row.get("WORKLOAD_VOTES")),
        "overworked_pct": overworked,
    }

    def count(column: str) -> int:
        return _int(row.get(column)) or 0

    sems = [
        c[:3] for c in row if c.endswith("_TOTAL_STUDENTS") and c[0] in "EF" and c[1:3].isdigit()
    ]

    counts = GradeCounts(
        count("GRADE_12"),
        count("GRADE_10"),
        count("GRADE_7"),
        count("GRADE_4"),
        count("GRADE_02"),
        count("GRADE_00"),
        count("GRADE_MINUS_3"),
        count("PASSED"),
        count("FAILED"),
        count("ABSENT"),
    )
    return Reference(
        code=row["COURSE"],
        name=_text(row.get("NAME")),
        course_type=_text(row.get("COURSE_TYPE")),
        time_of_week=_text(row.get("TIMETABLE_PLACEMENT")),
        values=values,
        counts=counts,
        w45=w45,
        term_students={sem: _int(row.get(f"{sem}_TOTAL_STUDENTS")) or None for sem in sems},
        term_votes={sem: _int(row.get(f"{sem}_LEARNING_VOTES")) or None for sem in sems},
    )


def parse_reference(text: str) -> dict[str, Reference]:
    return {r.code: r for r in map(reference_row, csv.DictReader(text.splitlines()))}


def load_reference_file(path: Path) -> tuple[dict[str, Reference], str]:
    """The rows of a reference CSV and its sha256."""
    body = path.read_bytes()
    return parse_reference(body.decode("utf-8-sig")), hashlib.sha256(body).hexdigest()


def fetch_reference(cache: Path, commit: str = files.COMMIT) -> Path:
    """Download v1's table at ``commit`` into ``cache`` (once) and verify the pinned sha256."""
    if cache.exists() and hashlib.sha256(cache.read_bytes()).hexdigest() == files.REFERENCE_SHA256:
        return cache
    if commit != files.COMMIT:
        raise ValueError(f"only {files.COMMIT} has a pinned reference hash")
    response = httpx.get(files.reference_url(commit), follow_redirects=False, timeout=60)
    response.raise_for_status()
    got = hashlib.sha256(response.content).hexdigest()
    if got != files.REFERENCE_SHA256:
        raise ValueError(f"reference sha256 {got} is not the pinned {files.REFERENCE_SHA256}")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(response.content)
    return cache


# --- ours: derived from a release's per-term counts --------------------------------------------


@dataclass(frozen=True, slots=True)
class Ours:
    code: str
    title: str | None
    state: str  # grade state: ok | hidden | no_data
    duration_weeks: int | None
    values: Mapping[str, Any]
    visible: tuple[GradeCounts | None, ...]  # per term, hidden terms are None
    counts: GradeCounts  # pooled over visible terms
    workload: EvalCounts | None  # pooled workload answers
    terms: tuple[TermStatRec, ...]
    previous: tuple[str, ...]  # the direct predecessors the latest offering lists
    ects: float | None
    v1_input: bool  # the release was built from v1's scraped files only


def derive(
    code: str,
    terms: Sequence[TermStatRec],
    *,
    ects: float | None,
    title: str | None = None,
    duration_weeks: int | None = None,
    previous: Sequence[str] = (),
    v1_input: bool = True,
) -> Ours:
    """Our metrics for one course from its per-term rows: the same ``build_course_stats`` the
    normaliser used for ``stats_json``, so parity tests the formulas, not a stored copy."""
    inputs = [
        TermInput(grade_counts_from_array(t.grade_counts), t.grades_hidden, t.eval_counts)
        for t in terms
    ]
    stats = build_course_stats(inputs)
    g, e = stats.grade, stats.eval
    visible = tuple(
        None if t.grades_hidden else i.grades for t, i in zip(terms, inputs, strict=True)
    )
    pooled = GradeCounts()
    for c in visible:
        pooled = pooled + c if c else pooled
    workload = [i.evals.to_domain()["workload"] for i in inputs if i.evals]
    work = [w for w in workload if w is not None]
    values: dict[str, Any] = {
        "ects": ects,
        "avg_grade": PF_ONLY if g.pass_fail_only else g.average,
        "pass_pct": g.pass_pct,
        "fail_pct": g.fail_pct,
        "absent_pct": g.absent_pct,
        "total_students": g.total_students,
        "students_per_term": stats.students_per_term,
        "terms_run": stats.terms_run,
        "rating": e.rating.average,
        "learning": e.learning.average,
        "motivation": e.motivation.average,
        "feedback": e.feedback.average,
        "workload": e.workload.average,
        "rating_votes": e.rating.votes,
        "learning_votes": e.learning.votes,
        "workload_votes": e.workload.votes,
        "overworked_pct": e.overworked_pct,
    }
    return Ours(
        code=code,
        title=title,
        state=str(g.state),
        duration_weeks=duration_weeks,
        values=values,
        visible=visible,
        counts=pooled,
        workload=sum(work, EvalCounts()) if work else None,
        terms=tuple(terms),
        previous=tuple(previous),
        ects=ects,
        v1_input=v1_input,
    )


def derive_all(data: SnapshotData, *, v1_input: bool = True) -> dict[str, Ours]:
    """Every course of a release; ECTS, title and duration come from its latest offering."""
    latest: dict[str, Any] = {}
    for o in data.offerings:
        if o.code not in latest or o.academic_year > latest[o.code].academic_year:
            latest[o.code] = o
    by_code: dict[str, list[TermStatRec]] = {}
    for t in data.term_stats:
        by_code.setdefault(t.code, []).append(t)
    return {
        code: derive(
            code,
            by_code.get(code, []),
            ects=o.ects,
            title=o.title_en or o.title_da,
            duration_weeks=o.duration_weeks,
            previous=o.previous_codes,
            v1_input=v1_input,
        )
        for code, o in latest.items()
    }


# --- the reference set -------------------------------------------------------------------------


def _rank(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def _categories(o: Ours, r: Reference) -> list[str]:
    v = r.values
    kind = r.course_type or ""
    has_grades = bool(v["total_students"])
    out = []
    if "BSc" in kind and "MSc" not in kind and has_grades:
        out.append("big_bsc")
    if kind == "MSc" and has_grades:
        out.append("msc")
    if v["avg_grade"] == PF_ONLY:
        out.append("pass_fail")
    if not o.code.isdigit() and has_grades:
        out.append("letter_code")
    if any(t.inherited_from_code for t in o.terms) and has_grades:
        out.append("renamed_backfill")
    if v["learning_votes"] and 1 <= v["learning_votes"] <= 9:
        out.append("low_votes")
    if o.duration_weeks == 3 and has_grades:
        out.append("three_week")
    if has_grades and v1_view(o) is not None:
        out.append("chain_backfill")
    if o.ects and v["ects"] == o.ects * 10:
        out.append("decimal_ects")
    if has_grades and v["fail_pct"] == 0:
        out.append("zero_fail")
    if v["avg_grade"] is None and not has_grades:
        out.append("no_grade_data")
    return out


# (category, how many): the mix of the reference set, in this order; the rest is filled by hash.
_QUOTA = (
    ("big_bsc", 7),
    ("msc", 5),
    ("pass_fail", 5),
    ("letter_code", 5),
    ("renamed_backfill", 5),
    ("chain_backfill", 3),
    ("low_votes", 4),
    ("three_week", 4),
    ("zero_fail", 2),
    ("no_grade_data", 3),
    ("decimal_ects", 3),
)


def select_courses(
    ours: Mapping[str, Ours], reference: Mapping[str, Reference], n: int = SAMPLE_SIZE
) -> dict[str, list[str]]:
    """``n`` courses present in both, as ``{code: [categories]}``, chosen by rule, not by hand:
    per category the largest courses (big BSc) or the lowest ``sha256(code)``, then the rest by
    hash. The same inputs always give the same set. Courses whose v1 table disagrees with v1's own
    input for a term are left out (``population``): they cannot show whether our formulas match,
    and the check looks at counts only, so a formula bug cannot remove a course from the set."""
    common = sorted(
        c for c in set(ours) & set(reference) if _input_gap(ours[c], reference[c]) is None
    )
    cats = {c: _categories(ours[c], reference[c]) for c in common}
    chosen: list[str] = []

    def take(category: str, quota: int) -> None:
        pool = [c for c in common if category in cats[c] and c not in chosen]
        key: Callable[[str], Any] = (
            (lambda c: (-(reference[c].values["total_students"] or 0), c))
            if category == "big_bsc"
            else _rank
        )
        chosen.extend(sorted(pool, key=key)[: min(quota, n - len(chosen))])

    for category, quota in _QUOTA:
        take(category, quota)
    chosen.extend(sorted((c for c in common if c not in chosen), key=_rank)[: n - len(chosen)])
    return {c: cats[c] for c in sorted(chosen)}


# --- comparison --------------------------------------------------------------------------------


def _same(a: Any, b: Any, tol: float) -> bool:
    if a is None or b is None or isinstance(a, str) or isinstance(b, str):
        return bool(a == b)
    return bool(abs(a - b) <= tol + 1e-9)


def _v1_activity(per_term: Sequence[GradeCounts | None]) -> tuple[int | None, int]:
    """v1's students-per-semester and semesters (extract_pipeline §3.2), without our rule that
    the largest term always counts: a term is a run if ``students > mean · (0.05 + mean share
    not passed) · 1.5``."""
    present = [(c.total, grade_stats(c).pass_pct or 0.0) for c in per_term if c and c.total]
    if not present:
        return None, 0
    threshold = fmean(t for t, _ in present) * (0.05 + fmean(1 - p / 100 for _, p in present)) * 1.5
    real = [t for t, _ in present if t > threshold]
    return (round(mean(real)) if real else None), len(real)


Explanation = tuple[str, str]  # (reason id, what was checked)


def _explain_activity(key: str, o: Ours, r: Reference) -> Explanation | None:
    if key not in ("students_per_term", "terms_run") or o.counts != r.counts:
        return None
    students, terms = _v1_activity(o.visible)
    if (students, terms) == (r.values["students_per_term"], r.values["terms_run"]):
        return "cat05_largest_term_runs", f"v1's rule on our counts: {_fmt(students)} x {terms}"
    return None


def _explain_overworked(key: str, o: Ours, r: Reference) -> Explanation | None:
    """Same answers as v1, different denominator: v1 divides by learning votes."""
    w = o.workload
    if key != "overworked_pct" or w is None or r.w45 != w.c4 + w.c5:
        return None
    if w.votes != r.values["workload_votes"]:
        return None  # not only the denominator
    return (
        "bug09_overworked_denominator",
        f"{w.c4 + w.c5} of {w.votes} workload votes (v1: of {r.values['learning_votes']} learning)",
    )


def _explain_ects(key: str, o: Ours, r: Reference) -> Explanation | None:
    ours, theirs = o.values["ects"], r.values["ects"]
    if key == "ects" and ours is not None and theirs is not None and theirs == ours * 10:
        return "bug11_decimal_ects", f"v1 {_fmt(theirs)} = 10 x {_fmt(ours)}"
    return None


def _only_absent_more(o: Ours, r: Reference) -> bool:
    a, b = o.counts, r.counts
    rest = (a.g12, a.g10, a.g7, a.g4, a.g02, a.g00, a.g_minus3, a.passed, a.failed)
    return rest == (b.g12, b.g10, b.g7, b.g4, b.g02, b.g00, b.g_minus3, b.passed, b.failed) and (
        a.absent > b.absent
    )


def _explain_absent(key: str, o: Ours, r: Reference) -> Explanation | None:
    """Our counts equal v1's except more absent: every share (and the totals) moves with it.
    Only for pages we fetched: v1's own scraped input has the undercount, so there it is no
    difference (``known_limits`` of the release)."""
    if o.v1_input or not _only_absent_more(o, r):
        return None
    if key in ("absent_pct", "pass_pct", "fail_pct", "total_students", "students_per_term"):
        return "bug13_absent_undercount", f"absent {o.counts.absent} (v1: {r.counts.absent})"
    return None


def _explain_hidden(key: str, o: Ours, r: Reference) -> Explanation | None:
    if o.state == "hidden" and o.values[key] is None and r.values[key] is not None:
        return "bug19_hidden_not_no_data", f"hidden (<= 3 students); v1 shows {_fmt(r.values[key])}"
    return None


def _explain_pass_fail(key: str, o: Ours, r: Reference) -> Explanation | None:
    c = o.counts
    absent_only = c.absent > 0 and c.total == c.absent
    if key == "avg_grade" and absent_only and r.values["avg_grade"] == PF_ONLY:
        return "cat04_absent_only_not_pass_fail", f"{c.absent} absent, no other answer"
    return None


_GRADE_KEYS = frozenset(
    {
        "avg_grade",
        "pass_pct",
        "fail_pct",
        "absent_pct",
        "total_students",
        "students_per_term",
        "terms_run",
    }
)


def _semester(term: str) -> str:
    parsed = parse_term(term)
    return parsed.semester_code if parsed else term


def _term_counts(o: Ours, grades: bool) -> dict[str, int | None]:
    """Our graded students (or learning votes) per semester code."""
    mine: dict[str, int | None] = {}
    for t in o.terms:
        if grades:
            n = sum(t.grade_counts) if t.grade_counts else None
        else:
            q = t.eval_counts.learning if t.eval_counts else None
            n = sum(q) if q else None
        mine[_semester(t.term)] = n or None
    return mine


def _term_deltas(o: Ours, r: Reference, grades: bool) -> dict[str, int]:
    """Per semester where the table and our terms differ: table minus ours."""
    theirs = r.term_students if grades else r.term_votes
    mine = _term_counts(o, grades)
    return {
        sem: (theirs.get(sem) or 0) - (mine.get(sem) or 0)
        for sem in sorted(mine.keys() | theirs.keys())
        if mine.get(sem) != theirs.get(sem)
    }


def _term_mismatch(o: Ours, r: Reference, key: str) -> str | None:
    """The first term where the table has N graded students (learning votes, for evaluation
    metrics) and our own terms have M."""
    grades = key in _GRADE_KEYS
    theirs = r.term_students if grades else r.term_votes
    mine = _term_counts(o, grades)
    for sem in _term_deltas(o, r, grades):
        return f"{sem}: table {_fmt(theirs.get(sem))}, ours {_fmt(mine.get(sem))}"
    return None


def _input_gap(o: Ours, r: Reference) -> str | None:
    """Where v1's table disagrees with the terms v1 scraped (as v1 would have back-filled them):
    the first such term, else ``None``. Looks at counts only."""
    view = v1_view(o) or o
    return _term_mismatch(view, r, "total_students") or _term_mismatch(view, r, "learning_votes")


def _table_values(r: Reference) -> dict[str, Any]:
    """v1's grade metrics recomputed from the table's own counts through the same code path as
    ours (``build_course_stats``), so a formula bug shows here as a mismatch."""
    g = build_course_stats([TermInput(r.counts if r.counts.total else None)]).grade
    return {
        "avg_grade": PF_ONLY if g.pass_fail_only else g.average,
        "pass_pct": g.pass_pct,
        "fail_pct": g.fail_pct,
        "absent_pct": g.absent_pct,
    }


def _explain_drift(key: str, o: Ours, r: Reference) -> Explanation | None:
    """A term where the table does not match the data it was built from (v1 input), or where our
    own page won over v1's (any other input). Never a blanket label: per metric the table's own
    numbers must reproduce its value, otherwise the cell stays unexplained."""
    mismatch = _term_mismatch(o, r, key)
    if mismatch is None:
        return None
    reason = "v1_table_vs_scraped_input" if o.v1_input else "merge_our_pages_win"
    if key in ("avg_grade", "pass_pct", "fail_pct", "absent_pct"):
        if r.counts != o.counts and _same(_table_values(r)[key], r.values[key], _TOLERANCE[key]):
            return reason, f"{mismatch}; our formula on the table's own counts gives its value"
    elif key in ("total_students", "learning_votes"):
        deltas = _term_deltas(o, r, key == "total_students")
        if (r.values[key] or 0) - (o.values[key] or 0) == sum(deltas.values()):
            return reason, f"{mismatch}; table minus ours = sum of the term differences"
    return None


def v1_view(o: Ours) -> Ours | None:
    """Our course as v1 would have back-filled it: only predecessors the course itself lists."""
    direct = [
        t for t in o.terms if not t.inherited_from_code or t.inherited_from_code in o.previous
    ]
    if len(direct) == len(o.terms):
        return None
    return derive(o.code, direct, ects=o.ects, title=o.title, duration_weeks=o.duration_weeks)


_EXPLAINERS = (
    _explain_overworked,
    _explain_ects,
    _explain_absent,
    _explain_hidden,
    _explain_pass_fail,
    _explain_activity,
    _explain_drift,
)


@dataclass(frozen=True, slots=True)
class MetricResult:
    metric: str
    ours: Any
    reference: Any
    status: str
    reasons: tuple[str, ...] = ()
    detail: str = ""
    exact: bool = True  # equal, and not only within the tolerance


@dataclass(frozen=True, slots=True)
class CourseResult:
    code: str
    name: str | None
    categories: tuple[str, ...]
    state: str
    results: tuple[MetricResult, ...]

    def count(self, status: str) -> int:
        return sum(m.status == status for m in self.results)


def compare_course(o: Ours, r: Reference, categories: Sequence[str] = ()) -> CourseResult:
    results = []
    direct = v1_view(o)
    view, prefix = (o, ()) if direct is None else (direct, ("cat17_predecessor_chain",))
    for key, _, tol in METRICS:
        ours, theirs = o.values[key], r.values[key]
        if _same(ours, theirs, tol):
            results.append(MetricResult(key, ours, theirs, EQUAL, exact=bool(ours == theirs)))
            continue
        # Explain with our course as is, or as v1 would have back-filled it (plus that reason).
        reasons: tuple[str, ...] = ()
        detail = ""
        if prefix and _same(view.values[key], theirs, tol):
            reasons = prefix
        elif found := next((x for e in _EXPLAINERS if (x := e(key, view, r))), None):
            reasons, detail = (*prefix, found[0]), found[1]
        status = EXPLAINED if reasons else UNEXPLAINED
        results.append(MetricResult(key, ours, theirs, status, reasons, detail))
    return CourseResult(o.code, r.name or o.title, tuple(categories), o.state, tuple(results))


@dataclass(frozen=True, slots=True)
class Aggregate:
    """Mean of a metric over the reference set (§5 #10): v1 left out the courses with 0."""

    metric: str
    courses: int
    zeros: int
    v1_rule: float | None  # mean of the non-zero values (v1: falsy values skipped)
    ours: float | None  # mean of every value but None (0% fail is a value)
    status: str
    reason: str | None


def aggregates(results: Sequence[CourseResult]) -> list[Aggregate]:
    out = []
    for key in ("fail_pct", "absent_pct"):
        values = [m.ours for c in results for m in c.results if m.metric == key]
        summary = summarise(values)
        nonzero = [v for v in values if v]
        zeros = sum(v == 0 for v in values)
        v1_rule = round(mean(nonzero), 2) if nonzero else None
        ours = None if summary.mean is None else round(summary.mean, 2)
        differ = zeros > 0
        out.append(
            Aggregate(
                key,
                summary.count,
                zeros,
                v1_rule,
                ours,
                EXPLAINED if differ else EQUAL,
                "bug10_zero_fail_average" if differ else None,
            )
        )
    return out


REASONS_AGGREGATE: Final = {
    "bug10_zero_fail_average": (
        "average stats include courses with 0%; v1 skipped every falsy value",
        "requirements §5 #10",
    ),
}


@dataclass(frozen=True, slots=True)
class Report:
    reference: dict[str, Any]
    release: dict[str, Any]
    courses: tuple[CourseResult, ...]
    aggregates: tuple[Aggregate, ...]
    population: dict[str, Any] = field(default_factory=dict)  # all of v1's table, not only the set

    def count(self, status: str) -> int:
        return sum(c.count(status) for c in self.courses)

    @property
    def unexplained(self) -> list[tuple[str, MetricResult]]:
        return [(c.code, m) for c in self.courses for m in c.results if m.status == UNEXPLAINED]


def describe_population(
    ours: Mapping[str, Ours], reference: Mapping[str, Reference]
) -> dict[str, Any]:
    """All of v1's table against the release, for the report: how many courses it has in common
    with us and how many of those the table does not reproduce from its own input."""
    common = sorted(set(ours) & set(reference))
    gaps = {c: g for c in common if (g := _input_gap(ours[c], reference[c]))}
    left = sum(
        compare_course(ours[c], reference[c]).count(UNEXPLAINED) for c in gaps
    )  # what including them would add to the unexplained
    return {
        "in_table_and_release": len(common),
        "in_table_not_in_release": len(set(reference) - set(ours)),
        "table_disagrees_with_its_input": len(gaps),
        "unexplained_cells_if_included": left,
        "examples": [f"{c} {g}" for c, g in list(gaps.items())[:5]],
    }


def build_report(
    ours: Mapping[str, Ours],
    reference: Mapping[str, Reference],
    *,
    codes: Mapping[str, Sequence[str]] | None = None,
    reference_info: Mapping[str, Any] | None = None,
    release_info: Mapping[str, Any] | None = None,
    population: Mapping[str, Any] | None = None,
) -> Report:
    chosen = select_courses(ours, reference) if codes is None else codes
    courses = tuple(compare_course(ours[c], reference[c], chosen[c]) for c in sorted(chosen))
    return Report(
        dict(reference_info or {}),
        dict(release_info or {}),
        courses,
        tuple(aggregates(courses)),
        dict(population) if population is not None else describe_population(ours, reference),
    )


# --- output ------------------------------------------------------------------------------------


def _fmt(value: Any) -> str:
    if value is None:
        return "none"
    return f"{value:g}" if isinstance(value, float) else str(value)


def report_json(report: Report) -> str:
    """Deterministic JSON (no clock, sorted keys): the same data gives the same bytes."""
    doc = {
        "reference": report.reference,
        "release": report.release,
        "summary": {
            "courses": len(report.courses),
            "metrics": len(report.courses) * len(METRICS),
            EQUAL: report.count(EQUAL),
            EXPLAINED: report.count(EXPLAINED),
            UNEXPLAINED: report.count(UNEXPLAINED),
        },
        "tolerances": _TOLERANCE,
        "reasons": {
            k: {"title": t, "spec": s, "kind": KIND[k]}
            for k, (t, s) in (REASONS | REASONS_AGGREGATE).items()
        },
        "aggregates": [_slots(a) for a in report.aggregates],
        "population": report.population,
        "courses": [
            {
                "code": c.code,
                "name": c.name,
                "categories": list(c.categories),
                "grade_state": c.state,
                "metrics": [_slots(m) for m in c.results],
            }
            for c in report.courses
        ],
    }
    return json.dumps(doc, indent=1, sort_keys=True, ensure_ascii=False) + "\n"


def _slots(obj: Any) -> dict[str, Any]:
    return {name: getattr(obj, name) for name in obj.__slots__}


def report_markdown(report: Report) -> str:
    n = len(report.courses)
    total = n * len(METRICS)
    equal, explained, bad = report.count(EQUAL), report.count(EXPLAINED), report.count(UNEXPLAINED)
    ref, rel, pop = report.reference, report.release, report.population
    lines = [
        "# v1 parity report (DQ-02)",
        "",
        "Generated by `python -m dtuca.pipeline parity`; do not edit by hand. Our derived metrics "
        f"for {n} reference courses against v1's final website table. A difference is explained "
        "only when it is reproduced from our data with v1's formula, or from the table's own "
        "counts where v1's table disagrees with its own input (column *Checked*). The test "
        "suite fails on any `UNEXPLAINED` one and when this file is stale. Regenerate with "
        "`uv run python -m dtuca.pipeline parity --release ID` after a v1-only run "
        "(see `docs/parity/regressions.md`).",
        "",
        f"- Reference: `{ref.get('file', '?')}` at `{ref.get('commit', '?')}` "
        f"(sha256 `{ref.get('sha256', '?')}`)",
        f"- Release: {rel.get('description', '?')}",
        "- Tolerance: one unit of the last published digit (averages and ratings 0.01, "
        "percentages 0.1, counts exact)",
        "",
        "## Summary",
        "",
        f"{total} comparisons ({n} courses x {len(METRICS)} metrics): **{equal} equal**, "
        f"**{explained} explained**, **{bad} unexplained**.",
        "",
    ]
    by_reason = Counter(x for c in report.courses for m in c.results for x in m.reasons)
    by_kind = Counter({k: 0 for k in (BUG, RULE, DATA)})
    for c in report.courses:
        for m in c.results:
            if m.reasons:  # a cell with two reasons counts once, under its last one
                by_kind[KIND[m.reasons[-1]]] += 1
    if by_reason:
        lines += [
            f"Of the {explained} explained: "
            + ", ".join(f"{n} {k}" for k, n in by_kind.items())
            + " (a chain back-fill that also explains a cell counts under its other reason).",
            "",
            "| Reason | Kind | Differences | What |",
            "|---|---|---:|---|",
        ]
        for reason, count in by_reason.most_common():
            title, spec = REASONS[reason]
            lines.append(f"| `{reason}` | {KIND[reason]} | {count} | {title} ({spec}) |")
        lines.append("")
    idle = [r for r in REASONS if r not in by_reason]
    if idle:
        lines += [
            "Reasons that did not occur in this set: " + ", ".join(f"`{r}`" for r in idle) + ".",
            "",
            *(
                [
                    "A release built from v1's files cannot show `bug13_absent_undercount`: "
                    "v1's own scraped ABSENT has the same undercount, so ours equals it until "
                    "DTU pages are fetched.",
                    "",
                ]
                if rel.get("v1_input")
                else []
            ),
        ]
    if report.aggregates:
        lines += [
            "## Averages over the set (requirements §5 #10)",
            "",
            "| Metric | Courses | With 0 | Mean, 0 skipped (v1) | Mean, 0 included (ours) | |",
            "|---|---:|---:|---:|---:|---|",
        ]
        for a in report.aggregates:
            lines.append(
                f"| {_LABEL[a.metric]} | {a.courses} | {a.zeros} | {_fmt(a.v1_rule)} | "
                f"{_fmt(a.ours)} | {a.status}{f' (`{a.reason}`)' if a.reason else ''} |"
            )
        lines.append("")
    inexact = [
        (c.code, m) for c in report.courses for m in c.results if m.status == EQUAL and not m.exact
    ]
    lines += ["## Equal within the tolerance, not identical", ""]
    if inexact:
        lines += ["| Course | Metric | Ours | v1 |", "|---|---|---:|---:|"]
        lines += [
            f"| {code} | {_LABEL[m.metric]} | {_fmt(m.ours)} | {_fmt(m.reference)} |"
            for code, m in inexact
        ]
    else:
        lines.append("None: every equal value is identical.")
    lines += ["", "## Courses with differences", ""]
    shown = [c for c in report.courses if c.count(EQUAL) != len(c.results)]
    if not shown:
        lines += ["None: every metric of every course is equal.", ""]
    for c in shown:
        lines += [
            f"### {c.code} {c.name or ''}".rstrip(),
            "",
            f"Selected as: {', '.join(c.categories) or 'filler'}. Grade state: {c.state}.",
            "",
            "| Metric | Ours | v1 | Status | Checked |",
            "|---|---:|---:|---|---|",
        ]
        for m in c.results:
            if m.status != EQUAL:
                note = " (" + ", ".join(f"`{x}`" for x in m.reasons) + ")" if m.reasons else ""
                lines.append(
                    f"| {_LABEL[m.metric]} | {_fmt(m.ours)} | {_fmt(m.reference)} | "
                    f"{m.status.upper() if m.status == UNEXPLAINED else m.status}{note} | "
                    f"{m.detail} |"
                )
        lines.append("")
    same = [c.code for c in report.courses if c.count(EQUAL) == len(c.results)]
    lines += ["## Courses equal on every metric", "", ", ".join(same) or "none", ""]
    lines += [
        "## The reference set",
        "",
        "Chosen by rule (`select_courses`) among courses whose table matches its own input: the "
        "largest BSc courses, then per category the lowest `sha256(code)`, then the rest by hash.",
        "",
        "| Course | Name | Selected as |",
        "|---|---|---|",
    ]
    lines += [
        f"| {c.code} | {c.name or ''} | {', '.join(c.categories) or 'filler'} |"
        for c in report.courses
    ]
    lines += [
        "",
        "## All of v1's table",
        "",
        f"{pop.get('in_table_and_release', 0)} courses are in v1's table and in the release; "
        f"{pop.get('in_table_not_in_release', 0)} are only in the table. For "
        f"{pop.get('table_disagrees_with_its_input', 0)} of the common ones v1's table does not "
        "match the data v1 scraped for it (a term's graded students or learning votes differ, "
        "e.g. " + "; ".join(pop.get("examples", [])[:3]) + "). Those courses are not eligible for "
        "the reference set: they cannot show whether our formulas match. Compared anyway, "
        f"{pop.get('unexplained_cells_if_included', 0)} of their cells would stay unexplained "
        "(students per term, terms run and evaluation metrics, which the table's own numbers do "
        "not let us reproduce).",
        "",
    ]
    return "\n".join(lines)


# --- a release from the database, the files, the CLI ---------------------------------------


class ParityError(RuntimeError):
    pass


def load_release(session: Any, release: str) -> tuple[SnapshotData, dict[str, Any], bool]:
    """``current`` or a release id -> its data, a description for the report, and whether it was
    built from v1's scraped files only (then v1's table is the data it was made from)."""
    from dtuca.catalogue.snapshot import current_release_id, load_data
    from dtuca.db import models as m

    release_id = current_release_id(session) if release == "current" else int(release)
    if release_id is None:
        raise ParityError("no release is published")
    row = session.get(m.DatasetRelease, release_id)
    if row is None:
        raise ParityError(f"release {release_id} does not exist")
    sources = row.sources_json or {}
    v1_input = bool(sources.get("v1")) and all(k.startswith("v1") for k in sources.get("parse", {}))
    commit = (sources.get("v1") or {}).get("commit")
    how = (
        f"built from v1's scraped files only (commit `{commit}`)"
        if v1_input
        else "built with pages fetched from DTU"
        + (f" on top of v1 (commit `{commit}`)" if commit else "")
    )
    data = load_data(session, release_id)
    return data, {"description": how, "v1_input": v1_input}, v1_input


def make_report(
    data: SnapshotData,
    reference_path: Path,
    release_info: Mapping[str, Any],
    v1_input: bool,
    *,
    reference_info: Mapping[str, Any] | None = None,
    population: Mapping[str, Any] | None = None,
) -> Report:
    reference, sha = load_reference_file(reference_path)
    info = reference_info or {
        "file": files.REFERENCE_PATH,
        "commit": files.COMMIT,
        "sha256": sha,
        "pinned": sha == files.REFERENCE_SHA256,
    }
    return build_report(
        derive_all(data, v1_input=v1_input),
        reference,
        reference_info=info,
        release_info=release_info,
        population=population,
    )


_FIXTURE_BASE = frozenset(
    "COURSE NAME COURSE_TYPE TIMETABLE_PLACEMENT ECTS_POINTS STUDENTS_PER_SEMESTER TOTAL_SEMESTERS "
    "AVERAGE_GRADE TOTAL_STUDENTS PERCENT_PASSED PERCENT_FAILED PERCENT_ABSENT "
    "RATING_AVERAGE_SCORE LEARNING_AVERAGE_SCORE MOTIVATION_AVERAGE_SCORE "
    "FEEDBACK_AVERAGE_SCORE WORKLOAD_AVERAGE_SCORE RATING_VOTES LEARNING_VOTES WORKLOAD_VOTES "
    "WORKLOAD_4_STAR WORKLOAD_5_STAR GRADE_12 GRADE_10 GRADE_7 GRADE_4 GRADE_02 GRADE_00 "
    "GRADE_MINUS_3 PASSED FAILED ABSENT".split()
)


def write_fixture(
    out: Path,
    data: SnapshotData,
    reference_path: Path,
    report: Report,
) -> None:
    """The reference set as a small committed fixture for CI: v1's rows (the columns we read),
    and our offerings and terms of these courses with everything else dropped."""
    from dtuca.catalogue.payloads import CourseText

    keep = {c.code for c in report.courses}
    with reference_path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        columns = [
            c
            for c in reader.fieldnames or ()
            if c in _FIXTURE_BASE
            or (c[:1] in "EF" and c.endswith(("_TOTAL_STUDENTS", "_LEARNING_VOTES")))
        ]
        rows = [r for r in reader if r["COURSE"] in keep]
    out.mkdir(parents=True, exist_ok=True)
    with (out / "reference.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, columns, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    latest: dict[str, Any] = {}
    for o in data.offerings:
        if o.code in keep and (
            o.code not in latest or o.academic_year > latest[o.code].academic_year
        ):
            latest[o.code] = o
    small = data.model_copy(
        update={
            "offerings": tuple(
                latest[c].model_copy(
                    update={
                        "text": CourseText(),
                        "teachers": (),
                        "prereqs": (),
                        "prereq_hints": (),
                        "study_lines": (),
                        "slots": (),
                    }
                )
                for c in sorted(latest)
            ),
            "term_stats": tuple(t for t in data.term_stats if t.code in keep),
            "study_lines": (),
        }
    )
    (out / "release.json").write_text(small.model_dump_json() + "\n", encoding="utf-8")
    (out / "meta.json").write_text(
        json.dumps(
            {
                "release": report.release,
                "reference": report.reference,
                "population": report.population,
            },
            indent=1,
            sort_keys=True,
        )
        + "\n",
        encoding="utf-8",
    )


def report_from_fixture(directory: Path) -> Report:
    """The report of the committed fixture (what CI compares with docs/parity/)."""
    data = SnapshotData.model_validate_json((directory / "release.json").read_text("utf-8"))
    meta = json.loads((directory / "meta.json").read_text("utf-8"))
    return make_report(
        data,
        directory / "reference.csv",
        meta["release"],
        meta["release"]["v1_input"],
        reference_info=meta["reference"],
        population=meta["population"],
    )
