"""MSc programme rules (CAT-16, PLAN-13, ADR-014): parsing, intake and the greedy progress."""

import copy
import random
from itertools import product
from typing import Any

import pytest

from dtuca.domain.curriculum import (
    CategoryKind,
    Curriculum,
    Progress,
    covers,
    curriculum_from_dict,
    evaluate,
    intake_of,
)
from dtuca.domain.plan import CatalogueView, CourseInfo, Plan, PlanItem, Status
from dtuca.domain.terms import Period, Term, parse_term

F, P, E, T = (CategoryKind.FOUNDATION, CategoryKind.PROGRAMME, CategoryKind.ELECTIVE,
              CategoryKind.THESIS)  # fmt: skip
CORE = ["02101", "02102", "02103", "02104", "02105", "02106"]
REST = [*CORE, "02266", "02201", "02202", "02203", "02204", "02205", "02206", "02207"]

CSE: dict[str, Any] = {
    "programme_code": "msc-computer-science-and-engineering",
    "name": "Computer Science and Engineering",
    "level": "MSc",
    "total_ects": 120,
    "intake_from": "2024-autumn",
    "source_url": "https://www.dtu.dk/curriculum",
    "spec_url": "https://student.dtu.dk/spec",
    "checked_on": "2026-12-14",
    "notes_untrusted": ["38401 is for advanced innovation competences"],
    "categories": [
        {
            "kind": "foundation",
            "min_ects": 10,
            "groups": [
                {
                    "id": "sustainability",
                    "label": "Sustainability",
                    "codes": ["12100", "12101", "12105", "12106"],
                    "max_ects": 5,
                    "min_courses": 1,
                },
                {
                    "id": "innovation",
                    "label": "Innovation",
                    "codes": ["38400", "38402", "38404"],
                    "also_before": {"2026-autumn": ["42500"]},
                    "max_ects": 5,
                    "min_courses": 1,
                },
            ],
        },
        {
            "kind": "programme",
            "min_ects": 50,
            "groups": [
                {
                    "id": "inno2",
                    "label": "Innovation II",
                    "codes": ["02266", "38102", "38103"],
                    "min_ects": 5,
                    "max_ects": 5,
                },
                {"id": "core", "label": "Core", "codes": CORE, "min_courses": 2},
                {"id": "rest", "label": "Rest", "codes": REST},
            ],
        },
        {"kind": "elective", "min_ects": 30},
        {"kind": "thesis", "min_ects": 30},
    ],
}


def cse() -> Curriculum:
    return curriculum_from_dict(CSE)


def info(
    code: str, ects: float | None = 5.0, levels: tuple[str, ...] = ("MSc",), **kw: Any
) -> CourseInfo:
    return CourseInfo(code, ects=ects, levels=levels, **kw)


VIEW: CatalogueView = {
    **{c: info(c) for c in [*REST, "12105", "12106", "38400", "38402", "38404", "38102", "42500"]},
    "12100": info("12100", point_locks=("12101",)),
    "12101": info("12101", point_locks=("12100",)),
    "38103": info("38103", 10.0),
    "01001": info("01001", levels=("BSc",)),
    "01002": info("01002", levels=("BSc",)),
    "01003": info("01003", levels=("BSc",)),
    "01004": info("01004", levels=("BSc", "MSc")),
    "01005": info("01005", levels=("BEng",)),
    "01006": info("01006", levels=("PhD",)),
    "01007": info("01007", levels=()),
    "01008": info("01008", ects=None),
    "02999": info("02999", 20.0),
}


def item(
    item_id: str, code: str, term: str = "2025-autumn", status: Status = Status.PLANNED
) -> PlanItem:
    t = parse_term(term)
    assert t
    return PlanItem(item_id, code, t, status=status)


def run(
    *items: PlanItem, intake: str | None = "2025-autumn", cur: Curriculum | None = None
) -> Progress:
    return evaluate(Plan(items), VIEW, cur or cse(), parse_term(intake) if intake else None)


def cat(p: Progress, kind: CategoryKind) -> tuple[float, float]:
    c = next(c for c in p.categories if c.kind is kind)
    return c.planned_ects, c.passed_ects


def group(p: Progress, gid: str) -> tuple[float, tuple[str, ...], bool]:
    g = next(g for c in p.categories for g in c.groups if g.id == gid)
    return g.planned_ects, g.courses, g.met


# --- intake ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("term", "intake"),
    [
        ("2025-autumn", "2025-autumn"),
        ("2026-jan", "2025-autumn"),
        ("2026-spring", "2026-spring"),
        ("2026-jun", "2026-spring"),
        ("2026-jul", "2026-spring"),
        ("2026-aug", "2026-spring"),
    ],
)
def test_intake_follows_the_semester_rule(term: str, intake: str) -> None:
    t = parse_term(term)
    assert t and str(intake_of(t)) == intake


def test_covers_intakes_from_the_first_one() -> None:
    assert covers(cse(), Term(2024, Period.AUTUMN))
    assert not covers(cse(), Term(2024, Period.SPRING))


def test_the_default_intake_is_the_earliest_items() -> None:
    p = run(item("a", "02101", "2026-spring"), item("b", "02102", "2026-jan"), intake=None)
    assert p.intake == Term(2025, Period.AUTUMN)
    assert run(intake=None).intake == cse().intake_from


# --- evaluate: the CSE cases ----------------------------------------------------------------


def test_an_empty_plan_has_every_category_in_order_and_nothing_met() -> None:
    p = run()
    assert [c.kind for c in p.categories] == [F, P, E, T]
    assert [c.required_ects for c in p.categories] == [10, 50, 30, 30]
    assert not any(g.met for c in p.categories for g in c.groups if g.id != "rest")
    assert p.notes_untrusted == ("38401 is for advanced innovation competences",)


def test_38103_puts_5_ects_in_innovation_ii_and_5_in_electives() -> None:
    p = run(item("a", "38103"))
    assert group(p, "inno2") == (5.0, ("38103",), True)
    assert cat(p, P) == (5.0, 0.0) and cat(p, E) == (5.0, 0.0)
    assert p.item_category == (("a", P),)


def test_fewest_eligible_groups_first_puts_38102_in_inno2_and_02266_in_the_rest() -> None:
    p = run(item("a", "02266"), item("b", "38102"))
    assert group(p, "inno2") == (5.0, ("38102",), True)
    assert group(p, "rest") == (5.0, ("02266",), True)
    assert cat(p, P) == (10.0, 0.0)


def test_core_two_of_six_overlapping_the_rest_list() -> None:
    p = run(item("a", "02201"), item("b", "02101"), item("c", "02102"), item("d", "02103"))
    assert group(p, "core") == (15.0, ("02101", "02102", "02103"), True)
    assert group(p, "rest")[1] == ("02201",)
    assert cat(p, P) == (20.0, 0.0)
    assert run(item("a", "02101")).categories[1].groups[1].met is False  # 1 of 2


def test_two_courses_of_the_12100_series_count_once() -> None:
    p = run(item("a", "12100"), item("b", "12101"), item("c", "12105"))
    assert group(p, "sustainability") == (5.0, ("12100",), True)
    assert p.not_counted == ("b",)
    assert dict(p.item_category) == {"a": F, "c": E}  # 12105 overflows the one-of group


def test_bsc_courses_count_as_electives_up_to_the_cap() -> None:
    p = run(item("a", "01001"), item("b", "01002"), item("c", "01003"), item("d", "01004"))
    assert cat(p, E) == (15.0, 0.0)  # 01001, 01002 and the BSc+MSc 01004
    assert p.not_counted == ("c",)
    assert [(i.code, i.item_id, i.severity.value) for i in p.issues] == [
        ("bsc_elective_cap", "c", "warning")
    ]


def test_beng_only_courses_do_not_count_phd_and_unknown_levels_do() -> None:
    p = run(item("a", "01005"), item("b", "01006"), item("c", "01007"))
    assert p.not_counted == ("a",)
    assert [i.code for i in p.issues] == ["beng_not_allowed"]
    assert cat(p, E) == (10.0, 0.0)


def test_also_before_codes_count_for_older_intakes_only() -> None:
    old = run(item("a", "42500"), intake="2025-autumn")
    assert group(old, "innovation") == (5.0, ("42500",), True)
    new = run(item("a", "42500", "2026-autumn"), intake="2026-autumn")
    assert group(new, "innovation")[1] == () and cat(new, E) == (5.0, 0.0)
    assert "42500" not in new.categories[0].groups[1].codes


def test_a_group_without_a_course_for_the_intake_is_left_out() -> None:
    """PLAN-13: a list for older intakes only is no rule for a newer one."""
    raw = copy.deepcopy(CSE)
    older = {
        "id": "older",
        "label": "Older",
        "codes": [],
        "also_before": {"2025-autumn": ["02239"]},
    }
    raw["categories"][1]["groups"].append(older)
    cur = curriculum_from_dict(raw)

    def ids(intake: str) -> list[str]:
        return [g.id for g in run(intake=intake, cur=cur).categories[1].groups]

    assert ids("2024-autumn") == ["inno2", "core", "rest", "older"]
    assert ids("2025-autumn") == ["inno2", "core", "rest"]


def test_items_before_the_intake_and_failed_items_are_ignored() -> None:
    p = run(item("a", "02101", "2024-autumn"), item("b", "02102", status=Status.FAILED))
    assert p.item_category == () and p.not_counted == ()
    assert cat(p, P) == (0.0, 0.0)


def test_a_retake_counts_once_and_a_duplicate_keeps_the_passed_copy() -> None:
    p = run(
        item("a", "02101", status=Status.FAILED),
        item("b", "02101", "2026-spring", status=Status.PASSED),
        item("c", "02102"),
        item("d", "02102", "2026-spring", status=Status.PASSED),
    )
    assert group(p, "core") == (10.0, ("02101", "02102"), True)
    assert cat(p, P) == (10.0, 10.0)
    assert p.not_counted == ("c",)
    assert dict(p.item_category) == {"b": P, "d": P}


def test_unknown_codes_and_missing_ects_are_not_counted() -> None:
    p = run(item("a", "99999"), item("b", "01008"))
    assert p.not_counted == ("a", "b") and p.item_category == ()


def test_a_categorys_surplus_goes_to_electives() -> None:
    items = [item(c, c, status=Status.PASSED) for c in REST] + [item("big", "02999")]
    p = run(*items)
    # 14 courses x 5 + 20 = 90 ECTS of programme courses: 50 count there, 40 are electives
    assert cat(p, P) == (50.0, 50.0)
    assert cat(p, E) == (40.0, 20.0)
    assert cat(p, T) == (0.0, 0.0)


def test_a_course_above_a_groups_max_spills_into_the_next_eligible_group() -> None:
    data = copy.deepcopy(CSE)
    data["categories"][1]["groups"] = [
        {"id": "capped", "label": "Capped", "codes": ["38103"], "max_ects": 5},
        {"id": "open", "label": "Open", "codes": ["38103"]},
    ]
    p = run(item("a", "38103"), cur=curriculum_from_dict(data))
    assert group(p, "capped") == (5.0, ("38103",), True)
    assert group(p, "open") == (5.0, ("38103",), True)
    assert cat(p, P) == (10.0, 0.0) and cat(p, E) == (0.0, 0.0)
    assert p.item_category == (("a", P),)


def test_met_counts_planned_not_only_passed_ects() -> None:
    p = run(item("a", "38102"))
    assert group(p, "inno2") == (5.0, ("38102",), True)
    assert cat(p, P) == (5.0, 0.0)


# --- curriculum_from_dict -------------------------------------------------------------------


def test_a_valid_file_parses() -> None:
    cur = cse()
    inno = cur.categories[0].groups[1]
    assert inno.also_before == ((Term(2026, Period.AUTUMN), ("42500",)),)
    assert inno.codes_for(Term(2025, Period.AUTUMN)) == ("38400", "38402", "38404", "42500")
    assert cur.bsc_cap_ects == 10.0 and cur.intake_from == Term(2024, Period.AUTUMN)


def _mutate(path: list[Any], value: Any) -> dict[str, Any]:
    data = copy.deepcopy(CSE)
    target: Any = data
    for key in path[:-1]:
        target = target[key]
    if value is _DELETE:
        del target[path[-1]]
    else:
        target[path[-1]] = value
    return data


_DELETE = object()
_G = ["categories", 0, "groups", 0]


@pytest.mark.parametrize(
    ("path", "value", "message"),
    [
        (["extra"], 1, "unknown keys"),
        (["name"], _DELETE, "missing keys"),
        (["intake_from"], "2025-fall", "expected a term"),
        (["checked_on"], "14/12/2026", "ISO date"),
        (["total_ects"], "120", "number"),
        (["total_ects"], True, "number"),
        (["categories", 0, "kind"], "core", "unknown kind"),
        (["categories", 1, "kind"], "foundation", "exactly once"),
        (["categories", 0, "colour"], "green", "unknown keys"),
        (["categories"], {}, "expected a list"),
        ([*_G, "codes"], ["12100", 12101], "course codes"),
        ([*_G, "codes"], "12100", "course codes"),
        ([*_G, "id"], "innovation", "duplicate group ids"),
        ([*_G, "also_before"], {"autumn-2026": ["42500"]}, "expected a term"),
        ([*_G, "also_before"], ["42500"], "also_before"),
        ([*_G, "min_courses"], 1.5, "min_courses"),
        ([*_G, "min_ects"], 10, "min_ects is above max_ects"),
        ([*_G, "max_ects"], -5, "number >= 0"),
        ([*_G, "rule_text_untrusted"], "", "non-empty string"),
        ([*_G, "weight"], 1, "unknown keys"),
        (["notes_untrusted"], "check yourself", "list of strings"),
        (["notes_untrusted"], [1], "non-empty string"),
        (["total_ects"], 90, "add up to 120, not total_ects 90"),
    ],
)
def test_bad_files_are_rejected_with_a_clear_message(
    path: list[Any], value: Any, message: str
) -> None:
    with pytest.raises(ValueError, match=message):
        curriculum_from_dict(_mutate(path, value))


def test_a_non_object_is_rejected() -> None:
    with pytest.raises(ValueError, match="expected an object"):
        curriculum_from_dict([])  # type: ignore[arg-type]


# --- property: greedy against brute force -----------------------------------------------------
#
# Shape of most real files: groups with a requirement are nested or disjoint (narrower first) and
# can be met from their own list; a "rest of the list" group without a requirement may overlap
# anything. With groups that overlap without nesting, declared order can lose, so every file is
# also checked against an exact solver (tests/catalogue/test_curricula.py).

_SHAPES: list[dict[str, int]] = [
    {"min_courses": 1, "max_ects": 5},  # one of
    {"min_ects": 5, "max_ects": 5},  # 5 ECTS of
    {"min_courses": 2},  # 2 of
    {"min_ects": 10},
]
_POOL = [f"0{n}000" for n in range(1, 7)]


def _random_case(rng: random.Random) -> tuple[Curriculum, list[str]]:
    sets: list[list[str]] = []
    for _ in range(rng.randint(1, 3)):
        free = [c for c in _POOL if not any(c in s for s in sets)]
        if sets and (rng.random() < 0.5 or not free):
            parent = rng.choice(sets)  # nested in an earlier group (siblings may overlap: skip)
            sets.append(rng.sample(parent, rng.randint(1, len(parent))))
        else:
            sets.append(rng.sample(free, rng.randint(1, min(3, len(free)))))
    if not all(
        set(a) <= set(b) or set(b) <= set(a) or not set(a) & set(b) for a in sets for b in sets
    ):
        return _random_case(rng)
    sets.sort(key=len)
    groups = [
        {"id": f"g{k}", "label": "G", "codes": s, **rng.choice([x for x in _SHAPES if _fits(x, s)])}
        for k, s in enumerate(sets)
    ]
    if rng.random() < 0.5:
        groups.append(
            {"id": "rest", "label": "Rest", "codes": rng.sample(_POOL, rng.randint(1, 6))}
        )
    data = {**copy.deepcopy(CSE), "total_ects": 260}  # big categories: no cap in the way
    data["categories"] = [
        {"kind": "foundation", "min_ects": 100, "groups": groups[:1]},
        {"kind": "programme", "min_ects": 100, "groups": groups[1:]},
        {"kind": "elective", "min_ects": 30},
        {"kind": "thesis", "min_ects": 30},
    ]
    return curriculum_from_dict(data), rng.sample(_POOL, rng.randint(1, 6))


def _fits(shape: dict[str, int], codes: list[str]) -> bool:
    return shape.get("min_courses", 0) <= len(codes) and shape.get("min_ects", 0) <= 5 * len(codes)


def _best(cur: Curriculum, codes: list[str], intake: Term) -> tuple[bool, float]:
    """Can every group be met, and the most ECTS in groups, over every whole-course assignment
    (5 ECTS each; ECTS above a group's max are electives)."""
    groups = [g for c in cur.categories for g in c.groups]
    choices = [[None, *(g for g in groups if code in g.codes_for(intake))] for code in codes]
    all_met, best = False, 0.0
    for pick in product(*choices):
        met, ects = True, 0.0
        for g in groups:
            n = sum(1 for x in pick if x is g)
            got = min(5.0 * n, g.max_ects if g.max_ects is not None else 1e9)
            n = min(n, int(got // 5))  # a course that adds nothing is not in the group
            ects += got
            met &= (g.min_ects is None or got >= g.min_ects) and (
                g.min_courses is None or n >= g.min_courses
            )
        all_met, best = all_met or met, max(best, ects)
    return all_met, best


def test_greedy_meets_every_group_when_brute_force_can_and_places_as_many_ects() -> None:
    rng = random.Random(14)  # noqa: S311 - a seeded test, not crypto
    intake = Term(2025, Period.AUTUMN)
    view = {c: info(c) for c in _POOL}
    for _ in range(400):
        cur, codes = _random_case(rng)
        p = evaluate(Plan(tuple(item(c, c) for c in codes)), view, cur, intake)
        groups = [g for c in p.categories for g in c.groups]
        all_met, best = _best(cur, codes, intake)
        assert all(g.met for g in groups) or not all_met, (cur.categories, codes)
        assert sum(g.planned_ects for g in groups) == best, (cur.categories, codes)


def test_declared_order_can_lose_when_groups_overlap_without_nesting() -> None:
    """Documents the limit the property test excludes: 01000 fills the 2-of group first, so the
    one-of group that only 01000 could meet stays unmet (an assignment meeting it exists)."""
    data = copy.deepcopy(CSE)
    data["categories"][1]["groups"] = [
        {"id": "two", "label": "2 of", "codes": ["01000", "03000"], "min_courses": 2},
        {
            "id": "one",
            "label": "1 of",
            "codes": ["01000", "05000"],
            "min_courses": 1,
            "max_ects": 5,
        },
    ]
    cur = curriculum_from_dict(data)
    p = evaluate(
        Plan((item("a", "01000"),)), {"01000": info("01000")}, cur, Term(2025, Period.AUTUMN)
    )
    assert [(g.id, g.met) for g in p.categories[1].groups] == [("two", False), ("one", False)]
