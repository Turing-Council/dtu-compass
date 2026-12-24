"""MSc programme rules and progress (CAT-16, PLAN-13; ADR-014).

Pure: the caller loads a reviewed curriculum file and hands its parsed content to
``curriculum_from_dict``; ``evaluate`` then says how far a plan has come per category. It is
progress, never a graduation verdict: what the model cannot express is a ``notes_untrusted`` entry.

How ``evaluate`` counts (docs/design/2026-12-14-msc-programme-rules.md, "Rule model"):

1. Items from the intake term on, not failed, one per code (a passed copy wins), the first of a
   point-locked pair; an unknown code or a course without ECTS is ``not_counted``.
2. Courses with the fewest eligible groups go first, then passed before planned, then by code.
3. A course goes to the first group (declared order) that still needs ECTS or courses, else to the
   first eligible group with room under its ``max_ects``. ECTS above a group's max go to the next
   eligible group, then to electives.
4. A category counts at most its ``min_ects``; the surplus goes to electives.
5. A course in no group is an elective by level: MSc always, BSc (without MSc) up to
   ``bsc_cap_ects``, BEng-only never, unknown or PhD without a warning.
6. The plan's thesis fills the thesis category when it starts in or after the intake; its ECTS
   above the category's minimum (a 32.5 or 35 ECTS thesis) go to electives, as in rule 4.

``thesis_issue`` is DTU's rule for when a thesis may start. It needs no curriculum file: only an MSc
programme takes a thesis, and they are all ``MSC_ECTS``.
"""

from collections import defaultdict
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from typing import Any

from dtuca.domain.plan import (
    CatalogueView,
    Issue,
    Plan,
    PlanItem,
    Severity,
    Status,
    item_terms,
)
from dtuca.domain.terms import Period, Term, parse_term

_EPS = 1e-9
MSC_ECTS = 120.0
MAX_OPEN_ECTS = 15.0  # outstanding besides the thesis when it starts


class CategoryKind(StrEnum):
    FOUNDATION = "foundation"
    PROGRAMME = "programme"
    ELECTIVE = "elective"
    THESIS = "thesis"


_ORDER = tuple(CategoryKind)


@dataclass(frozen=True, slots=True)
class Group:
    id: str
    label: str
    codes: tuple[str, ...]
    # extra codes that also count for intakes strictly before that term
    also_before: tuple[tuple[Term, tuple[str, ...]], ...] = ()
    min_ects: float | None = None
    max_ects: float | None = None
    min_courses: int | None = None
    rule_text_untrusted: str | None = None

    def codes_for(self, intake: Term) -> tuple[str, ...]:
        extra = (c for before, codes in self.also_before if intake < before for c in codes)
        return tuple(dict.fromkeys((*self.codes, *extra)))


@dataclass(frozen=True, slots=True)
class Category:
    kind: CategoryKind
    min_ects: float
    groups: tuple[Group, ...] = ()

    def groups_for(self, intake: Term) -> tuple[Group, ...]:
        """The groups with a course for ``intake``: one with none is a list for older intakes."""
        return tuple(g for g in self.groups if g.codes_for(intake))


@dataclass(frozen=True, slots=True)
class Curriculum:
    programme_code: str
    name: str
    level: str
    total_ects: float
    intake_from: Term  # earliest intake covered
    source_url: str
    spec_url: str
    checked_on: str  # ISO date
    categories: tuple[Category, ...]
    notes_untrusted: tuple[str, ...] = ()
    bsc_cap_ects: float = 10.0


@dataclass(frozen=True, slots=True)
class GroupProgress:
    id: str
    label: str
    codes: tuple[str, ...]  # effective for the intake
    min_ects: float | None
    max_ects: float | None
    min_courses: int | None
    planned_ects: float  # includes passed
    passed_ects: float
    courses: tuple[str, ...]
    met: bool


@dataclass(frozen=True, slots=True)
class CategoryProgress:
    kind: CategoryKind
    required_ects: float
    planned_ects: float
    passed_ects: float
    groups: tuple[GroupProgress, ...]


@dataclass(frozen=True, slots=True)
class Progress:
    programme_code: str
    intake: Term
    categories: tuple[CategoryProgress, ...]  # foundation, programme, elective, thesis
    item_category: tuple[tuple[str, CategoryKind], ...]  # (item_id, category it mainly counts in)
    not_counted: tuple[str, ...]  # item_ids
    issues: tuple[Issue, ...]
    notes_untrusted: tuple[str, ...]


# --- intake ---------------------------------------------------------------------------------


def intake_of(term: Term) -> Term:
    """PLAN-05 semester rule: autumn and January are that academic year's September intake,
    spring to August that year's February intake."""
    if term.period in (Period.AUTUMN, Period.JAN):
        return Term(term.academic_year_start, Period.AUTUMN)
    return Term(term.year, Period.SPRING)


def covers(cur: Curriculum, intake: Term) -> bool:
    return intake >= cur.intake_from


# --- parsing --------------------------------------------------------------------------------


def _fields(raw: Any, where: str, required: set[str], optional: set[str]) -> Mapping[str, Any]:
    if not isinstance(raw, Mapping):
        raise ValueError(f"{where}: expected an object")
    if unknown := set(raw) - required - optional:
        raise ValueError(f"{where}: unknown keys {sorted(map(str, unknown))}")
    if missing := required - set(raw):
        raise ValueError(f"{where}: missing keys {sorted(missing)}")
    return raw


def _str(raw: Any, where: str) -> str:
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(f"{where}: expected a non-empty string")
    return raw


def _num(raw: Any, where: str) -> float:
    if isinstance(raw, bool) or not isinstance(raw, int | float) or raw < 0:
        raise ValueError(f"{where}: expected a number >= 0, got {raw!r}")
    return float(raw)


def _opt_num(raw: Any, where: str) -> float | None:
    return None if raw is None else _num(raw, where)


def _term(raw: Any, where: str) -> Term:
    term = parse_term(raw) if isinstance(raw, str) else None
    if term is None:
        raise ValueError(f"{where}: expected a term like 2025-autumn, got {raw!r}")
    return term


def _codes(raw: Any, where: str) -> tuple[str, ...]:
    if not isinstance(raw, list) or not all(isinstance(c, str) and c.strip() for c in raw):
        raise ValueError(f"{where}: expected a list of course codes (strings)")
    return tuple(dict.fromkeys(c.strip().upper() for c in raw))


def _group(raw: Any, where: str) -> Group:
    g = _fields(
        raw,
        where,
        {"id", "label", "codes"},
        {"also_before", "min_ects", "max_ects", "min_courses", "rule_text_untrusted"},
    )
    where = f"{where} ({g['id']!r})"
    also = g.get("also_before") or {}
    if not isinstance(also, Mapping):
        raise ValueError(f"{where}.also_before: expected an object of term -> codes")
    min_courses = g.get("min_courses")
    if min_courses is not None and (
        isinstance(min_courses, bool) or not isinstance(min_courses, int) or min_courses < 0
    ):
        raise ValueError(f"{where}.min_courses: expected an integer >= 0, got {min_courses!r}")
    group = Group(
        id=_str(g["id"], f"{where}.id"),
        label=_str(g["label"], f"{where}.label"),
        codes=_codes(g["codes"], f"{where}.codes"),
        also_before=tuple(
            sorted(
                (_term(t, f"{where}.also_before"), _codes(c, f"{where}.also_before.{t}"))
                for t, c in also.items()
            )
        ),
        min_ects=_opt_num(g.get("min_ects"), f"{where}.min_ects"),
        max_ects=_opt_num(g.get("max_ects"), f"{where}.max_ects"),
        min_courses=min_courses,
        rule_text_untrusted=g.get("rule_text_untrusted"),
    )
    if group.rule_text_untrusted is not None:
        _str(group.rule_text_untrusted, f"{where}.rule_text_untrusted")
    if group.min_ects is not None and group.max_ects is not None:
        if group.min_ects > group.max_ects:
            raise ValueError(f"{where}: min_ects is above max_ects")
    return group


def curriculum_from_dict(data: Mapping[str, Any]) -> Curriculum:
    """A curriculum from its file's parsed content; ``ValueError`` naming the first problem."""
    d = _fields(
        data,
        "curriculum",
        {
            "programme_code",
            "name",
            "level",
            "total_ects",
            "intake_from",
            "source_url",
            "spec_url",
            "checked_on",
            "categories",
        },
        {"bsc_cap_ects", "notes_untrusted"},
    )
    checked_on = _str(d["checked_on"], "checked_on")
    try:
        date.fromisoformat(checked_on)
    except ValueError:
        raise ValueError(f"checked_on: expected an ISO date, got {checked_on!r}") from None
    notes = d.get("notes_untrusted") or []
    if not isinstance(notes, list):
        raise ValueError("notes_untrusted: expected a list of strings")
    raw_categories = d["categories"]
    if not isinstance(raw_categories, list):
        raise ValueError("categories: expected a list")
    categories: list[Category] = []
    for n, raw in enumerate(raw_categories):
        c = _fields(raw, f"categories[{n}]", {"kind", "min_ects"}, {"groups"})
        if c["kind"] not in _ORDER:
            raise ValueError(f"categories[{n}].kind: unknown kind {c['kind']!r}")
        groups = c.get("groups") or []
        if not isinstance(groups, list):
            raise ValueError(f"categories[{n}].groups: expected a list")
        categories.append(
            Category(
                CategoryKind(c["kind"]),
                _num(c["min_ects"], f"categories[{n}].min_ects"),
                tuple(_group(g, f"categories[{n}].groups[{m}]") for m, g in enumerate(groups)),
            )
        )
    kinds = [c.kind for c in categories]
    if sorted(kinds) != sorted(_ORDER):
        raise ValueError(f"categories: need each of {[k.value for k in _ORDER]} exactly once")
    ids = [g.id for c in categories for g in c.groups]
    if dupes := sorted({i for i in ids if ids.count(i) > 1}):
        raise ValueError(f"categories: duplicate group ids {dupes}")
    total = _num(d["total_ects"], "total_ects")
    if abs((parts := sum(c.min_ects for c in categories)) - total) > _EPS:
        raise ValueError(f"categories: min_ects add up to {parts:g}, not total_ects {total:g}")
    return Curriculum(
        programme_code=_str(d["programme_code"], "programme_code"),
        name=_str(d["name"], "name"),
        level=_str(d["level"], "level"),
        total_ects=total,
        intake_from=_term(d["intake_from"], "intake_from"),
        source_url=_str(d["source_url"], "source_url"),
        spec_url=_str(d["spec_url"], "spec_url"),
        checked_on=checked_on,
        categories=tuple(categories),
        notes_untrusted=tuple(_str(x, "notes_untrusted[]") for x in notes),
        bsc_cap_ects=_num(d.get("bsc_cap_ects", 10.0), "bsc_cap_ects"),
    )


# --- evaluate -------------------------------------------------------------------------------


def _counted(
    plan: Plan, view: CatalogueView, intake: Term, not_counted: list[str]
) -> list[PlanItem]:
    """Rule 1: the items that count, one per code, the first of each point-locked pair."""
    live = [i for i in plan.items if i.start_term >= intake and i.status is not Status.FAILED]
    kept: dict[str, PlanItem] = {}
    for i in sorted(live, key=lambda i: i.status is not Status.PASSED):  # stable: plan order
        if i.code in kept:
            not_counted.append(i.item_id)
        else:
            kept[i.code] = i
    counted: list[PlanItem] = []
    for i in kept.values():
        info = view.get(i.code)
        locked = info is not None and any(
            c.code in info.point_locks or i.code in view[c.code].point_locks for c in counted
        )
        if info is None or info.ects is None or locked:
            not_counted.append(i.item_id)
        else:
            counted.append(i)
    return counted


def evaluate(
    plan: Plan, view: CatalogueView, cur: Curriculum, intake: Term | None = None
) -> Progress:
    """Progress of ``plan`` against ``cur`` for ``intake`` (default: the intake of the plan's
    earliest item, or the curriculum's first intake for an empty plan)."""
    if intake is None:
        first = min((i.start_term for i in plan.items), default=None)
        intake = intake_of(first) if first else cur.intake_from
    not_counted: list[str] = []
    counted = _counted(plan, view, intake, not_counted)

    groups = [
        (c.kind, g)
        for c in cur.categories
        if c.kind is not CategoryKind.THESIS
        for g in c.groups_for(intake)
    ]
    codes = [g.codes_for(intake) for _, g in groups]
    planned = [0.0] * len(groups)
    passed = [0.0] * len(groups)
    courses: list[list[str]] = [[] for _ in groups]

    def needs(k: int) -> bool:
        g = groups[k][1]
        return (g.min_ects is not None and planned[k] < g.min_ects - _EPS) or (
            g.min_courses is not None and len(courses[k]) < g.min_courses
        )

    def room(k: int) -> float:
        g = groups[k][1]
        return float("inf") if g.max_ects is None else g.max_ects - planned[k]

    eligible = {i.code: [k for k in range(len(groups)) if i.code in codes[k]] for i in counted}
    order = sorted(
        counted, key=lambda i: (len(eligible[i.code]), i.status is not Status.PASSED, i.code)
    )
    elective = [0.0, 0.0]  # planned, passed
    bsc_used = 0.0
    issues: list[Issue] = []
    item_category: list[tuple[str, CategoryKind]] = []
    for i in order:
        ects = view[i.code].ects or 0.0
        is_passed = i.status is Status.PASSED
        share: dict[CategoryKind, float] = defaultdict(float)
        left = ects
        ks = eligible[i.code]
        for k in [k for k in ks if needs(k)] + [k for k in ks if not needs(k)]:
            put = min(left, room(k))
            if put <= _EPS:
                continue
            planned[k] += put
            passed[k] += put if is_passed else 0.0
            courses[k].append(i.code)
            share[groups[k][0]] += put
            left -= put
            if left <= _EPS:
                break
        if not ks:  # rule 5: an elective by level
            levels = set(view[i.code].levels)
            if levels == {"BEng"}:
                not_counted.append(i.item_id)
                issues.append(
                    Issue(
                        "beng_not_allowed",
                        Severity.WARNING,
                        i.item_id,
                        f"{i.code} is a BEng course: it does not count in an MSc programme.",
                        codes=(i.code,),
                    )
                )
                continue
            if "BSc" in levels and "MSc" not in levels:
                if bsc_used + ects > cur.bsc_cap_ects + _EPS:
                    not_counted.append(i.item_id)
                    issues.append(
                        Issue(
                            "bsc_elective_cap",
                            Severity.WARNING,
                            i.item_id,
                            f"{i.code} is a BSc course and at most {cur.bsc_cap_ects:g} ECTS of "
                            "BSc courses count as electives, so it does not count.",
                            codes=(i.code,),
                            ects=ects,
                            target=cur.bsc_cap_ects,
                        )
                    )
                    continue
                bsc_used += ects
        if left > _EPS:
            elective[0] += left
            elective[1] += left if is_passed else 0.0
            share[CategoryKind.ELECTIVE] += left
        item_category.append(
            (
                i.item_id,
                max(
                    share, key=lambda c: (share[c], -_ORDER.index(c)), default=CategoryKind.ELECTIVE
                ),
            )
        )

    by_kind = {c.kind: c for c in cur.categories}
    thesis = plan.extras.thesis
    thesis_ects = thesis.ects if thesis and thesis.start_term >= intake else 0.0
    thesis_min = by_kind[CategoryKind.THESIS].min_ects
    elective[0] += max(thesis_ects - thesis_min, 0.0)  # rule 6
    progress: dict[CategoryKind, CategoryProgress] = {}
    for kind in (CategoryKind.FOUNDATION, CategoryKind.PROGRAMME, CategoryKind.ELECTIVE):
        cat = by_kind[kind]
        mine = [k for k, (kk, _) in enumerate(groups) if kk is kind]
        total, done = sum(planned[k] for k in mine), sum(passed[k] for k in mine)
        if kind is CategoryKind.ELECTIVE:
            total, done = total + elective[0], done + elective[1]
        else:  # rule 4: the surplus goes to electives
            elective[0] += max(total - cat.min_ects, 0.0)
            elective[1] += max(done - cat.min_ects, 0.0)
            total, done = min(total, cat.min_ects), min(done, cat.min_ects)
        progress[kind] = CategoryProgress(
            kind,
            cat.min_ects,
            round(total, 2),
            round(done, 2),
            tuple(
                _group_progress(groups[k][1], codes[k], planned[k], passed[k], courses[k])
                for k in mine
            ),
        )
    progress[CategoryKind.THESIS] = CategoryProgress(
        CategoryKind.THESIS, thesis_min, min(thesis_ects, thesis_min), 0.0, ()
    )

    index = {i.item_id: n for n, i in enumerate(plan.items)}
    return Progress(
        cur.programme_code,
        intake,
        tuple(progress[k] for k in _ORDER),
        tuple(sorted(item_category, key=lambda x: index[x[0]])),
        tuple(sorted(not_counted, key=index.__getitem__)),
        tuple(sorted(issues, key=lambda s: index[s.item_id])),  # type: ignore[index]  # every issue here is on an item
        cur.notes_untrusted,
    )


def thesis_issue(
    plan: Plan, view: CatalogueView, start: Term | None = None, not_counted: Collection[str] = ()
) -> Issue | None:
    """``thesis_too_early``: more than ``MAX_OPEN_ECTS`` besides the thesis would still be open when
    it starts. Counts every course that is not failed and ends before the thesis, once per code,
    from the intake of ``start`` on (bachelor courses kept in the plan are not part of the MSc), and
    without the items in ``not_counted`` (``Progress.not_counted`` of a covered programme). A
    warning: the student can apply for an exemption."""
    thesis = plan.extras.thesis
    if thesis is None:
        return None
    intake = intake_of(start) if start else None
    done = {
        i.code: view[i.code].ects or 0.0
        for i in plan.items
        if i.code in view
        and i.status is not Status.FAILED
        and i.item_id not in not_counted
        and (intake is None or i.start_term >= intake)
        and item_terms(i, view[i.code])[-1] < thesis.start_term
    }
    still_open = MSC_ECTS - thesis.ects - sum(done.values())
    if still_open <= MAX_OPEN_ECTS + _EPS:
        return None
    return Issue(
        "thesis_too_early",
        Severity.WARNING,
        None,
        f"The master's thesis starts in {thesis.start_term} with {still_open:g} ECTS of courses "
        f"still open; at most {MAX_OPEN_ECTS:g} may be. The student can apply for an exemption.",
        term=str(thesis.start_term),
        ects=round(still_open, 2),
        target=MAX_OPEN_ECTS,
    )


def _group_progress(
    g: Group, codes: tuple[str, ...], planned: float, passed: float, courses: list[str]
) -> GroupProgress:
    met = (g.min_ects is None or planned >= g.min_ects - _EPS) and (
        g.min_courses is None or len(courses) >= g.min_courses
    )
    return GroupProgress(
        g.id,
        g.label,
        codes,
        g.min_ects,
        g.max_ects,
        g.min_courses,
        round(planned, 2),
        round(passed, 2),
        tuple(courses),
        met,
    )
