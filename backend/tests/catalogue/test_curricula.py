"""The shipped programme rule files (CAT-16, ADR-014): they parse, suit the greedy assignment,
hide a programme the release cannot answer for, and count a real plan."""

import logging
import random
from math import ceil

import pytest

from catalogue.factories import offering, snapshot
from dtuca.catalogue import curricula
from dtuca.catalogue.curricula import curriculum_codes, load_curricula, missing_codes, served
from dtuca.domain.curriculum import CategoryKind, evaluate
from dtuca.domain.plan import CourseInfo, Plan, PlanItem, Status
from dtuca.domain.terms import parse_term

CSE = "msc-computer-science-and-engineering"


def test_every_shipped_file_parses_and_is_named_after_its_programme() -> None:
    files = sorted(p.stem for p in curricula.CURRICULA_DIR.glob("*.json"))
    assert files and sorted(load_curricula()) == files  # a bad file raises here: the CI check


def _can_meet_all(asked: list[tuple[frozenset[str], int]], plan: list[str]) -> bool:
    """The exact answer (matching): does every group get as many courses as it asks for, with each
    course of the plan used once?"""
    seats = [codes for codes, n in asked for _ in range(n)]
    taken: dict[str, int] = {}

    def fill(seat: int, seen: set[str]) -> bool:
        for c in plan:
            if c in seats[seat] and c not in seen:
                seen.add(c)
                if c not in taken or fill(taken[c], seen):
                    taken[c] = seat
                    return True
        return False

    return all(fill(k, set()) for k in range(len(seats)))


@pytest.mark.parametrize("code", sorted(load_curricula()))
def test_every_group_is_met_when_there_is_a_way(code: str) -> None:
    """The greedy assignment against the exact one, for plans that hold just about enough: a course
    that two groups ask for must not fill the wrong one."""
    cur, rng = load_curricula()[code], random.Random(code)  # noqa: S311 - a seeded test, not crypto
    newest = parse_term("2026-autumn")
    assert newest
    outcomes = set()
    for intake in {cur.intake_from, newest}:
        groups = [g for cat in cur.categories for g in cat.groups_for(intake)]
        asking = [g for g in groups if g.min_ects or g.min_courses]
        ects = dict.fromkeys(curriculum_codes(cur), 5.0)
        for g in asking:  # mandatory courses above 5 ECTS: the group asks for more than 5 each
            each = (g.min_ects or 0) / len(g.codes_for(intake))
            ects |= {c: each for c in g.codes_for(intake) if each > 5}
        asked = []
        for g in asking:
            codes = g.codes_for(intake)
            size = min(ects[c] for c in codes)
            asked.append(
                (frozenset(codes), max(g.min_courses or 0, ceil((g.min_ects or 0) / size)))
            )
        info = {c: CourseInfo(c, ects=n, levels=("MSc",)) for c, n in ects.items()}
        for _ in range(150):
            plan = sorted({c for codes, n in asked for c in rng.sample(sorted(codes), n)})
            items = tuple(PlanItem(c, c, intake) for c in plan)
            progress = evaluate(Plan(items), info, cur, intake=intake)
            met = all(g.met for cat in progress.categories for g in cat.groups)
            assert met == _can_meet_all(asked, plan), (str(intake), plan)
            outcomes.add(met)
    assert True in outcomes  # else the test says nothing about this file


def test_a_programme_with_a_code_missing_from_the_release_is_hidden(
    caplog: pytest.LogCaptureFixture,
) -> None:
    cur = load_curricula()[CSE]
    full = snapshot(*(offering(c) for c in curriculum_codes(cur)), release_id=1)
    assert list(served(full)) == [CSE]
    gap = sorted(curriculum_codes(cur))[0]
    partial = snapshot(*(offering(c) for c in curriculum_codes(cur) - {gap}), release_id=2)
    with caplog.at_level(logging.WARNING, logger=curricula.log.name):
        assert served(partial) == {}
    assert gap in caplog.text and missing_codes(cur, partial.all_codes) == [gap]


def test_golden_cse_plan_september_2025_intake() -> None:
    cur = load_curricula()[CSE]
    t = parse_term("2025-autumn")
    assert t
    bsc = "01005"
    info = {
        c: CourseInfo(c, ects=10.0 if c == "38103" else 5.0, levels=("MSc",))
        for c in curriculum_codes(cur)
    } | {bsc: CourseInfo(bsc, ects=5.0, levels=("BSc",))}
    wanted = [  # (code, status, term)
        ("12100", Status.PASSED, "2025-autumn"),
        ("38400", Status.PASSED, "2025-autumn"),
        ("02266", Status.PLANNED, "2026-autumn"),
        ("38103", Status.PLANNED, "2026-autumn"),
        ("02242", Status.PASSED, "2025-autumn"),
        ("02249", Status.PLANNED, "2026-spring"),
        ("02270", Status.PLANNED, "2026-spring"),
        *(
            (c, Status.PLANNED, "2026-autumn")
            for c in ("02201", "02205", "02207", "02209", "02211")
        ),
        (bsc, Status.PLANNED, "2026-spring"),
        ("02214", Status.FAILED, "2025-autumn"),
        ("02214", Status.PLANNED, "2026-spring"),  # the retake
    ]
    items = tuple(
        PlanItem(f"i{n}", c, parse_term(term) or t, status=s)
        for n, (c, s, term) in enumerate(wanted)
    )
    p = evaluate(Plan(items), info, cur, intake=t)
    by_kind = {c.kind: c for c in p.categories}
    foundation, programme = by_kind[CategoryKind.FOUNDATION], by_kind[CategoryKind.PROGRAMME]
    assert (foundation.planned_ects, foundation.passed_ects) == (10, 10)
    assert programme.planned_ects == 50 and programme.passed_ects == 5  # capped; 02242 is passed
    groups = {g.id: g for c in p.categories for g in c.groups}
    assert groups["innovation-ii"].courses == ("38103",)
    assert groups["innovation-ii"].planned_ects == 5  # 38103 is 10: 5 here, 5 elective
    assert "02266" in groups["programme-specific"].courses
    # the failed attempt counts nowhere, its retake once
    assert sum("02214" in g.courses for g in groups.values()) == 1
    by_item = dict(p.item_category)
    assert "i13" not in by_item and by_item["i14"] is CategoryKind.PROGRAMME  # i13 is the failure
    elective = by_kind[CategoryKind.ELECTIVE]
    assert elective.planned_ects == 5 + 5 + 5  # 38103's other half, programme surplus, BSc course
    assert p.issues == () and p.not_counted == ()


def test_golden_ee_plan_cascades_core_1_into_core_2_and_avanc() -> None:
    """EE's groups nest (INNO, CORE 1 < CORE 2 < AVANC): a CORE 1 course fills CORE 1 first,
    then CORE 2, then AVANC, without an ``includes`` field."""
    cur = load_curricula()["msc-electrical-engineering"]
    t = parse_term("2025-autumn")
    assert t
    ten = {"34652", "34745", "46700"}
    info = {
        c: CourseInfo(c, ects=10.0 if c in ten else 5.0, levels=("MSc",))
        for c in curriculum_codes(cur)
    }
    codes = [
        "12100",
        "38400",
        "34848",
        "34652",
        "34745",
        "46700",
        "34653",
        "34654",
        "02203",
        "34753",
    ]
    items = tuple(PlanItem(f"i{n}", c, t, status=Status.PLANNED) for n, c in enumerate(codes))
    p = evaluate(Plan(items), info, cur, intake=t)
    groups = {g.id: g for c in p.categories for g in c.groups}
    assert groups["inno"].courses == ("34848",)
    assert groups["core-1"].courses == ("34652",)
    assert set(groups["core-2"].courses) == {"34653", "34654", "34745"}
    assert set(groups["avanc"].courses) == {"02203", "34753", "46700"}
    assert all(g.met for g in groups.values())
    by_kind = {c.kind: c for c in p.categories}
    assert by_kind[CategoryKind.PROGRAMME].planned_ects == 50  # 55 assigned, capped
    assert by_kind[CategoryKind.ELECTIVE].planned_ects == 5
    assert p.issues == () and p.not_counted == ()
