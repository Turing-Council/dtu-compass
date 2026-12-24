"""Plan validation (PLAN-04, PLAN-05, PLAN-12; 02-architecture §3.2 and §5).

Pure: the caller hands in the plan and a ``CatalogueView`` (code -> ``CourseInfo``, built from the
snapshot by the tool layer). Nothing here reads a clock, a file or the network.

Rules the checks share:

- An item occupies ``span_periods`` terms from ``start_term``: consecutive periods, except that a
  course of 26+ weeks (a multiple of 13) steps through the 13-week periods only, autumn then
  spring (ADR-003). Failed items are
  history: they are only checked for unknown codes. Passed items count for ECTS, clashes and as
  satisfied prerequisites but are not checked for prerequisites or offering.
- A schedule clash needs a shared term and either the same weekly block (``F2A`` and ``E2A`` are
  the same hours) in autumn/spring, or two items in the same 3-week period (always a clash).
  A course may list alternative schedules (``schedule_groups``: attend one group, all of its
  slots): two courses clash only when every alternative of one overlaps every alternative of the
  other, i.e. when no pair of alternatives is free. Then, per term, the courses with alternatives
  must all be placeable at once (one alternative each, no shared block; ``_feasible``): Mathematics
  1a plus one course in each of its schemes' blocks is a clash although each pair is free. That
  clash names an irreducible set of courses (``_blockers``).
  A course without slots never clashes: it gets an ``info`` issue instead (never blocks).
- A prerequisite group is satisfied by any one of its codes that is passed, or planned/enrolled
  in a term that ends before the item starts.
- ECTS are split across the spanned periods by duration (13 weeks for autumn and spring, 3 for
  the others). The target (PLAN-05) is checked per semester, because the 3-week periods belong to
  the semester around them: autumn + jan, spring + jun + jul + aug. Only semesters with at least
  one planned or enrolled item, or the thesis, are checked, and failed items never count. The
  thesis counts in full in the semester it starts in; it has no schedule, so it never clashes.
- ``fix_ops`` are ``edit_plan`` ops (add, remove, update). Apply all of one issue's ops together.
  None names a term before ``earliest``.
- ``PlanIndex`` answers the same questions for a course that is not in the plan yet: does it fit a
  term (SRCH-04) and are its mandatory prerequisites met (PLAN-07)? It reuses the helpers above, so
  it agrees with ``validate`` on what clashes.
"""

from collections import defaultdict
from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from enum import StrEnum
from itertools import combinations
from typing import Any

from dtuca.domain.prereqs import PrereqGroup, PrereqKind
from dtuca.domain.slots import SLOT_TIMES
from dtuca.domain.terms import Period, Term, parse_term, span_terms

DEFAULT_ECTS_TARGET = 30.0
ECTS_TOLERANCE = 5.0
MAX_ITEMS = 100
THESIS_ECTS = (30.0, 32.5, 35.0)
MAX_PAIR_ISSUES = 200  # a plan of 100 identical courses would otherwise give ~10,000 clashes
_SEARCH_TERMS = 8  # how far a fix looks for another term
_SEARCH_NODES = 50_000  # budget of the alternative search (``_feasible``)
_MAIN = (Period.AUTUMN, Period.SPRING)  # 13-week periods with weekly slots; the rest are 3 weeks
_SPRING_SEMESTER = (Period.SPRING, Period.JUN, Period.JUL, Period.AUG)


class Status(StrEnum):
    PLANNED = "planned"
    ENROLLED = "enrolled"
    PASSED = "passed"
    FAILED = "failed"


class Severity(StrEnum):
    ERROR = "error"
    WARNING = "warning"
    INFO = "info"


@dataclass(frozen=True, slots=True)
class PlanItem:
    item_id: str
    code: str  # upper-case
    start_term: Term
    span_periods: int = 1
    status: Status = Status.PLANNED
    grade: int | None = None  # private: validation ignores it and no output carries it
    suggested: bool = False  # an elective to swap; stored and edited, never checked


@dataclass(frozen=True, slots=True)
class Thesis:
    """The master's thesis (PLAN-13): a semester and one of ``THESIS_ECTS``."""

    start_term: Term  # autumn or spring
    ects: float


@dataclass(frozen=True, slots=True)
class Extras:
    """What a plan holds besides catalogue courses. Every path that stores or sends a plan passes
    this on as a whole through ``extras_json`` and ``extras_from_json``: a new member needs only
    its field here, its lines in those two, and its shape in ``dtuca.tools.plans.PlanExtras``."""

    thesis: Thesis | None = None

    def moved(self, move: Callable[[Term], Term]) -> Extras:
        """The same with every term moved (a template shifted to the student's start)."""
        t = self.thesis
        return replace(self, thesis=replace(t, start_term=move(t.start_term)) if t else None)


NO_EXTRAS = Extras()


@dataclass(frozen=True, slots=True)
class Plan:
    items: tuple[PlanItem, ...]
    ects_target: float = DEFAULT_ECTS_TARGET
    extras: Extras = NO_EXTRAS


@dataclass(frozen=True, slots=True)
class CourseInfo:
    """What the checks need to know about one course (its latest offering)."""

    code: str
    ects: float | None = None
    offered_periods: tuple[Period, ...] = ()  # empty = unknown
    duration_weeks: int | None = None
    span_periods: int = 1  # periods of the same kind it runs for (ADR-003)
    slots: tuple[str, ...] = ()  # `E1A`; empty = schedule unknown
    # Alternative schedules (attend one group: all its slots); empty = ``slots`` is the one group.
    schedule_groups: tuple[tuple[str, ...], ...] = ()
    exam_slot: str | None = None
    point_locks: tuple[str, ...] = ()
    prereqs: tuple[PrereqGroup, ...] = ()
    levels: tuple[str, ...] = ()  # `MSc`, `BSc`, `BEng`, `PhD`; empty = unknown


CatalogueView = Mapping[str, CourseInfo]


@dataclass(frozen=True, slots=True)
class FixOp:
    """An `edit_plan` op: add {code, start_term}, remove {item_id}, update {item_id, start_term}."""

    type: str
    item_id: str | None = None
    code: str | None = None
    start_term: str | None = None


@dataclass(frozen=True, slots=True)
class Issue:
    code: str
    severity: Severity
    item_id: str | None
    message: str
    fix_ops: tuple[FixOp, ...] = ()
    related_item_ids: tuple[str, ...] = ()
    # Structured facts, so a client can word the issue in any language (`message` is English).
    codes: tuple[str, ...] = ()  # courses involved: item_id's first, then related_item_ids'
    # not_offered, clashes: the term; ects_off_target: semester's first; thesis_too_early: thesis's
    term: str | None = None
    missing_any_of: tuple[str, ...] = ()  # *_prereq_missing: the OR-group, any one would do
    slot: str | None = None  # schedule_clash: the shared weekly slot (E2A), null in 3-week periods
    exam_slot: str | None = None  # exam_clash: the shared exam slot (F2B)
    offered_periods: tuple[str, ...] = ()  # not_offered: where the course does run
    ects: float | None = None  # ects_off_target: the semester's; thesis_too_early: still open
    target: float | None = None  # ects_off_target: the plan's target; thesis_too_early: the most


@dataclass(frozen=True, slots=True)
class TermEcts:
    term: str
    ects: float
    passed_ects: float


@dataclass(frozen=True, slots=True)
class GroupEcts:
    label: str
    ects: float
    passed_ects: float
    codes_in_plan: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class PlanReport:
    issues: tuple[Issue, ...]
    ects_by_term: tuple[TermEcts, ...]
    ects_by_group: tuple[GroupEcts, ...]
    truncated: bool = False  # clash/exclusion issues stopped at MAX_PAIR_ISSUES


# --- extras and copies ------------------------------------------------------------------------


def extras_json(extras: Extras) -> dict[str, Any]:
    """``extras`` as plan JSON has it: only what the plan holds, so ``{}`` without any."""
    t = extras.thesis
    return {"thesis": {"start_term": str(t.start_term), "ects": t.ects}} if t else {}


def extras_from_json(raw: Mapping[str, Any] | None) -> Extras:
    """``extras_json`` back again (keys it does not know are ignored); ``ValueError`` naming the
    field that is wrong."""
    thesis = (raw or {}).get("thesis")
    if thesis is None:
        return NO_EXTRAS
    term, ects = parse_term(str(thesis["start_term"])), float(thesis["ects"])
    if term is None or term.period not in _MAIN:
        raise ValueError("thesis.start_term is not YYYY-autumn or YYYY-spring")
    if ects not in THESIS_ECTS:
        raise ValueError("thesis.ects is not 30, 32.5 or 35")
    return Extras(Thesis(term, ects))


def without_results(items: Sequence[PlanItem]) -> tuple[PlanItem, ...]:
    """``items`` with nothing about how the courses went: all planned, no grades (SHR-01, SHR-03).
    A failed attempt at a course that is in the plan again is left out: the same course twice would
    say that it was failed. Numbered afresh (``i1``, ``i2``, ...), because a gap in the ids would
    say it too. ``suggested`` stays: it is about the plan, not the student."""
    kept = (
        i
        for n, i in enumerate(items)
        if i.status is not Status.FAILED
        or not any(
            o.code == i.code and (o.status is not Status.FAILED or k > n)
            for k, o in enumerate(items)
            if k != n
        )
    )
    return tuple(
        replace(i, item_id=f"i{n}", status=Status.PLANNED, grade=None)
        for n, i in enumerate(kept, start=1)
    )


# --- helpers -------------------------------------------------------------------------------


def item_terms(item: PlanItem, info: CourseInfo) -> list[Term]:
    weeks = info.duration_weeks
    long = weeks is not None and weeks >= 26 and weeks % 13 == 0  # 13-week periods only
    return span_terms(item.start_term, max(item.span_periods, 1), main_only=long)


def _end(item: PlanItem, info: CourseInfo) -> Term:
    return item_terms(item, info)[-1]


def _offered(info: CourseInfo, term: Term) -> bool | None:
    return term.period in info.offered_periods if info.offered_periods else None


def _can_run(info: CourseInfo, term: Term) -> bool:
    """Offered then, or unknown and a 13-week period (never suggest a 3-week one blind)."""
    offered = _offered(info, term)
    return term.period in _MAIN if offered is None else offered


def slot_alternatives(info: CourseInfo, term: Term) -> list[frozenset[str]]:
    """The alternative sets of weekly blocks (`2A`) the course may use in an autumn or spring term;
    empty = unknown. A schedule with no slot of the term's season keeps its alternatives."""
    letter = "E" if term.period is Period.AUTUMN else "F"
    groups = [
        [c for s in g if (c := s.upper()) in SLOT_TIMES]
        for g in info.schedule_groups or (info.slots,)
    ]
    mine = [frozenset(c[1:] for c in g if c[0] == letter) for g in groups]
    found = [g for g in dict.fromkeys(mine) if g]
    return found or [g for g in dict.fromkeys(frozenset(c[1:] for c in g) for g in groups) if g]


def _overlap(a: list[frozenset[str]], b: list[frozenset[str]]) -> frozenset[str]:
    """The blocks a and b are bound to share (the first pair's), empty when some alternative of
    each is disjoint from the other's (or either is unknown): then nothing clashes."""
    first: frozenset[str] = frozenset()
    for x in a:
        for y in b:
            if not (x & y):
                return frozenset()
            first = first or x & y
    return first


def _feasible(groups: list[list[frozenset[str]]]) -> bool:
    """Can every course take one of its alternatives so that no two share a block? Backtracking,
    fewest alternatives first (a few hundred nodes for a term of ten courses); a search that
    outgrows ``_SEARCH_NODES`` answers yes, never inventing a clash."""
    order = sorted(groups, key=len)
    budget = [_SEARCH_NODES]

    def place(k: int, used: frozenset[str]) -> bool:
        if k == len(order):
            return True
        for alt in order[k]:
            budget[0] -= 1
            if budget[0] < 0:
                return True
            if not alt & used and place(k + 1, used | alt):
                return True
        return False

    return place(0, frozenset())


def _blockers(groups: list[list[frozenset[str]]]) -> list[int]:
    """Indices of an irreducible set of courses that cannot be scheduled together (drop each one in
    order while the rest still cannot); empty when they can. Courses in a pairwise clash are tried
    first, so an unrelated pair (reported on its own) falls out while one the joint clash needs
    stays. ``validate`` and ``PlanIndex.fits`` both use this, with the same order, so they name
    the same courses."""
    if _feasible(groups):
        return []
    keep = list(range(len(groups)))
    paired = [
        k
        for k, g in enumerate(groups)
        if any(_overlap(g, h) for j, h in enumerate(groups) if j != k)
    ]
    for i in paired + [k for k in keep if k not in paired]:
        rest = [j for j in keep if j != i]
        if not _feasible([groups[j] for j in rest]):
            keep = rest
    return keep


def _schedule_clash(
    a: PlanItem, ia: CourseInfo, b: PlanItem, ib: CourseInfo
) -> tuple[Term, str | None] | None:
    """The first shared term and the shared slot (`E2A`; None in a 3-week period), if any."""
    for term in sorted(set(item_terms(a, ia)) & set(item_terms(b, ib))):
        if term.period not in _MAIN:
            return term, None
        if common := _overlap(slot_alternatives(ia, term), slot_alternatives(ib, term)):
            return term, f"{'E' if term.period is Period.AUTUMN else 'F'}{min(common)}"
    return None


def _clash_text(term: Term, slot: str | None) -> str:
    if slot is None:
        return f"both run in the 3-week period {term}"
    t = SLOT_TIMES[slot]
    return f"both use slot {slot[1:]} ({t.day.value.capitalize()} {t.start}-{t.end}) in {term}"


def _exam_clash(
    a: PlanItem, ia: CourseInfo, b: PlanItem, ib: CourseInfo
) -> tuple[Term, str] | None:
    same = ia.exam_slot and ib.exam_slot and ia.exam_slot.upper() == ib.exam_slot.upper()
    if ia.exam_slot and same and _end(a, ia) == _end(b, ib):
        return _end(a, ia), ia.exam_slot
    return None


def _clashes(a: PlanItem, b: PlanItem, view: CatalogueView) -> bool:
    ia, ib = view[a.code], view[b.code]
    return bool(_schedule_clash(a, ia, b, ib) or _exam_clash(a, ia, b, ib))


def _joint_issues(
    active: list[PlanItem], view: CatalogueView, earliest: Term | None
) -> list[Issue]:
    """Courses that clash only together (each pair has a free combination, all of them do not): one
    ``schedule_clash`` per term, on a course with alternatives, naming the others."""
    found: list[Issue] = []
    for term in sorted(
        {t for i in active for t in item_terms(i, view[i.code]) if t.period in _MAIN}
    ):
        here: dict[str, tuple[PlanItem, list[frozenset[str]]]] = {}
        for i in active:
            alts = slot_alternatives(view[i.code], term)
            if alts and term in item_terms(i, view[i.code]):
                here.setdefault(i.code, (i, alts))
        items = list(here.values())
        blocked = [items[k] for k in _blockers([alts for _, alts in items])]
        movable = [(i, alts) for i, alts in blocked if i.status is not Status.PASSED]
        if len(blocked) < 3 or not movable:  # a pair is reported by the pairwise check
            continue
        mover, mine = next(((i, a) for i, a in reversed(movable) if len(a) > 1), movable[-1])
        others = [i for i, _ in blocked if i is not mover]
        taken = frozenset().union(*(a for i, alts in blocked if i is not mover for a in alts))
        common = frozenset().union(*mine) & taken
        letter = "E" if term.period is Period.AUTUMN else "F"
        found.append(
            Issue(
                "schedule_clash",
                Severity.ERROR,
                mover.item_id,
                f"{mover.code} and {', '.join(i.code for i in others)} cannot all keep a "
                f"schedule without overlap in {term}: every combination of their alternative "
                "schedules shares a weekly block.",
                _move(mover, view, [i for i in active if i is not mover], earliest),
                tuple(i.item_id for i in others),
                codes=(mover.code, *(i.code for i in others)),
                term=str(term),
                slot=f"{letter}{min(common)}" if common else None,
            )
        )
    return found


def _nearby(term: Term, earliest: Term | None) -> Iterator[Term]:
    if earliest and term < earliest:
        yield from (earliest + d for d in range(_SEARCH_TERMS))
        return
    for d in range(1, _SEARCH_TERMS + 1):
        yield term + d
        if earliest is None or term + -d >= earliest:
            yield term + -d


def _move(
    item: PlanItem,
    view: CatalogueView,
    others: list[PlanItem],
    earliest: Term | None,
    *,
    avoid_clashes: bool = True,
) -> tuple[FixOp, ...]:
    """`update` moving `item` to the nearest term (later first) where it runs and clashes with
    nothing; empty when there is none."""
    for term in _nearby(item.start_term, earliest):
        trial = replace(item, start_term=term)
        if _can_run(view[item.code], term) and not (
            avoid_clashes and any(_clashes(trial, o, view) for o in others)
        ):
            return (FixOp("update", item_id=item.item_id, start_term=str(term)),)
    return ()


def _shares(item: PlanItem, info: CourseInfo) -> dict[Term, float]:
    """ECTS per spanned term, split by duration (13 weeks, or 3 for the short periods)."""
    if info.ects is None:
        return {}
    terms = item_terms(item, info)
    weeks = [13 if t.period in _MAIN else 3 for t in terms]
    return {t: info.ects * w / sum(weeks) for t, w in zip(terms, weeks, strict=True)}


def _semester(term: Term) -> tuple[int, bool]:
    return term.academic_year_start, term.period in _SPRING_SEMESTER


# --- checks --------------------------------------------------------------------------------


def before(p: PlanItem, view: CatalogueView, start: Term) -> bool:
    """Satisfies a prerequisite of a course starting at ``start``: passed, or over by then."""
    return p.status is Status.PASSED or _end(p, view[p.code]) < start


def _prereq_issue(
    x: PlanItem,
    group: PrereqGroup,
    active: list[PlanItem],
    view: CatalogueView,
    floor: Term,
    earliest: Term | None,
) -> Issue | None:
    codes = [c for c in group.codes if c != x.code]
    mine = [p for p in active if p.code in codes]
    if not codes or any(before(p, view, x.start_term) for p in mine):
        return None
    mandatory = group.kind is PrereqKind.MANDATORY
    fix: tuple[FixOp, ...] = ()
    if mine:
        first = min(mine, key=lambda p: _end(p, view[p.code]))
        where = f"{first.code} is planned in {first.start_term}, not before"
        after = _end(first, view[first.code]) + 1
        after = max(after, earliest or after)
        for term in (after + d for d in range(_SEARCH_TERMS)):
            if _can_run(view[x.code], term):
                fix = (FixOp("update", item_id=x.item_id, start_term=str(term)),)
                break
    else:
        where = "none of them is in the plan"
        target = next((c for c in codes if c in view), None)
        term = x.start_term + -1
        while target and term >= floor and not _can_run(view[target], term):
            term = term + -1
        if target and term >= floor:
            fix = (FixOp("add", code=target, start_term=str(term)),)
    return Issue(
        f"{'mandatory' if mandatory else 'recommended'}_prereq_missing",
        Severity.ERROR if mandatory else Severity.WARNING,
        x.item_id,
        f"{x.code} needs {' or '.join(codes)} before it "
        f"({'mandatory' if mandatory else 'recommended'}): {where}. "
        "Plan it earlier or mark it passed.",
        fix,
        tuple(p.item_id for p in mine),
        codes=(x.code, *(p.code for p in mine)),
        missing_any_of=tuple(codes),
    )


def _pair_issues(
    a: PlanItem,
    b: PlanItem,
    view: CatalogueView,
    active: list[PlanItem],
    earliest: Term | None,
) -> list[Issue]:
    ia, ib = view[a.code], view[b.code]
    found: list[Issue] = []
    if b.code in ia.point_locks or a.code in ib.point_locks:
        drop, keep = (a, b) if b.status is Status.PASSED else (b, a)
        found.append(
            Issue(
                "point_lock_overlap",
                Severity.ERROR,
                drop.item_id,
                f"{a.code} and {b.code} are not applicable together: credit counts for one.",
                () if drop.status is Status.PASSED else (FixOp("remove", item_id=drop.item_id),),
                (keep.item_id,),
                codes=(drop.code, keep.code),
            )
        )
    if a.status is Status.PASSED and b.status is Status.PASSED:
        return found  # history compared on today's schedule: nothing the student can fix
    mover, other = (a, b) if b.status is Status.PASSED else (b, a)

    def clash(kind: str, reason: str, term: Term, **facts: str | None) -> Issue:
        return Issue(
            kind,
            Severity.ERROR,
            mover.item_id,
            f"{a.code} and {b.code}: {reason}.",
            _move(mover, view, [i for i in active if i is not mover], earliest),
            (other.item_id,),
            codes=(mover.code, other.code),
            term=str(term),
            **facts,  # type: ignore[arg-type]
        )

    if schedule := _schedule_clash(a, ia, b, ib):
        found.append(clash("schedule_clash", _clash_text(*schedule), schedule[0], slot=schedule[1]))
    if exam := _exam_clash(a, ia, b, ib):
        term, slot = exam
        found.append(
            clash(
                "exam_clash", f"both have their exam in slot {slot} in {term}", term, exam_slot=slot
            )
        )
    return found


def _item_issues(
    x: PlanItem,
    view: CatalogueView,
    active: list[PlanItem],
    floor: Term,
    earliest: Term | None,
) -> list[Issue]:
    info = view[x.code]
    found = [i for g in info.prereqs if (i := _prereq_issue(x, g, active, view, floor, earliest))]
    if _offered(info, x.start_term) is False:
        rest = [i for i in active if i is not x]
        periods = ", ".join(p.value for p in info.offered_periods)
        found.append(
            Issue(
                "not_offered",
                Severity.WARNING,
                x.item_id,
                f"{x.code} is not offered in {x.start_term} (offered: {periods}).",
                _move(x, view, rest, earliest)
                or _move(x, view, rest, earliest, avoid_clashes=False),
                codes=(x.code,),
                term=str(x.start_term),
                offered_periods=tuple(p.value for p in info.offered_periods),
            )
        )
    if x.start_term.period in _MAIN and not slot_alternatives(info, x.start_term):
        found.append(
            Issue(
                "schedule_unknown",
                Severity.INFO,
                x.item_id,
                f"{x.code} has no known weekly schedule in {x.start_term}; "
                "clashes cannot be checked.",
                codes=(x.code,),
            )
        )
    if info.ects is None:
        found.append(
            Issue(
                "ects_unknown",
                Severity.INFO,
                x.item_id,
                f"{x.code} has no ECTS value; it counts as 0.",
                codes=(x.code,),
            )
        )
    return found


def _target_issues(
    active: list[PlanItem], view: CatalogueView, target: float, thesis: Thesis | None
) -> tuple[list[Issue], tuple[TermEcts, ...]]:
    total: dict[Term, float] = defaultdict(float)
    passed: dict[Term, float] = defaultdict(float)
    semester: dict[tuple[int, bool], dict[Term, float]] = defaultdict(lambda: defaultdict(float))
    checked: set[tuple[int, bool]] = set()
    for i in active:
        for term, share in _shares(i, view[i.code]).items():
            total[term] += share
            passed[term] += share if i.status is Status.PASSED else 0.0
            semester[_semester(term)][term] += share
            if i.status is not Status.PASSED:
                checked.add(_semester(term))
    if thesis:
        total[thesis.start_term] += thesis.ects
        semester[_semester(thesis.start_term)][thesis.start_term] += thesis.ects
        checked.add(_semester(thesis.start_term))
    found: list[Issue] = []
    for key in sorted(checked):
        terms = sorted(semester[key])
        got = sum(semester[key].values())
        if abs(got - target) > ECTS_TOLERANCE + 1e-9:
            found.append(
                Issue(
                    "ects_off_target",
                    Severity.WARNING,
                    None,
                    f"{' + '.join(map(str, terms))}: {got:g} ECTS planned, target {target:g} "
                    f"({abs(got - target):g} {'over' if got > target else 'under'}).",
                    term=str(terms[0]),
                    ects=round(got, 2),
                    target=target,
                )
            )
    by_term = tuple(
        TermEcts(str(t), round(total[t], 2), round(passed[t], 2)) for t in sorted(total)
    )
    return found, by_term


def validate(
    plan: Plan,
    view: CatalogueView,
    groups: Mapping[str, list[str]] | None = None,
    earliest: Term | None = None,
) -> PlanReport:
    """Run every PLAN-05 check. ``groups`` maps a label to course codes for ECTS sums. No fix names
    a term before ``earliest`` (the plan's start, or the first term that has not begun)."""
    issues = [
        Issue(
            "unknown_course",
            Severity.ERROR,
            i.item_id,
            f"{i.code} is not in the catalogue, so it cannot be checked.",
            (FixOp("remove", item_id=i.item_id),),
            codes=(i.code,),
        )
        for i in plan.items
        if i.code not in view
    ]
    active = [i for i in plan.items if i.code in view and i.status is not Status.FAILED]
    live = [i for i in active if i.status in (Status.PLANNED, Status.ENROLLED)]
    floor = min((i.start_term for i in plan.items), default=Term(0, Period.AUTUMN))
    floor = max(floor, earliest or floor)

    by_code: dict[str, list[PlanItem]] = defaultdict(list)
    for i in sorted(active, key=lambda i: i.status is not Status.PASSED):  # keep a passed one
        by_code[i.code].append(i)
    for code, same in by_code.items():  # a failed attempt plus a retake is not a duplicate
        issues += [
            Issue(
                "duplicate_course",
                Severity.WARNING,
                extra.item_id,
                f"{code} is in the plan more than once.",
                (FixOp("remove", item_id=extra.item_id),),
                (same[0].item_id,),
                codes=(code,),
            )
            for extra in same[1:]
        ]
    pairs: list[Issue] = []
    truncated = False
    for a, b in combinations(active, 2):
        if a.code != b.code:
            pairs += _pair_issues(a, b, view, active, earliest)
        if len(pairs) > MAX_PAIR_ISSUES:  # something would be dropped
            pairs, truncated = pairs[:MAX_PAIR_ISSUES], True
            break
    issues += pairs
    if not truncated:
        issues += _joint_issues(active, view, earliest)
    for x in live:
        issues += _item_issues(x, view, active, floor, earliest)
    target_issues, by_term = _target_issues(active, view, plan.ects_target, plan.extras.thesis)
    issues += target_issues

    by_group = []
    for label, codes in (groups or {}).items():
        wanted = {c.upper() for c in codes}
        hit = [same[0] for code, same in by_code.items() if code in wanted]  # a code counts once
        ects = [(view[i.code].ects or 0.0, i.status is Status.PASSED) for i in hit]
        by_group.append(
            GroupEcts(
                label,
                round(sum(e for e, _ in ects), 2),
                round(sum(e for e, p in ects if p), 2),
                tuple(dict.fromkeys(i.code for i in active if i.code in wanted)),
            )
        )
    start = {i.item_id: i.start_term.ordinal for i in plan.items}
    issues.sort(key=lambda s: (start.get(s.item_id or "", 10**9), s.code))
    return PlanReport(tuple(issues), by_term, tuple(by_group), truncated)


# --- fit: could a course be added? (SRCH-04, PLAN-07) -----------------------------------------


class PlanIndex:
    """The plan's occupied weekly blocks, 3-week periods and exam slots, built once per request so
    a catalogue-wide filter is a few set lookups per course. Items whose course is not in the view
    and failed items are left out, as in ``validate``."""

    def __init__(self, plan: Plan, view: CatalogueView) -> None:
        self._view = view
        self._active = [i for i in plan.items if i.code in view and i.status is not Status.FAILED]
        # per term, each course's alternatives in plan order (a duplicate of a course is ignored)
        self._blocks: dict[Term, dict[str, list[frozenset[str]]]] = defaultdict(dict)
        self._short: set[Term] = set()
        self._exams: dict[Term, set[str]] = defaultdict(set)
        for i in self._active:
            info = view[i.code]
            terms = item_terms(i, info)
            for t in terms:
                if t.period in _MAIN:
                    if alts := slot_alternatives(info, t):
                        self._blocks[t].setdefault(i.code, alts)
                else:
                    self._short.add(t)
            if info.exam_slot:
                self._exams[terms[-1]].add(info.exam_slot.upper())

    def fits(self, info: CourseInfo, start: Term, *, exam: bool = False) -> bool:
        """The course could start in ``start``: it is not in the plan, runs then, and shares no
        weekly block (nor a 3-week period, nor with ``exam`` an exam slot) with the plan's items
        in the terms it would occupy, and no point lock links it to a course of the plan."""
        if any(i.code == info.code for i in self._active) or not _can_run(info, start):
            return False
        if any(
            i.code in info.point_locks or info.code in self._view[i.code].point_locks
            for i in self._active
        ):
            return False
        terms = item_terms(PlanItem("", info.code, start, info.span_periods), info)
        for t in terms:
            if t in self._short or (t.period in _MAIN and self._clashes(info, t)):
                return False
        return not (exam and info.exam_slot and info.exam_slot.upper() in self._exams[terms[-1]])

    def _clashes(self, info: CourseInfo, t: Term) -> bool:
        """Pairwise with a course of the plan, or jointly (see ``_joint_issues``) with several."""
        mine = slot_alternatives(info, t)
        if not mine:
            return False
        others = list(self._blocks[t].values())
        if any(_overlap(mine, theirs) for theirs in others):
            return True
        blocked = _blockers([*others, mine])
        return len(blocked) >= 3 and len(others) in blocked  # the candidate is the last one

    def prereqs_met(self, info: CourseInfo, start: Term | None = None) -> bool:
        """Every mandatory OR-group has a passed course, or one over before ``start``. Without
        ``start``: any course of the plan will do (the course goes after the whole plan)."""
        for g in info.prereqs:
            codes = {c for c in g.codes if c != info.code}
            if g.kind is PrereqKind.MANDATORY and codes:
                mine = [p for p in self._active if p.code in codes]
                if not any(start is None or before(p, self._view, start) for p in mine):
                    return False
        return True
