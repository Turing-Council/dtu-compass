"""Per-term grade/evaluation data, predecessor back-fill and ``stats_json`` (CAT-03..06, 17).

Statistics belong to a course code and an exam term, not to one offering, so every offering of a
code carries the same ``stats_json`` (all terms with data, own and inherited).
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace

from dtuca.catalogue.payloads import (
    CourseStats,
    TermEvalCounts,
    TermInput,
    build_course_stats,
    grade_counts_to_array,
)
from dtuca.domain.metrics import EvalCounts, GradeCounts, grade_counts_from_labels
from dtuca.pipeline.normalise.rows import Issue
from dtuca.pipeline.records import EvalResultRecord, GradesRecord

# Substring of the (Danish, lower-cased) question text -> evaluation topic (post-2019 survey).
_QUESTIONS = (
    ("learning", "lært meget"),
    ("motivation", "motiverer mig"),
    ("feedback", "feedback"),
    ("workload", "den tid jeg har brugt"),
)
_TOPICS = ("learning", "motivation", "feedback", "workload")


@dataclass(frozen=True, slots=True)
class TermData:
    grades: GradeCounts | None = None
    hidden: bool = False  # DTU shows no distribution for <= 3 students (CAT-11)
    evals: TermEvalCounts | None = None
    inherited_from: str | None = None  # predecessor whose grades this term shows

    @property
    def has_grades(self) -> bool:
        return self.grades is not None or self.hidden


def eval_counts(record: EvalResultRecord) -> TermEvalCounts | None:
    """The four topics of one evaluation; ``None`` when none of the questions is recognised."""
    found: dict[str, EvalCounts] = {}
    for q in record.questions:
        text = q.text.casefold()
        for topic, needle in _QUESTIONS:
            if topic not in found and needle in text and len(q.answers) == 5:
                found[topic] = EvalCounts(*(a.count for a in q.answers))
    return TermEvalCounts.from_domain(**found) if found else None


def _add_evals(a: TermEvalCounts, b: TermEvalCounts) -> TermEvalCounts:
    def add(x: tuple[int, ...] | None, y: tuple[int, ...] | None) -> tuple[int, ...] | None:
        if x is None or y is None:
            return x or y
        return tuple(i + j for i, j in zip(x, y, strict=True))

    return TermEvalCounts.model_validate(
        {t: add(getattr(a, t), getattr(b, t)) for t in _TOPICS},
    )


def own_terms(
    grades: Mapping[tuple[str, str], GradesRecord],
    evals: Mapping[tuple[str, str], Sequence[EvalResultRecord]],
    issues: list[Issue],
) -> dict[str, dict[str, TermData]]:
    """code -> term (``2025-spring``) -> the data DTU has for that code and term itself."""
    out: dict[str, dict[str, TermData]] = defaultdict(dict)
    for (code, term), g in grades.items():
        counts: GradeCounts | None = None
        if not g.hidden:
            labelled: dict[object, int | None] = {k: v for k, v in g.counts.items()}
            counts, unknown = grade_counts_from_labels(labelled)
            for label in unknown:
                issues.append(
                    Issue(
                        kind="unknown_grade_label",
                        severity="warning",
                        code=code,
                        detail=f"{term}: grade label {label!r} not counted",
                    )
                )
            counts = counts if counts.total else None
        out[code][term] = TermData(grades=counts, hidden=g.hidden)
    for (code, term), records in evals.items():
        merged: TermEvalCounts | None = None
        for rec in records:
            counts_ = eval_counts(rec)
            if counts_ is not None:
                merged = counts_ if merged is None else _add_evals(merged, counts_)
        if merged is not None:
            out[code][term] = replace(out[code].get(term, TermData()), evals=merged)
    return {
        c: {t: d for t, d in terms.items() if d.has_grades or d.evals} for c, terms in out.items()
    }


def predecessor_chain(code: str, previous: Mapping[str, Sequence[str]]) -> list[str]:
    """Predecessors of ``code`` in priority order, breadth first (CAT-17): every course the code
    lists itself, in listed order, then theirs (depth 2) in order, and so on; each code once, so a
    cycle ends the walk instead of looping."""
    seen = {code}
    order: list[str] = []
    level = [code]
    while level:
        nxt: list[str] = []
        for c in level:
            for p in previous.get(c, ()):
                if p not in seen:
                    seen.add(p)
                    order.append(p)
                    nxt.append(p)
        level = nxt
    return order


def with_predecessors(
    codes: Iterable[str],
    own: Mapping[str, Mapping[str, TermData]],
    previous: Mapping[str, Sequence[str]],
) -> dict[str, dict[str, TermData]]:
    """Back-fill (CAT-17): where a code has no data of its own for a term, take it from its
    predecessors; the first-listed predecessor with data wins. Grades and evaluations are filled
    independently; ``inherited_from`` names the predecessor that supplied the grades, so the
    course page only labels a term "as 0xxxx" when its grades are not the course's own."""
    out: dict[str, dict[str, TermData]] = {}
    for code in codes:
        terms = dict(own.get(code, {}))
        for pred in predecessor_chain(code, previous):
            for term, theirs in own.get(pred, {}).items():
                mine = terms.get(term, TermData())
                take_grades = not mine.has_grades and theirs.has_grades
                take_evals = mine.evals is None and theirs.evals is not None
                if take_grades or take_evals:
                    terms[term] = TermData(
                        grades=theirs.grades if take_grades else mine.grades,
                        hidden=theirs.hidden if take_grades else mine.hidden,
                        evals=theirs.evals if take_evals else mine.evals,
                        inherited_from=mine.inherited_from or (pred if take_grades else None),
                    )
        out[code] = terms
    return out


def term_row(code: str, term: str, data: TermData) -> dict[str, object]:
    return {
        "code": code,
        "term": term,
        "grade_counts": None if data.grades is None else grade_counts_to_array(data.grades),
        "grades_hidden": data.hidden,
        "eval_counts": None if data.evals is None else data.evals.model_dump(mode="json"),
        "inherited_from_code": data.inherited_from,
    }


def course_stats(terms: Mapping[str, TermData]) -> CourseStats:
    return build_course_stats(
        [TermInput(grades=d.grades, grades_hidden=d.hidden, evals=d.evals) for d in terms.values()]
    )
