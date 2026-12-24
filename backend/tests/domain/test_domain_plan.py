"""Plan validation (PLAN-05, PLAN-12): every check, its fix_ops and the edge cases."""

import pytest

from dtuca.domain.plan import (
    CatalogueView,
    CourseInfo,
    FixOp,
    Issue,
    Plan,
    PlanItem,
    PlanReport,
    Severity,
    Status,
    validate,
)
from dtuca.domain.prereqs import PrereqGroup, PrereqKind
from dtuca.domain.terms import Period, parse_term

A, S, JAN, JUN, JUL = Period.AUTUMN, Period.SPRING, Period.JAN, Period.JUN, Period.JUL
MANDATORY, RECOMMENDED = PrereqKind.MANDATORY, PrereqKind.RECOMMENDED


def info(
    code: str, *, ects: float | None = 5.0, offered: tuple[Period, ...] = (A, S), **kw: object
) -> CourseInfo:
    return CourseInfo(code, ects=ects, offered_periods=offered, **kw)  # type: ignore[arg-type]


def item(
    item_id: str, code: str, term: str, span: int = 1, status: Status = Status.PLANNED
) -> PlanItem:
    t = parse_term(term)
    assert t
    return PlanItem(item_id, code, t, span, status)


def view(*courses: CourseInfo) -> CatalogueView:
    return {c.code: c for c in courses}


def run(
    items: list[PlanItem],
    v: CatalogueView,
    target: float = 30.0,
    groups: dict[str, list[str]] | None = None,
    earliest: str | None = None,
) -> PlanReport:
    return validate(
        Plan(tuple(items), target), v, groups, parse_term(earliest) if earliest else None
    )


def kinds(report: PlanReport, *, skip_info: bool = True) -> list[tuple[str, str | None]]:
    return [
        (i.code, i.item_id)
        for i in report.issues
        if not (skip_info and i.severity is Severity.INFO)
    ]


def only(report: PlanReport, code: str) -> Issue:
    found = [i for i in report.issues if i.code == code]
    assert len(found) == 1, report.issues
    return found[0]


def update(item_id: str, term: str) -> FixOp:
    return FixOp("update", item_id=item_id, start_term=term)


# --- schedule clash --------------------------------------------------------------------------


def test_same_slot_same_term_clashes_and_the_fix_moves_the_later_item() -> None:
    v = view(
        info("01001", offered=(A,), slots=("E1A",), ects=15),
        info("01002", offered=(A,), slots=("E1A",), ects=15),
    )
    report = run([item("a", "01001", "2027-autumn"), item("b", "01002", "2027-autumn")], v)
    issue = only(report, "schedule_clash")
    assert (issue.item_id, issue.related_item_ids, issue.severity) == ("b", ("a",), Severity.ERROR)
    assert "slot 1A (Mon 8-12) in 2027-autumn" in issue.message
    assert issue.fix_ops == (update("b", "2028-autumn"),)  # nearest term where it is offered


def test_different_slots_and_different_terms_do_not_clash() -> None:
    v = view(info("01001", slots=("E1A",)), info("01002", slots=("E1B",)))
    report = run([item("a", "01001", "2027-autumn"), item("b", "01002", "2027-autumn")], v, 10)
    assert "schedule_clash" not in {i.code for i in report.issues}
    same = view(info("01001", slots=("E1A", "F1A")), info("01002", slots=("E1A", "F1A")))
    later = run([item("a", "01001", "2027-autumn"), item("b", "01002", "2028-spring")], same, 5)
    assert "schedule_clash" not in {i.code for i in later.issues}


def test_the_slot_of_the_matching_season_is_the_one_that_counts() -> None:
    # E2A and F2A are the same hours, so a course listing both seasons must not clash with one
    # whose slots are E3A / F2A just because the letters were mixed up.
    v = view(
        info("01001", slots=("E2A", "F3A")),
        info("01002", slots=("E3A", "F2A")),
        info(
            "01003", slots=("E2B",)
        ),  # only an autumn slot, placed in spring: its hours still count
        info("01004", slots=("F2B",)),
    )
    for term in ("2027-autumn", "2028-spring"):
        report = run([item("a", "01001", term), item("b", "01002", term)], v, 10)
        assert "schedule_clash" not in {i.code for i in report.issues}
    fallback = run([item("c", "01003", "2028-spring"), item("d", "01004", "2028-spring")], v, 10)
    assert only(fallback, "schedule_clash").item_id == "d"


def test_unknown_schedule_never_blocks_and_says_so() -> None:
    v = view(info("01001", slots=()), info("01002", slots=("E1A",)))
    report = run([item("a", "01001", "2027-autumn"), item("b", "01002", "2027-autumn")], v)
    assert "schedule_clash" not in {i.code for i in report.issues}
    unknown = only(report, "schedule_unknown")
    assert (unknown.item_id, unknown.severity) == ("a", Severity.INFO)


def test_two_three_week_courses_in_the_same_period_always_clash() -> None:
    v = view(
        info("01001", offered=(JAN,), slots=()),
        info("01002", offered=(JAN,), slots=("E1A",)),
        info("01003", offered=(JUN,), slots=()),
    )
    report = run(
        [
            item("a", "01001", "2028-jan"),
            item("b", "01002", "2028-jan"),
            item("c", "01003", "2028-jun"),
        ],
        v,
    )
    issue = only(report, "schedule_clash")
    assert (issue.item_id, "3-week period 2028-jan" in issue.message) == ("b", True)
    assert issue.fix_ops == (update("b", "2029-jan"),)
    assert "schedule_unknown" not in {i.code for i in report.issues}  # 3-week: no weekly slot


def test_a_multi_period_course_occupies_every_spanned_period() -> None:
    v = view(info("01001", offered=(A,), slots=("E1A",), ects=7.5), info("01002", offered=(JAN,)))
    report = run([item("a", "01001", "2027-autumn", span=2), item("b", "01002", "2028-jan")], v)
    assert only(report, "schedule_clash").related_item_ids == ("a",)


def test_two_passed_items_are_not_compared_on_todays_schedule() -> None:
    v = view(
        info("01001", slots=("E1A",), exam_slot="E2B"),
        info("01002", slots=("E1A",), exam_slot="E2B"),
    )
    both = [
        item("a", "01001", "2027-autumn", status=Status.PASSED),
        item("b", "01002", "2027-autumn", status=Status.PASSED),
    ]
    assert not [i for i in run(both, v).issues if i.code.endswith("clash")]
    mixed = [both[0], item("b", "01002", "2027-autumn")]
    assert {i.code for i in run(mixed, v).issues} >= {"schedule_clash", "exam_clash"}


def test_a_passed_item_is_the_one_that_stays_put() -> None:
    v = view(info("01001", slots=("E1A",)), info("01002", slots=("E1A",)))
    items = [
        item("a", "01001", "2027-autumn"),
        item("b", "01002", "2027-autumn", status=Status.PASSED),
    ]
    issue = only(run(items, v), "schedule_clash")
    assert (issue.item_id, issue.fix_ops) == ("a", (update("a", "2028-spring"),))


def test_failed_items_and_same_course_twice_are_not_clashes() -> None:
    v = view(info("01001", slots=("E1A",)), info("01002", slots=("E1A",)))
    failed = run(
        [
            item("a", "01001", "2027-autumn"),
            item("b", "01002", "2027-autumn", status=Status.FAILED),
        ],
        v,
    )
    assert "schedule_clash" not in {i.code for i in failed.issues}
    twice = run([item("a", "01001", "2027-autumn"), item("b", "01001", "2027-autumn")], v)
    assert [c for c, _ in kinds(twice)] == ["duplicate_course", "ects_off_target"]


def test_the_fix_avoids_a_term_that_would_clash_again() -> None:
    v = view(
        info("01001", offered=(A,), slots=("E1A",)),
        info("01002", offered=(A,), slots=("E1A",)),
        info("01003", offered=(A,), slots=("E1A",)),
    )
    items = [
        item("a", "01001", "2027-autumn"),
        item("b", "01002", "2027-autumn"),
        item("c", "01003", "2028-autumn"),
    ]
    fix = only(run(items, v), "schedule_clash").fix_ops
    assert fix == (update("b", "2026-autumn"),)  # 2028 is taken by c, 2029 is out of reach


def test_no_fix_names_a_term_before_the_earliest_one() -> None:
    v = view(
        info("01001", offered=(JAN,)), info("01002", offered=(JAN,)), info("01003", offered=(JAN,))
    )
    items = [
        item("a", "01001", "2028-jan"),
        item("b", "01002", "2028-jan"),
        item("c", "01003", "2029-jan"),
    ]
    assert only(run(items, v), "schedule_clash").fix_ops == (update("b", "2027-jan"),)
    started = run(items, v, earliest="2027-autumn")  # the plan begins in autumn 2027
    assert only(started, "schedule_clash").fix_ops == ()


def test_a_fix_for_a_course_that_lies_too_early_starts_at_the_earliest_term() -> None:
    v = view(info("01001", offered=(S,), slots=("F1A",)))
    items = [item("a", "01001", "2025-autumn")]
    assert only(run(items, v), "not_offered").fix_ops == (update("a", "2026-spring"),)
    later = run(items, v, earliest="2028-jan")  # far after what a search around 2025 reaches
    assert only(later, "not_offered").fix_ops == (update("a", "2028-spring"),)


# --- exam clash ------------------------------------------------------------------------------


def test_same_parsed_exam_slot_in_the_same_term_clashes() -> None:
    v = view(
        info("01001", slots=("E1A",), exam_slot="F2B", offered=(S,)),
        info("01002", slots=("E3A",), exam_slot="f2b", offered=(S,)),
        info("01003", slots=("E5A",), exam_slot=None, offered=(S,)),  # "Decide with teacher"
        info("01004", slots=("E2A",), exam_slot="F2B", offered=(S,)),
    )
    items = [
        item("a", "01001", "2028-spring"),
        item("b", "01002", "2028-spring"),
        item("c", "01003", "2028-spring"),
        item("d", "01004", "2029-spring"),  # another term: fine
    ]
    issue = only(run(items, v), "exam_clash")
    assert (issue.item_id, issue.related_item_ids) == ("b", ("a",))
    assert "slot F2B in 2028-spring" in issue.message
    assert issue.fix_ops == (update("b", "2027-spring"),)  # 2029-spring has d's exam in F2B


def test_exam_is_in_the_last_period_of_a_span() -> None:
    v = view(
        info("01001", offered=(A,), exam_slot="E2B", slots=("E1A",)),
        info("01002", offered=(JAN,), exam_slot="E2B"),
    )
    report = run([item("a", "01001", "2027-autumn", span=2), item("b", "01002", "2028-jan")], v)
    assert only(report, "exam_clash").severity is Severity.ERROR


# --- prerequisites ---------------------------------------------------------------------------


def prereq_view() -> CatalogueView:
    return view(
        info("01001", offered=(A,), slots=("E1A",)),
        info("01002", offered=(A,), slots=("E2A",)),
        info(
            "02105",
            offered=(S,),
            slots=("F3A",),
            prereqs=(
                PrereqGroup(("01001", "01002"), MANDATORY),
                PrereqGroup(("02101",), RECOMMENDED),
            ),
        ),
        info("02101", offered=(A, S), slots=("E4A", "F4A")),
    )


def test_missing_mandatory_prerequisite_suggests_adding_it_earlier() -> None:
    items = [item("y", "02101", "2026-autumn"), item("x", "02105", "2027-spring")]
    issue = only(run(items, prereq_view()), "mandatory_prereq_missing")
    assert (issue.item_id, issue.severity, issue.related_item_ids) == ("x", Severity.ERROR, ())
    assert "01001 or 01002" in issue.message and "none of them is in the plan" in issue.message
    assert issue.fix_ops == (FixOp("add", code="01001", start_term="2026-autumn"),)


def test_a_prerequisite_one_term_earlier_or_passed_satisfies_the_group() -> None:
    v = prereq_view()
    before = run([item("a", "01002", "2027-autumn"), item("x", "02105", "2028-spring")], v)
    assert "mandatory_prereq_missing" not in {i.code for i in before.issues}
    passed_later = run(
        [
            item("a", "01002", "2029-autumn", status=Status.PASSED),
            item("x", "02105", "2028-spring"),
        ],
        v,
    )
    assert "mandatory_prereq_missing" not in {i.code for i in passed_later.issues}
    enrolled = run(
        [
            item("a", "01001", "2027-autumn", status=Status.ENROLLED),
            item("x", "02105", "2028-spring"),
        ],
        v,
    )
    assert "mandatory_prereq_missing" not in {i.code for i in enrolled.issues}


def test_a_prerequisite_in_the_same_or_a_later_term_does_not_count() -> None:
    v = view(
        info("01001", offered=(A, S), slots=("E1A", "F1A")),
        info(
            "02105",
            offered=(A, S),
            slots=("E2A", "F2A"),
            prereqs=(PrereqGroup(("01001",), MANDATORY),),
        ),
    )
    same = run([item("p", "01001", "2028-spring"), item("x", "02105", "2028-spring")], v)
    issue = only(same, "mandatory_prereq_missing")
    assert issue.related_item_ids == ("p",)
    assert "01001 is planned in 2028-spring, not before" in issue.message
    assert issue.fix_ops == (update("x", "2028-autumn"),)  # first term after p ends where x runs
    failed = run(
        [
            item("p", "01001", "2027-autumn", status=Status.FAILED),
            item("x", "02105", "2028-spring"),
        ],
        v,
    )
    assert only(failed, "mandatory_prereq_missing").fix_ops == (
        FixOp("add", code="01001", start_term="2027-autumn"),
    )


def test_a_prerequisite_is_not_planned_before_the_earliest_term() -> None:
    needs = (PrereqGroup(("01001",), MANDATORY),)
    v = view(
        info("01001", offered=(A,), slots=("E1A",)),
        info("02105", offered=(A, S), slots=("E2A", "F2A"), prereqs=needs),
        info("01002", offered=(A,), slots=("E3A",)),
    )
    missing = [item("o", "01002", "2027-autumn"), item("x", "02105", "2028-spring")]
    kind = "mandatory_prereq_missing"
    assert only(run(missing, v), kind).fix_ops == (
        FixOp("add", code="01001", start_term="2027-autumn"),
    )
    assert only(run(missing, v, earliest="2028-spring"), kind).fix_ops == ()
    together = [item("p", "01001", "2026-autumn"), item("x", "02105", "2026-autumn")]
    assert only(run(together, v), kind).fix_ops == (update("x", "2027-spring"),)
    assert only(run(together, v, earliest="2027-jun"), kind).fix_ops == (
        update("x", "2027-autumn"),
    )


def test_a_span_ends_after_its_last_period_not_its_first() -> None:
    v = view(
        info("01001", offered=(A,), slots=("E1A",)),
        info("02105", offered=(S,), slots=("F2A",), prereqs=(PrereqGroup(("01001",), MANDATORY),)),
    )
    # 01001 runs autumn + jan 2027/28; 02105 in spring 2028 starts after it ends: fine.
    ok = run([item("p", "01001", "2027-autumn", span=2), item("x", "02105", "2028-spring")], v)
    assert "mandatory_prereq_missing" not in {i.code for i in ok.issues}
    # Starting 02105 in the January the prerequisite is still running in: not before.
    v2 = view(
        info("01001", offered=(A,)),
        info("01003", offered=(JAN,), prereqs=(PrereqGroup(("01001",), MANDATORY),)),
    )
    bad = run([item("p", "01001", "2027-autumn", span=2), item("x", "01003", "2028-jan")], v2)
    assert "mandatory_prereq_missing" in {i.code for i in bad.issues}


def test_recommended_prerequisite_is_a_warning() -> None:
    items = [item("a", "01001", "2027-autumn"), item("x", "02105", "2028-spring")]
    issue = only(run(items, prereq_view()), "recommended_prereq_missing")
    assert (issue.severity, issue.item_id) == (Severity.WARNING, "x")
    assert issue.fix_ops == (FixOp("add", code="02101", start_term="2027-autumn"),)


def test_no_add_fix_when_nothing_fits_before_or_the_course_is_unknown() -> None:
    v = view(info("02105", offered=(S,), prereqs=(PrereqGroup(("01001",), MANDATORY),)))
    first = run([item("x", "02105", "2028-spring")], v)  # 01001 is not in the catalogue view
    assert only(first, "mandatory_prereq_missing").fix_ops == ()
    v2 = prereq_view()
    start = run([item("x", "02105", "2027-spring")], v2)  # nothing may start before the plan does
    assert only(start, "mandatory_prereq_missing").fix_ops == ()


def test_settled_items_and_self_references_are_not_checked_for_prerequisites() -> None:
    v = view(info("02105", offered=(S,), prereqs=(PrereqGroup(("02105",), MANDATORY),)))
    assert "mandatory_prereq_missing" not in {
        i.code for i in run([item("x", "02105", "2028-spring")], v).issues
    }
    v2 = prereq_view()
    for status in (Status.PASSED, Status.FAILED):
        report = run([item("x", "02105", "2028-spring", status=status)], v2)
        assert not [i for i in report.issues if "prereq" in i.code]


# --- point lock, duplicates, unknown ---------------------------------------------------------


def test_point_lock_is_found_from_either_side_and_removes_the_later_item() -> None:
    v = view(info("01001", point_locks=("01002",)), info("01002"))
    for first, second in (("01001", "01002"), ("01002", "01001")):
        issue = only(
            run([item("a", first, "2027-autumn"), item("b", second, "2028-autumn")], v),
            "point_lock_overlap",
        )
        assert (issue.item_id, issue.related_item_ids, issue.fix_ops) == (
            "b",
            ("a",),
            (FixOp("remove", item_id="b"),),
        )


def test_point_lock_keeps_the_passed_course_and_ignores_failed_ones() -> None:
    v = view(info("01001", point_locks=("01002",)), info("01002"))
    mixed = run(
        [
            item("a", "01001", "2027-autumn", status=Status.PASSED),
            item("b", "01002", "2028-autumn"),
        ],
        v,
    )
    assert only(mixed, "point_lock_overlap").item_id == "b"
    flipped = run(
        [
            item("a", "01001", "2027-autumn"),
            item("b", "01002", "2028-autumn", status=Status.PASSED),
        ],
        v,
    )
    assert only(flipped, "point_lock_overlap").item_id == "a"
    both = run(
        [
            item("a", "01001", "2027-autumn", status=Status.PASSED),
            item("b", "01002", "2028-autumn", status=Status.PASSED),
        ],
        v,
    )
    assert only(both, "point_lock_overlap").fix_ops == ()
    failed = run(
        [
            item("a", "01001", "2027-autumn", status=Status.FAILED),
            item("b", "01002", "2028-autumn"),
        ],
        v,
    )
    assert "point_lock_overlap" not in {i.code for i in failed.issues}


def test_duplicates_keep_a_passed_item_and_allow_a_retake_after_a_fail() -> None:
    v = view(info("01001"))
    dup = run(
        [
            item("a", "01001", "2027-autumn"),
            item("b", "01001", "2028-autumn", status=Status.PASSED),
        ],
        v,
    )
    issue = only(dup, "duplicate_course")
    assert (issue.item_id, issue.related_item_ids, issue.fix_ops) == (
        "a",
        ("b",),
        (FixOp("remove", item_id="a"),),
    )
    retake = run(
        [
            item("a", "01001", "2027-autumn", status=Status.FAILED),
            item("b", "01001", "2028-autumn"),
        ],
        v,
    )
    assert "duplicate_course" not in {i.code for i in retake.issues}


def test_unknown_course_is_an_error_with_a_remove_fix_and_does_not_stop_the_rest() -> None:
    v = view(info("01001", ects=30))
    report = run([item("a", "99999", "2027-autumn"), item("b", "01001", "2027-autumn")], v)
    issue = only(report, "unknown_course")
    assert (issue.item_id, issue.fix_ops) == ("a", (FixOp("remove", item_id="a"),))
    assert [t.ects for t in report.ects_by_term] == [30.0]


# --- offering --------------------------------------------------------------------------------


def test_course_not_offered_in_the_term_suggests_the_nearest_offered_term() -> None:
    v = view(info("01001", offered=(A,), slots=("E1A",)))
    issue = only(run([item("a", "01001", "2028-spring")], v, 5), "not_offered")
    assert issue.severity is Severity.WARNING and "offered: autumn" in issue.message
    assert issue.fix_ops == (update("a", "2027-autumn"),)


def test_unknown_offering_is_never_flagged_and_other_fixes_stay_in_semester_periods() -> None:
    v = view(info("01001", offered=(), slots=("E1A",)))
    assert "not_offered" not in {i.code for i in run([item("a", "01001", "2028-jun")], v).issues}


def test_not_offered_falls_back_to_a_clashing_term_when_every_term_clashes() -> None:
    v = view(
        info("01001", offered=(JUN,)),
        info("00001", offered=(JUN,)),
        info("00002", offered=(JUN,)),
        info("00003", offered=(JUN,)),
    )
    items = [
        item("x", "01001", "2028-spring"),
        item("a", "00001", "2027-jun"),
        item("b", "00002", "2028-jun"),
        item("c", "00003", "2029-jun"),
    ]
    assert only(run(items, v, 5), "not_offered").fix_ops == (update("x", "2028-jun"),)


def test_not_offered_can_move_into_a_three_week_period_when_that_is_where_it_runs() -> None:
    v = view(info("01001", offered=(JUL,)))
    issue = only(run([item("a", "01001", "2028-spring")], v, 5), "not_offered")
    assert issue.fix_ops == (update("a", "2028-jul"),)


def test_a_fix_is_left_empty_when_no_reachable_term_is_free() -> None:
    v = view(*(info(c, offered=(JUN,)) for c in ("01001", "01002", "01003", "01004")))
    items = [
        item("x", "01001", "2028-jun"),
        item("y", "01002", "2028-jun"),  # clashes with x
        item("l", "01003", "2027-jun"),
        item("r", "01004", "2029-jun"),
    ]
    assert only(run(items, v, 5), "schedule_clash").fix_ops == ()


# --- ECTS ------------------------------------------------------------------------------------


def courses(*ects: float | None) -> tuple[CatalogueView, list[PlanItem]]:
    infos = [info(f"0100{n}", ects=e, slots=(f"E{n}A",)) for n, e in enumerate(ects, 1)]
    return view(*infos), [item(f"i{n}", c.code, "2027-autumn") for n, c in enumerate(infos, 1)]


def test_ects_within_five_of_the_target_is_fine_beyond_it_warns() -> None:
    for total, expect in ((30, False), (25, False), (35, False), (24.5, True), (35.5, True)):
        v, items = courses(total - 5, 5)
        warned = any(i.code == "ects_off_target" for i in run(items, v).issues)
        assert warned is expect, total
    v, items = courses(15, 7.5)
    issue = only(run(items, v), "ects_off_target")
    assert (issue.severity, issue.item_id, issue.term) == (Severity.WARNING, None, "2027-autumn")
    assert "22.5 ECTS planned, target 30 (7.5 under)" in issue.message
    v, items = courses(40)
    assert "(10 over)" in only(run(items, v), "ects_off_target").message


def test_ects_target_comes_from_the_plan() -> None:
    v, items = courses(15, 5)
    assert not [i for i in run(items, v, target=20).issues if i.code == "ects_off_target"]
    assert [i for i in run(items, v, target=30).issues if i.code == "ects_off_target"]


def test_ects_are_split_across_spanned_periods_by_duration() -> None:
    v = view(info("01001", ects=16, offered=(A,), slots=("E1A",)))
    report = run([item("a", "01001", "2027-autumn", span=2)], v, 16)
    assert [(t.term, t.ects) for t in report.ects_by_term] == [
        ("2027-autumn", 13.0),
        ("2028-jan", 3.0),
    ]
    assert not report.issues or all(i.severity is Severity.INFO for i in report.issues)


def test_the_three_week_periods_count_towards_the_semester_around_them() -> None:
    v = view(
        info("01001", ects=25, slots=("E1A",)),
        info("01002", ects=5, offered=(JAN,)),
        info("01003", ects=31, offered=(S,), slots=("F1A",)),
        info("01004", ects=5, offered=(JUN,)),
    )
    items = [
        item("a", "01001", "2027-autumn"),
        item("b", "01002", "2028-jan"),
        item("c", "01003", "2028-spring"),
        item("d", "01004", "2028-jun"),
    ]
    report = run(items, v)
    (issue,) = [i for i in report.issues if i.code == "ects_off_target"]  # autumn + jan = 30: fine
    assert issue.term == "2028-spring"
    assert "2028-spring + 2028-jun: 36 ECTS planned, target 30 (6 over)" in issue.message
    assert [t.term for t in report.ects_by_term] == [
        "2027-autumn",
        "2028-jan",
        "2028-spring",
        "2028-jun",
    ]


def test_a_semester_with_only_passed_or_failed_items_is_not_checked() -> None:
    v = view(info("01001", ects=5), info("01002", ects=5))
    items = [
        item("a", "01001", "2027-autumn", status=Status.PASSED),
        item("b", "01002", "2027-autumn", status=Status.FAILED),
    ]
    report = run(items, v)
    assert not report.issues
    assert [(t.ects, t.passed_ects) for t in report.ects_by_term] == [(5.0, 5.0)]  # failed counts 0


def test_unknown_ects_counts_zero_and_says_so() -> None:
    v = view(info("01001", ects=None, slots=("E1A",)), info("01002", ects=30, slots=("E2A",)))
    report = run([item("a", "01001", "2027-autumn"), item("b", "01002", "2027-autumn")], v)
    unknown = only(report, "ects_unknown")
    assert (unknown.item_id, unknown.severity) == ("a", Severity.INFO)
    assert [t.ects for t in report.ects_by_term] == [30.0]
    only_unknown = run([item("a", "01001", "2027-autumn")], v)
    assert "ects_off_target" not in {i.code for i in only_unknown.issues}


def test_empty_plan_has_nothing_to_report() -> None:
    report = run([], view())
    assert report == PlanReport((), (), ())


# --- groups and ordering ---------------------------------------------------------------------


def test_group_sums_count_every_non_failed_item_once() -> None:
    v = view(
        info("01001", ects=5),
        info("01002", ects=7.5),
        info("01003", ects=10),
        info("01004", ects=None),
    )
    items = [
        item("a", "01001", "2027-autumn", status=Status.PASSED),
        item("b", "01002", "2027-autumn"),
        item("c", "01003", "2027-autumn", status=Status.FAILED),
        item("d", "01004", "2028-autumn"),
    ]
    report = run(
        items,
        v,
        groups={
            "core": ["01001", "01002", "01003", "01004", "77777"],
            "none": ["01003"],
            "low": ["01001"],
        },
    )
    got = {g.label: (g.ects, g.passed_ects, g.codes_in_plan) for g in report.ects_by_group}
    assert got["core"] == (12.5, 5.0, ("01001", "01002", "01004"))
    assert got["none"] == (0.0, 0.0, ())
    assert got["low"] == (5.0, 5.0, ("01001",))


def test_group_sums_count_a_duplicate_code_once_keeping_the_passed_copy() -> None:
    v = view(info("01001"), info("01002"))
    items = [
        item("a", "01001", "2027-autumn"),
        item("b", "01001", "2028-autumn", status=Status.PASSED),
        item("c", "01002", "2027-autumn"),
        item("d", "01002", "2028-autumn"),
    ]
    got = run(items, v, groups={"g": ["01001", "01002"]}).ects_by_group[0]
    assert (got.ects, got.passed_ects, got.codes_in_plan) == (10.0, 5.0, ("01001", "01002"))


def test_issues_come_in_term_order() -> None:
    v = view(info("01001", offered=(A,), slots=("E1A",)))
    items = [item("late", "01001", "2029-spring"), item("early", "01001", "2027-spring")]
    order = [i.item_id for i in run(items, v).issues if i.code == "not_offered"]
    assert order == ["early", "late"]


def test_a_pile_of_identical_courses_is_cut_off_instead_of_listing_every_pair() -> None:
    v = view(*(info(f"0{n:04d}", slots=("E1A",), offered=(A,)) for n in range(100)))
    items = [item(f"i{n}", f"0{n:04d}", "2027-autumn") for n in range(100)]
    report = run(items, v)
    assert report.truncated and len(report.issues) < 400
    assert not run(items[:2], v).truncated


def test_the_cap_is_exact_and_truncated_only_when_something_was_dropped(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import dtuca.domain.plan as plan_module

    v = view(*(info(f"0{n:04d}", slots=("E1A",), offered=(A,)) for n in range(3)))
    items = [item(f"i{n}", f"0{n:04d}", "2027-autumn") for n in range(3)]  # 3 clashing pairs
    monkeypatch.setattr(plan_module, "MAX_PAIR_ISSUES", 3)
    exact = run(items, v)
    assert not exact.truncated and [i.code for i in exact.issues].count("schedule_clash") == 3
    monkeypatch.setattr(plan_module, "MAX_PAIR_ISSUES", 2)
    cut = run(items, v)
    assert cut.truncated and [i.code for i in cut.issues].count("schedule_clash") == 2


# --- 26-week courses (ADR-003): autumn + spring, never January ---------------------------------


def long_view() -> CatalogueView:
    return view(
        info(
            "01005", ects=20, offered=(A,), duration_weeks=26, slots=("E1A", "F1A"), exam_slot="F2B"
        ),
        info("01006", ects=5, offered=(JAN,)),
        info("01007", ects=5, offered=(S,), slots=("F1A",)),
        info("01008", ects=5, offered=(S,), slots=("F3A",), exam_slot="F2B"),
        info(
            "01009",
            ects=5,
            offered=(A, S),
            slots=("E4A", "F4A"),
            prereqs=(PrereqGroup(("01005",), MANDATORY),),
        ),
    )


def long_item(span: int = 2) -> PlanItem:
    return item("l", "01005", "2027-autumn", span=span)


def test_a_26_week_course_does_not_clash_with_a_january_course() -> None:
    items = [long_item(), item("j", "01006", "2028-jan")]
    assert "schedule_clash" not in {i.code for i in run(items, long_view(), 20).issues}


def test_a_26_week_course_clashes_in_its_spring_slot() -> None:
    items = [long_item(), item("s", "01007", "2028-spring")]
    issue = only(run(items, long_view(), 20), "schedule_clash")
    assert issue.item_id == "s" and "slot 1A (Mon 8-12) in 2028-spring" in issue.message


def test_a_dependant_is_satisfied_only_after_the_last_spanned_term() -> None:
    during = run([long_item(), item("d", "01009", "2028-spring")], long_view(), 20)
    issue = only(during, "mandatory_prereq_missing")
    assert "01005 is planned in 2027-autumn, not before" in issue.message
    assert issue.fix_ops == (update("d", "2028-autumn"),)
    after = run([long_item(), item("d", "01009", "2028-autumn")], long_view(), 20)
    assert "mandatory_prereq_missing" not in {i.code for i in after.issues}


def test_ects_of_a_26_week_course_are_split_between_autumn_and_spring() -> None:
    report = run([long_item()], long_view(), 10)
    assert [(t.term, t.ects) for t in report.ects_by_term] == [
        ("2027-autumn", 10.0),
        ("2028-spring", 10.0),
    ]
    assert not [i for i in report.issues if i.code == "ects_off_target"]


def test_the_exam_of_a_26_week_course_is_checked_in_its_last_term() -> None:
    items = [long_item(), item("e", "01008", "2028-spring")]
    assert only(run(items, long_view(), 20), "exam_clash").item_id == "e"
    early = [long_item(), item("e", "01008", "2027-autumn")]  # exam would be in autumn: no clash
    assert "exam_clash" not in {i.code for i in run(early, long_view(), 20).issues}


def test_a_spring_start_steps_to_the_next_autumn_and_16_weeks_stay_consecutive() -> None:
    v = view(
        info("01005", ects=20, offered=(S,), duration_weeks=26, slots=("F1A",)),
        info("01010", ects=16, offered=(A,), duration_weeks=16, slots=("E1A",)),
    )
    spring = run([item("l", "01005", "2028-spring", span=2)], v, 10)
    assert [t.term for t in spring.ects_by_term] == ["2028-spring", "2028-autumn"]
    short = run([item("m", "01010", "2027-autumn", span=2)], v, 16)
    assert [t.term for t in short.ects_by_term] == ["2027-autumn", "2028-jan"]
