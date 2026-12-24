"""'In short' on Compare (PLAN-11). The first three cases are the drawn screens."""

import pytest

from dtuca.domain.compare import Compared, InShort, in_short


def course(
    code: str,
    avg: float | None = None,
    workload: float | None = None,
    passed: float | None = None,
    periods: tuple[str, ...] = ("autumn",),
    students: int | None = 500,
    votes: int | None = 200,
) -> Compared:
    return Compared(
        code=code,
        avg_grade=avg,
        pass_pct=passed,
        workload=workload,
        grade_students=students,
        votes=votes,
        periods=periods,
    )


def test_one_course_stands_out_in_grades_and_the_workload_is_the_same() -> None:
    got = in_short(
        [
            course("02451", 5.3, 3.8, 74, ("spring",)),
            course("02456", 9.9, 4.0, 96),
            course("02477", 6.5, 3.8, 69, ("spring",)),
            course("34753", 6.1, 3.8, 83),
        ]
    )
    assert got == InShort(
        en="02456 has the highest grades. The workload is about the same.",
        da="02456 har de højeste karakterer. Arbejdsbyrden er nogenlunde ens.",
    )


def test_all_numbers_close_so_it_says_when_they_are_taught() -> None:
    got = in_short(
        [course("02451", 5.3, 3.8, 74, ("spring",)), course("02452", 4.9, 3.9, 71, ("autumn",))]
    )
    assert got == InShort(
        en="Grades, workload and pass rate are about the same. "
        "02451 runs in spring, 02452 in autumn.",
        da="Karakterer, arbejdsbyrde og beståelsesprocent er nogenlunde ens. "
        "02451 kører om foråret, 02452 om efteråret.",
    )


def test_a_number_is_told_only_when_every_course_has_it() -> None:
    got = in_short(
        [
            course("01034", 4.6, 3.6, 69),
            course("01035", 4.2, None, 68),  # no workload: the workload is not told
            course("02467", 9.7, 4.7, 96, ("spring",), students=24),  # too few grades
        ]
    )
    # Nothing is said "about the same" for courses that were not all looked at.
    assert got == InShort(
        en="01034 and 01035 run in autumn, 02467 in spring.",
        da="01034 og 01035 kører om efteråret, 02467 om foråret.",
    )


def test_the_numbers_every_course_has_are_told() -> None:
    got = in_short(
        [
            course("02476", None, 3.6, 94),
            course("02456", 9.9, 4.0, 96),  # the only average: nothing to compare it with
            course("42893", None, 2.7, 95),
        ]
    )
    assert got == InShort(
        en="42893 has the lightest workload. The pass rates are about the same.",
        da="42893 har den letteste arbejdsbyrde. Beståelsesprocenterne er nogenlunde ens.",
    )


@pytest.mark.parametrize(
    ("low", "high", "same"),
    [
        ({"avg": 7.0}, {"avg": 7.4}, True),
        ({"avg": 7.0}, {"avg": 7.5}, False),
        ({"avg": 7.04}, {"avg": 7.45}, False),  # shown 7.0 and 7.5
        ({"workload": 3.5}, {"workload": 3.7}, True),
        ({"workload": 3.5}, {"workload": 3.8}, False),  # 0.3, not 0.29999
        ({"passed": 90}, {"passed": 94}, True),
        ({"passed": 90}, {"passed": 95}, False),
    ],
)
def test_about_the_same(low: dict[str, float], high: dict[str, float], same: bool) -> None:
    got = in_short([course("A", **low), course("B", **high)])  # type: ignore[arg-type]
    assert got is not None
    assert ("about the same" in got.en) is same


def test_a_small_sample_is_never_used() -> None:
    few_grades = course("02451", 12.0, 3.0, 100, students=29)
    few_answers = course("02452", 4.0, 1.0, 50, votes=29)
    assert in_short([few_grades, course("02453", 5.0, 4.0, 60)]) == InShort(
        en="02451 has the lightest workload.", da="02451 har den letteste arbejdsbyrde."
    )
    assert in_short([few_grades, few_answers]) is None


def test_courses_that_lead_together_are_both_named() -> None:
    got = in_short(
        [course("A", 9.0, 3.0), course("B", 8.8, 3.1), course("C", 5.0, 4.5, periods=("spring",))]
    )
    assert got is not None
    assert got.en == "A and B have the highest grades. A and B have the lightest workload."
    assert got.da == ("A og B har de højeste karakterer. A og B har den letteste arbejdsbyrde.")


def test_teaching_names_courses_that_share_a_period_together() -> None:
    got = in_short(
        [
            course("A", periods=("spring", "autumn")),
            course("B", periods=("jan",)),
            course("C", periods=("autumn", "spring")),
            course("D", periods=()),  # not known: left out
        ]
    )
    assert got == InShort(
        en="A and C run in autumn and spring, B in January.",
        da="A og C kører om efteråret og om foråret, B i januar.",
    )


def test_it_says_which_numbers_it_names_courses_for() -> None:
    # The page never calls such a line "the same". A third fact that is not told is not named.
    told = in_short([course("A", 9.0, 2.5, 99), course("B", 7.0, 3.5, 60)])
    assert told is not None
    assert told.named == ("avg_grade", "workload")
    alike = in_short([course("A", 7.0, 3.0, 90), course("B", 7.0, 3.0, 90, ("spring",))])
    assert alike is not None
    assert alike.named == ()


def test_nothing_to_say() -> None:
    assert in_short([course("A"), course("B")]) is None  # same period, no numbers
    assert in_short([course("A", 7.0, 3.0, 90)]) is None  # one course
    assert in_short([course(c, 7.0) for c in "ABCDE"]) is None  # more than four
