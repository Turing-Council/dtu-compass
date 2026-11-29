"""Structured issue facts (#83) and ``PlanIndex``: does a course fit a plan? (SRCH-04, PLAN-07)."""

from dtuca.domain.plan import (
    CatalogueView,
    CourseInfo,
    Issue,
    Plan,
    PlanIndex,
    PlanItem,
    PlanReport,
    Status,
    validate,
)
from dtuca.domain.prereqs import PrereqGroup, PrereqKind
from dtuca.domain.terms import Period, parse_term

A, S, JAN, JUN = Period.AUTUMN, Period.SPRING, Period.JAN, Period.JUN
MANDATORY, RECOMMENDED = PrereqKind.MANDATORY, PrereqKind.RECOMMENDED


def info(code: str, *, offered: tuple[Period, ...] = (A, S), **kw: object) -> CourseInfo:
    return CourseInfo(code, ects=5.0, offered_periods=offered, **kw)  # type: ignore[arg-type]


def item(
    item_id: str, code: str, term: str, span: int = 1, status: Status = Status.PLANNED
) -> PlanItem:
    t = parse_term(term)
    assert t
    return PlanItem(item_id, code, t, span, status)


def view(*courses: CourseInfo) -> CatalogueView:
    return {c.code: c for c in courses}


def run(items: list[PlanItem], v: CatalogueView, target: float = 30.0) -> PlanReport:
    return validate(Plan(tuple(items), target), v)


def only(report: PlanReport, code: str) -> Issue:
    found = [i for i in report.issues if i.code == code]
    assert len(found) == 1, report.issues
    return found[0]


def fits(items: list[PlanItem], v: CatalogueView, code: str, term: str, **kw: bool) -> bool:
    t = parse_term(term)
    assert t
    return PlanIndex(Plan(tuple(items)), v).fits(v[code], t, **kw)


def met(items: list[PlanItem], v: CatalogueView, code: str, term: str | None = None) -> bool:
    t = parse_term(term) if term else None
    return PlanIndex(Plan(tuple(items)), v).prereqs_met(v[code], t)


# --- structured facts on every issue (#83) ----------------------------------------------------


def test_clash_issues_carry_codes_term_and_slot() -> None:
    v = view(
        info("01001", slots=("E1A",), exam_slot="E2B"),
        info("01002", slots=("F1A",), exam_slot="e2b"),
        info("01003", offered=(JAN,), duration_weeks=3),
        info("01004", offered=(JAN,), duration_weeks=3),
    )
    report = run([item("a", "01001", "2027-autumn"), item("b", "01002", "2027-autumn")], v)
    slot = only(report, "schedule_clash")
    assert (slot.codes, slot.term, slot.slot, slot.exam_slot) == (
        ("01002", "01001"),
        "2027-autumn",
        "E1A",
        None,
    )
    exam = only(report, "exam_clash")
    assert (exam.codes, exam.term, exam.slot, exam.exam_slot) == (
        ("01002", "01001"),
        "2027-autumn",
        None,
        "E2B",
    )
    short = run([item("a", "01003", "2028-jan"), item("b", "01004", "2028-jan")], v)
    assert (only(short, "schedule_clash").term, only(short, "schedule_clash").slot) == (
        "2028-jan",
        None,
    )


def test_prereq_issue_lists_the_or_group_and_the_courses_involved() -> None:
    v = view(
        info("01001"),
        info("01002"),
        info("02105", offered=(S,), prereqs=(PrereqGroup(("01001", "01002"), MANDATORY),)),
    )
    missing = only(run([item("x", "02105", "2027-spring")], v), "mandatory_prereq_missing")
    assert (missing.codes, missing.missing_any_of) == (("02105",), ("01001", "01002"))
    late = run([item("x", "02105", "2027-spring"), item("p", "01002", "2027-spring")], v)
    issue = only(late, "mandatory_prereq_missing")
    assert (issue.codes, issue.missing_any_of, issue.related_item_ids) == (
        ("02105", "01002"),
        ("01001", "01002"),
        ("p",),
    )


def test_not_offered_ects_lock_and_unknown_issues_carry_their_numbers() -> None:
    v = view(info("01001", offered=(A,), point_locks=("01002",)), info("01002"))
    report = run([item("a", "01001", "2028-spring"), item("b", "01002", "2028-spring")], v, 30)
    not_offered = only(report, "not_offered")
    assert (not_offered.codes, not_offered.term, not_offered.offered_periods) == (
        ("01001",),
        "2028-spring",
        ("autumn",),
    )
    assert only(report, "point_lock_overlap").codes == ("01002", "01001")
    off = only(report, "ects_off_target")
    assert (off.term, off.ects, off.target, off.codes) == ("2028-spring", 10.0, 30.0, ())
    assert only(run([item("z", "99999", "2027-autumn")], v), "unknown_course").codes == ("99999",)
    twice = run([item("a", "01001", "2027-autumn"), item("b", "01001", "2027-autumn")], v)
    assert only(twice, "duplicate_course").codes == ("01001",)


# --- fits ------------------------------------------------------------------------------------


def test_a_course_fits_a_free_term_it_is_offered_in() -> None:
    v = view(
        info("01001", offered=(A,), slots=("E1A",)), info("01002", offered=(A,), slots=("E2A",))
    )
    plan = [item("a", "01001", "2027-autumn")]
    assert fits(plan, v, "01002", "2027-autumn")
    assert not fits(plan, v, "01002", "2027-spring")  # not offered in spring
    assert fits([], v, "01002", "2027-autumn")  # an empty plan blocks nothing


def test_a_shared_weekly_block_blocks_the_term_across_seasons() -> None:
    v = view(
        info("01001", offered=(A,), slots=("E1A",)),
        info("01002", offered=(A,), slots=("F1A",)),  # F1A and E1A are the same hours
        info("01003", offered=(A, S), slots=("E1A", "F1A")),
    )
    plan = [item("a", "01001", "2027-autumn")]
    assert not fits(plan, v, "01002", "2027-autumn")
    assert not fits(plan, v, "01003", "2027-autumn")
    assert fits(plan, v, "01003", "2027-spring")  # the plan's course is not there


def test_a_course_without_slots_never_clashes_and_a_course_in_the_plan_fits_nowhere() -> None:
    v = view(info("01001", slots=("E1A",)), info("01002"))
    plan = [item("a", "01001", "2027-autumn")]
    assert fits(plan, v, "01002", "2027-autumn")
    assert not fits(plan, v, "01001", "2027-spring")  # already planned
    failed = [item("a", "01001", "2027-autumn", status=Status.FAILED)]
    assert fits(
        failed, v, "01001", "2027-autumn"
    )  # a retake is fine, and failed items block nothing


def test_three_week_periods_clash_whatever_the_slots() -> None:
    v = view(
        info("42001", offered=(JAN, JUN), duration_weeks=3),
        info("42002", offered=(JAN, JUN), duration_weeks=3),
        info("01001", offered=(A, S), slots=("E1A",)),
    )
    plan = [item("a", "42001", "2028-jan")]
    assert not fits(plan, v, "42002", "2028-jan")
    assert fits(plan, v, "42002", "2028-jun")
    assert not fits(plan, v, "01001", "2028-jan")  # not offered in January: needs a known period
    assert fits(plan, v, "01001", "2027-autumn")


def test_unknown_offering_only_fits_a_thirteen_week_period() -> None:
    v = view(CourseInfo("01001"))
    assert fits([], v, "01001", "2027-autumn")
    assert not fits([], v, "01001", "2028-jan")


def test_a_26_week_course_occupies_autumn_and_spring_but_not_january() -> None:
    """ADR-003: the span steps through the 13-week periods only."""
    long = info("01005", offered=(A,), duration_weeks=26, span_periods=2, slots=("E1A", "F1A"))
    v = view(
        long,
        info("01001", offered=(S,), slots=("F1A",)),
        info("42001", offered=(JAN,), duration_weeks=3, slots=()),
    )
    plan = [item("l", "01005", "2027-autumn", span=2)]
    assert not fits(plan, v, "01001", "2028-spring")  # its spring slot is taken
    assert fits(plan, v, "42001", "2028-jan")  # January is free
    # And as the candidate: it needs both its autumn and its spring blocks free.
    spring = [item("s", "01001", "2028-spring")]
    assert not fits(spring, v, "01005", "2027-autumn")
    assert fits([item("s", "01001", "2029-spring")], v, "01005", "2027-autumn")


def test_exam_slots_are_only_checked_on_request() -> None:
    v = view(
        info("01001", slots=("E1A",), exam_slot="E2B"),
        info("01002", slots=("E3A",), exam_slot="e2b"),
        info("01003", slots=("E3A",), exam_slot="E4A"),
    )
    plan = [item("a", "01001", "2027-autumn")]
    assert fits(plan, v, "01002", "2027-autumn")
    assert not fits(plan, v, "01002", "2027-autumn", exam=True)
    assert fits(plan, v, "01003", "2027-autumn", exam=True)


# --- prerequisites -----------------------------------------------------------------------------


def prereq_view() -> CatalogueView:
    return view(
        info("01001"),
        info("01002"),
        info("02101"),
        info(
            "02105",
            offered=(S,),
            prereqs=(
                PrereqGroup(("01001", "01002"), MANDATORY),  # OR-group
                PrereqGroup(("02101",), RECOMMENDED),
            ),
        ),
    )


def test_an_or_group_is_met_by_any_one_course_planned_in_an_earlier_term() -> None:
    v = prereq_view()
    assert not met([], v, "02105", "2028-spring")
    assert met([item("p", "01002", "2027-autumn")], v, "02105", "2028-spring")
    assert met([item("p", "01001", "2027-autumn")], v, "02105", "2028-spring")
    assert not met([item("p", "01001", "2028-spring")], v, "02105", "2028-spring")  # same term
    assert not met([item("p", "01001", "2028-autumn")], v, "02105", "2028-spring")  # later


def test_a_passed_course_counts_wherever_it_sits_and_a_failed_one_never() -> None:
    v = prereq_view()
    assert met([item("p", "01001", "2028-autumn", status=Status.PASSED)], v, "02105", "2028-spring")
    assert not met(
        [item("p", "01001", "2027-autumn", status=Status.FAILED)], v, "02105", "2028-spring"
    )
    assert met(
        [item("p", "01001", "2027-autumn", status=Status.ENROLLED)], v, "02105", "2028-spring"
    )


def test_recommended_prerequisites_are_not_required() -> None:
    v = view(info("01001"), info("02105", prereqs=(PrereqGroup(("01001",), RECOMMENDED),)))
    assert met([], v, "02105", "2027-spring")


def test_a_spanned_prerequisite_counts_only_after_its_last_term() -> None:
    """ADR-003: a 26-week prerequisite started in autumn ends in spring."""
    v = view(
        info("01005", offered=(A,), duration_weeks=26, span_periods=2),
        info("01006", offered=(A, S), prereqs=(PrereqGroup(("01005",), MANDATORY),)),
    )
    plan = [item("l", "01005", "2027-autumn", span=2)]
    assert not met(plan, v, "01006", "2028-spring")  # still running
    assert not met(plan, v, "01006", "2028-jan")
    assert met(plan, v, "01006", "2028-jun")
    assert met(plan, v, "01006", "2028-autumn")
    # A 16-week one (autumn + January) is over by spring.
    short = view(
        info("01005", offered=(A,), duration_weeks=16, span_periods=2),
        info("01006", offered=(A, S), prereqs=(PrereqGroup(("01005",), MANDATORY),)),
    )
    assert met([item("l", "01005", "2027-autumn", span=2)], short, "01006", "2028-spring")


def test_without_a_term_any_course_of_the_plan_satisfies_the_group() -> None:
    v = prereq_view()
    assert not met([], v, "02105")
    assert met([item("p", "01001", "2029-autumn")], v, "02105")
    assert not met([item("p", "01001", "2029-autumn", status=Status.FAILED)], v, "02105")


# --- the same answers as validate --------------------------------------------------------------


def _pool() -> CatalogueView:
    """Courses of every shape: weekly slots in either season, none, 3-week periods, a 16-week and
    a 26-week span, prerequisites (OR-groups), and a point-locked pair."""
    return view(
        info("01001", offered=(A,), slots=("E1A",)),
        info("01002", offered=(S,), slots=("F2A",)),
        info("01003", offered=(A, S), slots=("E1A", "F1A")),
        info("01004", offered=(A, S)),  # no slots: never clashes
        info("42001", offered=(JAN, JUN), duration_weeks=3),
        info("42002", offered=(JAN, JUN), duration_weeks=3),
        info("01005", offered=(A,), duration_weeks=26, span_periods=2, slots=("E3A", "F3A")),
        info("01006", offered=(A,), duration_weeks=16, span_periods=2, slots=("E4A",)),
        info("01007", offered=(S,), slots=("F3A",), prereqs=(PrereqGroup(("01005",), MANDATORY),)),
        info(
            "01008",
            offered=(A, S),
            slots=("E2A", "F2A"),
            prereqs=(PrereqGroup(("01001", "01002"), MANDATORY),),
        ),
        info("01009", offered=(A, S), slots=("E5A",), point_locks=("01003",)),
        info(
            "01010", offered=(A, S), slots=("F5A",), prereqs=(PrereqGroup(("01006",), MANDATORY),)
        ),
        # Alternative schedules (#96): Mathematics 1a's two schemes, a Wednesday-or-Friday course
        # and a two-scheme spring course, so plans contend for the same blocks together.
        info(
            "01011",
            offered=(A,),
            slots=("E1A", "E2A", "E2B", "E3A", "E4A", "E4B"),
            schedule_groups=(("E1A", "E2A", "E2B"), ("E3A", "E4A", "E4B")),
        ),
        info(
            "01012",
            offered=(A, S),
            slots=("E5A", "E4B", "F5A", "F4B"),
            schedule_groups=(("E5A",), ("E4B",), ("F5A",), ("F4B",)),
        ),
        info(
            "01013",
            offered=(S,),
            slots=("F1A", "F2A", "F3A", "F4A"),
            schedule_groups=(("F1A", "F2A"), ("F3A", "F4A")),
        ),
        info("01014", offered=(A,), slots=("E2B", "E4B")),
        info("01015", offered=(A, S), slots=("E4B", "F4B")),
    )


def test_fit_and_prereqs_agree_with_validate_on_random_plans() -> None:
    """Adding a course at a term gives a schedule clash, point lock, not_offered or mandatory
    prerequisite issue exactly when ``fits`` / ``prereqs_met`` say no (exam clashes aside). Seeded,
    so a failure reproduces; plans mix statuses, spans, 3-week items and every term."""
    import random

    rng = random.Random(20261129)  # noqa: S311
    v = _pool()
    codes = sorted(v)
    everywhere = [f"{y}-{p.value}" for y in (2027, 2028) for p in Period]
    checked = joint = 0
    # Every term, then only two: crowded terms are where alternatives contend.
    for terms in (everywhere, ["2027-autumn", "2028-spring"]):
        for _ in range(250):
            chosen = rng.sample(codes, rng.randint(0, 5))
            plan = [
                item(
                    f"p{n}",
                    code,
                    rng.choice(terms),
                    span=v[code].span_periods,
                    status=rng.choice(list(Status)),
                )
                for n, code in enumerate(chosen)
            ]
            index = PlanIndex(Plan(tuple(plan)), v)
            for code in codes:
                if code in chosen:
                    continue
                t = parse_term(rng.choice(terms))
                assert t
                new = PlanItem("new", code, t, v[code].span_periods)
                mine = [
                    i
                    for i in validate(Plan((*plan, new)), v).issues
                    if i.item_id == "new" or "new" in i.related_item_ids
                ]
                clean = not any(
                    i.code in ("schedule_clash", "point_lock_overlap", "not_offered") for i in mine
                )
                assert index.fits(v[code], t) == clean, (chosen, plan, code, str(t), mine)
                joint += any(i.code == "schedule_clash" and len(i.codes) > 2 for i in mine)
                ok = not any(
                    i.code == "mandatory_prereq_missing" and i.item_id == "new" for i in mine
                )
                assert index.prereqs_met(v[code], t) == ok, (plan, code, str(t), mine)
                checked += 1
    assert checked > 1500
    assert joint > 5  # courses that clash only together are in the mix


def test_a_point_locked_course_fits_nowhere_in_either_direction() -> None:
    v = view(
        info("01001", point_locks=("01002",)),
        info("01002"),
        info("01003"),
        info("01004", point_locks=("01001",)),
    )
    assert not fits([item("a", "01001", "2027-autumn")], v, "01002", "2028-spring")  # plan locks it
    assert not fits([item("a", "01002", "2027-autumn")], v, "01001", "2028-spring")  # it locks plan
    assert not fits(
        [item("a", "01001", "2027-autumn", status=Status.PASSED)], v, "01004", "2028-spring"
    )
    assert fits([item("a", "01001", "2027-autumn")], v, "01003", "2028-spring")
