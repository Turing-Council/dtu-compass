"""Alternative schedule slots (#96): DTU lists alternatives (programme schemes, one line per
group, "or"); a course clashes only when none of them is free. Texts are the real 2026-2027
kurser.dtu.dk "Schedule" fields."""

import pytest

from dtuca.domain.plan import CourseInfo, Plan, PlanIndex, PlanItem, validate
from dtuca.domain.slots import parse_schedule
from dtuca.domain.terms import Period, Term

MATH_1A = (
    "Autumn\nCourse is given in two different schedules dependent on BSc programme.\n"
    "Scheme A: E1A, E2, Scheme B: E3A, E4."
)
MATH_1B = (
    "Spring\nCourse is given in two different schedules dependent on study programme.\n"
    "Scheme A: F1A, F2 Scheme B: F3A, F4"
)
SCHEMES_4 = (
    "Spring and Autumn\nThe course is given in four different schedules dependent on study "
    "programme.\nScheme A: F1A and E1A. Scheme B: F5B and E5B. Scheme C: F1B and E1B.\n"
    "Scheme D: F3A and E3A.\nSchema D is taught in English and is for General Engineering."
)
WED_OR_FRI = (
    "Spring F5A (Wed 8-12)\nSpring F4B (Fri 8-12) or\nAutumn E5A (Wed 8-12) or\n"
    "Autumn E4B (Fri 8-12)\n4 hours of lecture pr. week."
)
BOTH = "Autumn\nA student taking the course is expected to participate both E5 and E3B."
PROSE_SLOT = "Spring F3B (Fri 13-17)\nIn spring 2028, the schedule changes to F1B."
AUTUMN = Term(2027, Period.AUTUMN)


def groups(text: str) -> list[list[str]]:
    schedule = parse_schedule(text)
    assert schedule is not None
    return [list(g) for g in schedule.groups]


def info(code: str, text: str) -> CourseInfo:
    schedule = parse_schedule(text)
    assert schedule is not None
    return CourseInfo(
        code,
        5.0,
        (Period.AUTUMN,),
        slots=tuple(s.code for s in schedule.slots),
        schedule_groups=schedule.groups,
    )


def simple(code: str, *slots: str) -> CourseInfo:
    return CourseInfo(code, 5.0, (Period.AUTUMN,), slots=slots)


def clashes(a: CourseInfo, b: CourseInfo) -> list[str | None]:
    plan = Plan((PlanItem("a", a.code, AUTUMN), PlanItem("b", b.code, AUTUMN)))
    report = validate(plan, {a.code: a, b.code: b})
    return [i.slot for i in report.issues if i.code == "schedule_clash"]


def fits(plan_course: CourseInfo, candidate: CourseInfo) -> bool:
    index = PlanIndex(
        Plan((PlanItem("a", plan_course.code, AUTUMN),)), {plan_course.code: plan_course}
    )
    return index.fits(candidate, AUTUMN)


# --- parser ----------------------------------------------------------------------------------


def test_schemes_are_alternatives_and_slots_stay_the_union() -> None:
    assert groups(MATH_1A) == [["E1A", "E2A", "E2B"], ["E3A", "E4A", "E4B"]]
    assert groups(MATH_1B) == [["F1A", "F2A", "F2B"], ["F3A", "F4A", "F4B"]]
    schedule = parse_schedule(MATH_1A)
    assert schedule is not None
    assert [s.code for s in schedule.slots] == ["E1A", "E2A", "E2B", "E3A", "E4A", "E4B"]


def test_four_schemes_each_with_both_seasons() -> None:
    assert groups(SCHEMES_4) == [
        ["F1A"],
        ["E1A"],
        ["F5B"],
        ["E5B"],
        ["F1B"],
        ["E1B"],
        ["F3A"],
        ["E3A"],
    ]


def test_one_line_per_alternative_and_or() -> None:
    assert groups(WED_OR_FRI) == [["F5A"], ["F4B"], ["E5A"], ["E4B"]]


def test_one_group_by_default() -> None:
    assert groups("Autumn E2A (Mon 13-17) and Autumn E2B (Thurs 8-12)") == [["E2A", "E2B"]]
    assert groups(BOTH) == [["E3B", "E5A", "E5B"]]
    assert groups("Autumn E3A (Tues 8-12)\nSpring F3A (Tues 8-12)") == [["E3A"], ["F3A"]]


def test_prose_mentions_are_not_alternatives() -> None:
    assert groups(PROSE_SLOT) == [["F3B"]]
    schedule = parse_schedule(PROSE_SLOT)
    assert schedule is not None and [s.code for s in schedule.slots] == ["F3B", "F1B"]


def test_or_inside_a_prose_line_is_not_split() -> None:
    lab = "Autumn E3A (Tues 8-12)\nLaboratory exercises take place in module E4A or E3B."
    assert groups(lab) == [["E3A"]]
    exercises = (
        "Autumn E1A (Mon 8-12) and Autumn E1B (Thurs 13-17)\nAutumn E2A (Mon 13-17)\n"
        "Lectures in module E1-A, exercises in either E1-B or E2-A (the student can choose)."
    )
    assert groups(exercises) == [["E1A", "E1B"], ["E2A"]]


def test_no_slots_no_groups() -> None:
    schedule = parse_schedule("January")
    assert schedule is not None and schedule.groups == ()


# --- the regression: Mathematics 1a/1b made nearly everything clash -----------------------------


def test_math_1a_does_not_clash_with_a_course_in_one_scheme() -> None:
    math = info("01001", MATH_1A)
    other = simple("02105", "E2B")  # inside scheme A only: scheme B is free
    assert clashes(math, other) == []
    assert fits(math, other)


def test_clashes_when_every_alternative_is_taken() -> None:
    math = info("01001", MATH_1A)
    assert clashes(math, simple("A", "E4B")) == [] and fits(math, simple("A", "E4B"))
    both = simple("C", "E2B", "E4B")  # hits scheme A and scheme B
    assert clashes(math, both) == ["E2B"]
    assert not fits(math, both)


def test_alternative_courses_clash_only_without_a_free_pair() -> None:
    math = info("01001", MATH_1A)
    wed_or_fri = info("62074", WED_OR_FRI)
    assert clashes(math, wed_or_fri) == []
    assert fits(math, wed_or_fri)


def test_unknown_season_falls_back_to_every_block() -> None:
    spring_only = CourseInfo("S", 5.0, (), slots=("F1A",), schedule_groups=(("F1A",),))
    assert not fits(spring_only, simple("X", "E1A"))


def test_unknown_season_keeps_the_alternatives() -> None:
    spring = Term(2028, Period.SPRING)
    autumn_math = info("01001", MATH_1A)  # autumn slots only, planned in a spring term
    plan = Plan((PlanItem("a", "01001", spring), PlanItem("b", "X", spring)))
    other = CourseInfo("X", 5.0, (Period.SPRING,), slots=("F1A",))
    report = validate(plan, {"01001": autumn_math, "X": other})
    assert not [i for i in report.issues if i.code == "schedule_clash"]


@pytest.mark.parametrize("text", [MATH_1A, WED_OR_FRI, SCHEMES_4])
def test_validate_and_fits_agree(text: str) -> None:
    course = info("Z", text)
    for slot in ("E1A", "E2B", "E3A", "E4B", "E5A", "E5B", "E1B"):
        other = simple("O", slot)
        assert bool(clashes(course, other)) == (not fits(course, other))
