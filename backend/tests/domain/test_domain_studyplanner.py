"""studieplan.dtu.dk paste parsing (REC-06).

The fixtures in tests/fixtures/studyplanner are SYNTHETIC: plausible pastes written by hand, not
copies of a real page (whose exact layout we have not captured). The parser is written to cope
with layout drift, so these cover the shapes it claims to handle.
"""

from pathlib import Path

from dtuca.domain.plan import Status
from dtuca.domain.studyplanner import (
    MAX_TEXT_CHARS,
    MAX_UNRECOGNISED,
    ParseResult,
    parse_study_planner_text,
)

FIXTURES = Path(__file__).parent.parent / "fixtures" / "studyplanner"
P, E, F, PL = Status.PASSED, Status.ENROLLED, Status.FAILED, Status.PLANNED


def parse(text: str) -> ParseResult:
    return parse_study_planner_text(text)


def rows(r: ParseResult) -> list[tuple[str, str | None, str | None, int | None]]:
    return [
        (i.code, str(i.term) if i.term else None, i.status.value if i.status else None, i.grade)
        for i in r.items
    ]


def test_english_semester_list_with_grades_and_a_retake() -> None:
    result = parse((FIXTURES / "semester_list_en.txt").read_text())
    assert rows(result) == [
        ("01001", "2023-autumn", "passed", 7),
        ("02101", "2023-autumn", "passed", 10),
        ("02105", "2023-autumn", "passed", 4),
        ("01017", "2024-jan", "passed", 12),
        ("01002", "2024-spring", "failed", None),
        ("02157", "2024-spring", "passed", 7),
        ("KU181", "2024-spring", "passed", 2),  # a code with letters
        ("01002", "2024-autumn", "enrolled", None),  # the retake is a second item
        ("02110", "2024-autumn", "enrolled", None),
        ("02148", "2025-spring", "planned", None),
    ]
    assert result.unrecognised == (
        "Study Planner",
        "Bachelor of Science in Engineering (Software Technology)",
        "Total: 60 ECTS",
        "Print this page",
    )


def test_danish_headings_statuses_and_grades() -> None:
    assert rows(parse((FIXTURES / "danish_rows.txt").read_text())) == [
        ("02101", "2022-autumn", "passed", 10),
        ("01005", "2022-autumn", "failed", None),  # "Ikke bestået" is not "bestået"
        ("01005", "2023-spring", "passed", -3),
        ("02105", "2023-spring", "passed", 0),
        ("31002", "2023-autumn", "enrolled", None),
        ("26120", "2024-jun", "planned", None),
    ]


def test_semester_codes_loose_layout_and_unknowns_stay_null() -> None:
    result = parse((FIXTURES / "flat_paste.txt").read_text())
    assert rows(result) == [
        ("02105", "2024-autumn", "passed", None),
        ("02110", "2025-spring", "enrolled", None),
        ("KU181", "2025-spring", None, None),  # two codes on one line share its term
        ("02157", "2025-spring", None, None),
        ("42137", None, "planned", None),  # "Semester 7" forgets the term
    ]
    assert result.unrecognised == ("Courses", "Add course")


def test_a_heading_without_codes_sets_term_and_status_for_what_follows() -> None:
    result = parse("E24\nPassed courses\n02101\nku181 Cognitive\nSpring 2025\nPlanned\n02157\n")
    assert rows(result) == [
        ("02101", "2024-autumn", "passed", None),
        ("KU181", "2024-autumn", "passed", None),
        ("02157", "2025-spring", "planned", None),
    ]
    assert not result.unrecognised


def test_a_line_status_beats_the_heading_status_and_a_line_term_beats_the_heading_term() -> None:
    text = "Passed\nAutumn 2023\n02101 Intro Enrolled\n02105 Algo Spring 2024 Failed\n"
    assert rows(parse(text)) == [
        ("02101", "2023-autumn", "enrolled", None),
        ("02105", "2024-spring", "failed", None),
    ]


def test_ects_next_to_a_number_is_never_a_grade() -> None:
    assert rows(parse("02101 Intro 12 ECTS Passed\n02105 Algo Passed 10 5 ECTS\n"))[0][3] is None
    assert rows(parse("02101 Intro 12 ECTS Passed\n02105 Algo Passed 10 5 ECTS\n"))[1][3] == 10
    assert rows(parse("02101 Intro 7 Mathematics 4 weeks\n"))[0][3] is None  # no status, no grade


def test_the_same_row_twice_is_one_item_and_nothing_is_invented() -> None:
    assert rows(parse("02101 Intro passed\n02101 Intro passed\n")) == [
        ("02101", None, "passed", None)
    ]
    assert parse("").items == () and parse("   \n\n").unrecognised == ()
    assert parse("Hello there\n99 bottles\n").items == ()


def test_input_is_capped_and_unrecognised_lines_are_trimmed() -> None:
    filler = "x" * 100 + "\n"
    late = "02101\n"
    text = filler * (MAX_TEXT_CHARS // len(filler)) + late  # the code lies past the cap
    result = parse(text)
    assert result.items == ()
    assert len(result.unrecognised) == MAX_UNRECOGNISED
    assert len(parse("y" * 500).unrecognised[0]) == 200
