"""Draft of a first-year starter plan (SHR-05a): which courses go in which term.

Pure. The caller supplies the programme's candidate courses (polytechnical foundation and
programme-specific ones, from the study-line categories) and the catalogue view; the plan checks
of ``domain.plan`` keep the draft free of clashes. There are no study regulations in the data
(CAT-16), so this is a heuristic for a human to review, not a curriculum:

- a candidate is placed in an offered term of the first year when it clashes with nothing already
  placed, its mandatory prerequisites are placed earlier, no semester goes over 32.5 ECTS, and,
  for a programme-specific course, its recommended prerequisites are placed too (a course whose
  prerequisites are not in the first year belongs to a later one);
- foundation courses go first, but at most 20 ECTS of them per semester: the 'Polytechnical
  foundation' heading is partly a menu (e.g. physics, chemistry and statistics are alternatives
  in several programmes), so placing all of it would leave no room for the programme's own
  courses. Foundation courses another candidate names as a prerequisite are tried first, then the
  rest, most attended first within each group; one over the cap is left out with that reason;
- passes repeat so a course can wait for its prerequisite;
- a semester still under 27.5 ECTS is filled with the most attended remaining candidates, marked
  ``suggested`` (electives the student is expected to swap).
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from itertools import groupby

from dtuca.domain.plan import CourseInfo, Issue, Plan, PlanItem, Status, validate
from dtuca.domain.terms import Period, Term, academic_year_terms, parse_term, semester_index

TARGET_ECTS = 30.0
MIN_SEMESTER_ECTS = 27.5
MAX_SEMESTER_ECTS = 32.5
FOUNDATION_CAP_ECTS = 20.0  # per semester; leaves at least 10 ECTS for programme-specific courses
FOUNDATION_CAPPED = (
    f"foundation cap: {FOUNDATION_CAP_ECTS:g} ECTS of polytechnical foundation per semester"
)
_PASSES = 3
_BLOCKING = frozenset(
    {
        "schedule_clash",
        "exam_clash",
        "mandatory_prereq_missing",
        "point_lock_overlap",
        "not_offered",
        "duplicate_course",
        "unknown_course",
    }
)
_LATER_YEAR = "recommended_prereq_missing"


@dataclass(frozen=True, slots=True)
class Candidate:
    code: str
    foundation: bool  # polytechnical foundation (else programme-specific)
    span_periods: int = 1
    popularity: float = 0.0  # students per term; orders the electives


@dataclass(frozen=True, slots=True)
class DraftItem:
    code: str
    start_term: Term
    span_periods: int
    suggested: bool


@dataclass(frozen=True, slots=True)
class Draft:
    items: tuple[DraftItem, ...]
    ects_by_semester: tuple[float, float]  # autumn semester, spring semester
    issues: tuple[Issue, ...]  # what the domain checks still say about the finished draft
    left_out: Mapping[str, str] = field(default_factory=dict)  # candidate code -> why

    @property
    def balanced(self) -> bool:
        return all(MIN_SEMESTER_ECTS <= e <= MAX_SEMESTER_ECTS for e in self.ects_by_semester)


def _semester_ects(plan: Plan, view: Mapping[str, CourseInfo], start: Term) -> list[float]:
    sums = [0.0, 0.0]
    report = validate(plan, view)
    first = semester_index(start)
    for t in report.ects_by_term:
        if (term := parse_term(t.term)) and 0 <= (n := semester_index(term) - first) < 2:
            sums[n] += t.ects
    return sums


def _terms(start_year: int, info: CourseInfo) -> list[Term]:
    return [t for t in academic_year_terms(start_year) if t.period in info.offered_periods]


def draft_first_year(
    candidates: Sequence[Candidate],
    view: Mapping[str, CourseInfo],
    start_year: int,
    electives: Sequence[Candidate] = (),
) -> Draft:
    """Autumn `start_year` and spring `start_year + 1`; candidates not in ``view`` are skipped.
    ``electives`` (courses of other programmes) are only tried to fill a short semester."""
    start = Term(start_year, Period.AUTUMN)
    placed: list[tuple[Candidate, Term, bool]] = []
    reasons: dict[str, str] = {}
    pool = [c for c in candidates if c.code in view]
    # Foundation order: first what another candidate builds on (mathematics 1a for 1b, statistics
    # for a data science course), then the rest; most seats first within each group.
    wanted = {code for c in pool for group in view[c.code].prereqs for code in group.codes}
    pool.sort(
        key=lambda c: (
            (False, c.code not in wanted, -c.popularity, c.code)
            if c.foundation
            else (True, False, 0, c.code)
        )
    )

    def plan_of(
        extra: tuple[Candidate, Term, bool] | None = None, foundation_only: bool = False
    ) -> Plan:
        rows = [
            r
            for r in (*placed, *([extra] if extra else []))
            if r[0].foundation or not foundation_only
        ]
        return Plan(
            tuple(
                PlanItem(f"i{n}", c.code, t, c.span_periods, Status.PLANNED)
                for n, (c, t, _) in enumerate(rows, start=1)
            )
        )

    def attempt(c: Candidate, suggested: bool, only: int | None = None) -> bool:
        """Place ``c`` in the least filled offered term that works; False when none does."""
        info = view[c.code]
        sums = _semester_ects(plan_of(), view, start)
        offered = _terms(start_year, info)
        if not offered:
            reasons[c.code] = "not offered in the first year"
            return False
        terms = [t for t in offered if only in (None, semester_index(t) - semester_index(start))]
        terms.sort(
            key=lambda t: (sums[min(max(semester_index(t) - semester_index(start), 0), 1)], t)
        )
        for term in terms:
            # first, so a dropped foundation course says "cap", not what later filled its slot
            if c.foundation and any(
                e > FOUNDATION_CAP_ECTS
                for e in _semester_ects(plan_of((c, term, suggested), True), view, start)
            ):
                reasons[c.code] = FOUNDATION_CAPPED
                continue
            trial = plan_of((c, term, suggested))
            new_id = f"i{len(trial.items)}"
            report = validate(trial, view)
            codes = {
                i.code for i in report.issues if i.item_id == new_id or new_id in i.related_item_ids
            }
            relaxed = suggested or c.foundation
            if codes & _BLOCKING or (_LATER_YEAR in codes and not relaxed):
                reasons[c.code] = "clash or unmet prerequisite in every offered term"
                continue
            if any(e > MAX_SEMESTER_ECTS for e in _semester_ects(trial, view, start)):
                reasons[c.code] = "would put a semester over 32.5 ECTS"
                continue
            placed.append((c, term, suggested))
            reasons.pop(c.code, None)
            return True
        return False

    # Group by group (wanted foundation, other foundation, programme), so a course waiting for its
    # prerequisite does not lose its room under the cap to a later group.
    for _, group in groupby(
        pool, key=lambda c: (c.foundation, c.code in wanted or not c.foundation)
    ):
        members = list(group)
        for _ in range(_PASSES):  # a course may wait for the prerequisite placed in a pass before
            for c in members:
                if all(p[0].code != c.code for p in placed):
                    attempt(c, suggested=False)
    fill = sorted(pool, key=lambda c: (-c.popularity, c.code)) + sorted(
        (c for c in electives if c.code in view and all(c.code != p.code for p in pool)),
        key=lambda c: (-c.popularity, c.code),
    )
    for semester in (0, 1):
        for c in fill:
            if _semester_ects(plan_of(), view, start)[semester] >= MIN_SEMESTER_ECTS:
                break
            if all(p[0].code != c.code for p in placed):
                attempt(c, suggested=True, only=semester)

    placed.sort(key=lambda p: (p[1], not p[0].foundation, p[0].code))
    final = plan_of()
    sums = _semester_ects(final, view, start)
    return Draft(
        items=tuple(DraftItem(c.code, t, c.span_periods, s) for c, t, s in placed),
        ects_by_semester=(sums[0], sums[1]),
        issues=validate(final, view).issues,
        left_out={
            c.code: reasons.get(c.code, "left out")
            for c in pool
            if all(p[0].code != c.code for p in placed)
        },
    )
