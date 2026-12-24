from datetime import date

import pytest

from dtuca.domain.terms import (
    Period,
    Term,
    academic_year_terms,
    next_term,
    parse_academic_year,
    parse_term,
    realign_year,
    semester_index,
    span_terms,
    term_from_eval_period,
    term_from_exam_period,
    term_from_semester_code,
)

ALL = ["2027-autumn", "2028-jan", "2028-spring", "2028-jun", "2028-jul", "2028-aug"]


def test_term_roundtrip_and_order() -> None:
    terms = [parse_term(s) for s in ALL]
    assert all(t is not None for t in terms)
    assert [str(t) for t in terms] == ALL
    assert terms == sorted(terms, key=lambda t: t.ordinal if t else 0)
    first, second = parse_term("2027-autumn"), parse_term("2028-jan")
    assert first is not None
    assert second is not None
    assert first < second <= second
    assert second > first


def test_term_comparison_with_other_type_raises() -> None:
    with pytest.raises(TypeError):
        _ = Term(2027, Period.AUTUMN) < 3


@pytest.mark.parametrize(
    "raw", ["2027-winter", "27-autumn", "autumn", "", "0000-spring", "0999-jan"]
)
def test_parse_term_rejects_malformed(raw: str) -> None:
    assert parse_term(raw) is None


def test_every_accepted_term_can_be_read_again() -> None:
    """What is stored is ``str(term)``: a plan with a term nobody can read is lost."""
    for year in range(10_000):
        for period in Period:
            if t := parse_term(f"{year:04d}-{period}"):
                assert parse_term(str(t)) == t


def test_parse_term_is_lenient_about_case_and_space() -> None:
    assert parse_term(" 2027-Autumn ") == Term(2027, Period.AUTUMN)


def test_ordinal_roundtrip_and_shift() -> None:
    t = Term(2027, Period.AUTUMN)
    assert Term.from_ordinal(t.ordinal) == t
    assert [str(t + i) for i in range(6)] == ALL
    assert str(t + 6) == "2028-autumn"
    assert str(t + 7) == "2029-jan"
    assert Term(2028, Period.AUG) + 1 == Term(2028, Period.AUTUMN)


def test_academic_year() -> None:
    assert [str(t) for t in academic_year_terms(2027)] == ALL
    assert {t.academic_year for t in academic_year_terms(2027)} == {"2027-2028"}
    assert parse_academic_year("2024-2025") == 2024
    assert parse_academic_year("2024/25") == 2024
    assert parse_academic_year("2024-25") == 2024
    assert parse_academic_year("2024-2026") is None
    assert parse_academic_year("junk") is None


@pytest.mark.parametrize(
    ("term", "code", "exam"),
    [
        ("2024-autumn", "E24", "Winter-2024"),
        ("2025-jan", "E24", "Winter-2024"),
        ("2025-spring", "F25", "Summer-2025"),
        ("2025-jun", "F25", "Summer-2025"),
        ("2025-jul", "F25", "Summer-2025"),
        ("2025-aug", "F25", "Summer-2025"),
    ],
)
def test_semester_and_exam_period_names(term: str, code: str, exam: str) -> None:
    t = parse_term(term)
    assert t is not None
    assert t.semester_code == code
    assert t.exam_period_name == exam


def test_semester_codes_to_terms() -> None:
    assert term_from_semester_code("E24") == Term(2024, Period.AUTUMN)
    assert term_from_semester_code("f 25") == Term(2025, Period.SPRING)
    assert term_from_semester_code("E-23") == Term(2023, Period.AUTUMN)
    assert term_from_semester_code("X24") is None
    assert term_from_exam_period("Winter-2024") == Term(2024, Period.AUTUMN)
    assert term_from_exam_period("summer-2025") == Term(2025, Period.SPRING)
    assert term_from_exam_period("Autumn-2025") is None


def test_span_terms() -> None:
    assert [str(t) for t in span_terms(Term(2028, Period.SPRING), 2)] == ["2028-spring", "2028-jun"]
    assert span_terms(Term(2028, Period.SPRING), 0) == []


@pytest.mark.parametrize(
    ("code", "expected"),
    [
        ("E-24-13", "2024-autumn"),
        ("E-24-03", "2025-jan"),
        ("F-25-13", "2025-spring"),
        ("F-25-03JUN", "2025-jun"),
        ("f-25-03jul", "2025-jul"),
        ("F-25-03AUG", "2025-aug"),
        (" E-19-13 ", "2019-autumn"),
    ],
)
def test_term_from_eval_period(code: str, expected: str) -> None:
    term = term_from_eval_period(code)
    assert term is not None and str(term) == expected


@pytest.mark.parametrize(
    "code", ["", "F26", "E-24", "E-24-03JUN", "F-25-13JUN", "F-25-03", "X-25-13", "E-24-23"]
)
def test_term_from_eval_period_rejects_unknown(code: str) -> None:
    assert term_from_eval_period(code) is None


def test_span_terms_main_only_steps_through_the_13_week_periods() -> None:
    autumn, spring = Term(2027, Period.AUTUMN), Term(2028, Period.SPRING)
    assert span_terms(autumn, 3, main_only=True) == [autumn, spring, Term(2028, Period.AUTUMN)]
    assert span_terms(spring, 2, main_only=True) == [spring, Term(2028, Period.AUTUMN)]
    assert span_terms(autumn, 2) == [autumn, Term(2028, Period.JAN)]  # consecutive by default
    jan = Term(2028, Period.JAN)
    assert span_terms(jan, 2, main_only=True) == [jan, Term(2028, Period.SPRING)]
    assert span_terms(autumn, 0, main_only=True) == []


@pytest.mark.parametrize(
    ("start", "new_start", "term", "expected"),
    [
        # same period: every item moves by the years between the starts
        ("2027-autumn", "2029-autumn", "2027-autumn", "2029-autumn"),
        ("2027-autumn", "2029-autumn", "2028-jan", "2030-jan"),
        ("2027-autumn", "2029-autumn", "2028-aug", "2030-aug"),
        ("2027-autumn", "2027-autumn", "2028-spring", "2028-spring"),
        ("2027-autumn", "2026-autumn", "2027-autumn", "2026-autumn"),  # earlier works too
        # a spring start for an autumn template: the autumn semester has passed
        ("2027-autumn", "2028-spring", "2027-autumn", "2028-autumn"),
        ("2027-autumn", "2028-spring", "2028-jan", "2029-jan"),
        ("2027-autumn", "2028-spring", "2028-spring", "2028-spring"),
        ("2027-autumn", "2028-spring", "2028-jun", "2028-jun"),
        ("2027-autumn", "2028-spring", "2028-autumn", "2029-autumn"),  # second year, same rule
        ("2027-autumn", "2030-spring", "2028-spring", "2030-spring"),
        # a spring template starting in autumn: whole years only
        ("2028-spring", "2028-autumn", "2028-spring", "2029-spring"),
        ("2028-spring", "2028-autumn", "2028-autumn", "2029-autumn"),
    ],
)
def test_realign_year(start: str, new_start: str, term: str, expected: str) -> None:
    a, b, t = parse_term(start), parse_term(new_start), parse_term(term)
    assert a is not None and b is not None and t is not None
    moved = realign_year(t, a, b)
    assert str(moved) == expected and moved.period is t.period  # a course keeps its period


def test_semester_index_counts_semesters() -> None:
    a, b = parse_term("2027-autumn"), parse_term("2028-spring")
    assert a is not None and b is not None
    assert semester_index(b) - semester_index(a) == 1


@pytest.mark.parametrize(
    ("day", "term"),
    [
        ("2026-12-24", "2027-jan"),
        ("2027-01-01", "2027-spring"),  # January has begun
        ("2027-02-15", "2027-jun"),
        ("2027-05-31", "2027-jun"),
        ("2027-06-01", "2027-jul"),
        ("2027-07-20", "2027-aug"),
        ("2027-08-31", "2027-autumn"),
        ("2027-09-01", "2028-jan"),
    ],
)
def test_the_next_term_is_the_first_that_has_not_begun(day: str, term: str) -> None:
    assert str(next_term(date.fromisoformat(day))) == term
