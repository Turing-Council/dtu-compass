"""studieplan.dtu.dk paste parsing (REC-06).

studieplan.dtu.dk only exports a PDF, so students paste text copied out of it.
`studieplan_pdf_en.txt` is that text from a real export, anonymised (#55). The other fixtures are
SYNTHETIC: plausible pastes written by hand. The parser is written to cope with layout drift, so
these cover the shapes it claims to handle.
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


def test_real_pdf_export_text_en() -> None:
    """studieplan.dtu.dk only exports a PDF; this is text copied out of a real one (anonymised).

    The status "Signed up" breaks across lines, wrapped titles push the slot and status onto a
    line of their own, and courses not yet signed up for have no status at all.
    """
    result = parse((FIXTURES / "studieplan_pdf_en.txt").read_text())
    assert rows(result) == [
        ("02203", "2026-autumn", "enrolled", None),
        ("02201", "2026-autumn", "enrolled", None),
        ("38106", "2026-autumn", "enrolled", None),
        ("02207", "2026-autumn", "enrolled", None),
        ("12105", "2026-autumn", "enrolled", None),  # status two lines below the code
        ("38400", "2027-jan", "enrolled", None),
        ("02214", "2027-spring", None, None),
        ("02280", "2027-spring", None, None),
        ("02225", "2027-spring", None, None),
        ("34755", "2027-spring", None, None),
        ("34752", "2027-aug", None, None),
        ("02226", "2027-autumn", None, None),
        ("30021", "2027-autumn", None, None),
        ("34365", "2027-autumn", None, None),
        ("02267", "2028-jan", None, None),
        ("34374", "2028-spring", None, None),
        ("22058", "2028-spring", None, None),
    ]
    # Layout lines (headers, bare ECTS, totals, legend) are skipped silently; only the thesis row,
    # which has no course code, is genuinely unknown.
    assert result.unrecognised == ("Thesis 30",)
    # the header with the student's name is never echoed back
    assert not any("Student Name" in line or "s000000" in line for line in result.unrecognised)


def test_pdf_export_text_da_synthetic() -> None:
    """SYNTHETIC: the English export above with what the Danish UI would plausibly print."""
    result = parse((FIXTURES / "studieplan_pdf_da.txt").read_text())
    assert rows(result) == [
        ("02203", "2026-autumn", "enrolled", None),
        ("12105", "2026-autumn", "enrolled", None),
        ("38400", "2027-jan", "enrolled", None),
        ("02214", "2027-spring", None, None),
        ("34752", "2027-aug", None, None),
        ("22058", "2028-spring", None, None),
    ]
    assert result.unrecognised == ("Speciale 30",)


def test_a_status_on_its_own_line_belongs_to_the_row_above() -> None:
    text = "Autumn 2026\n02101 Intro (Polytechnical\nFoundation)\nE7 Signed\nup\n02105 Algo\n"
    assert rows(parse(text)) == [
        ("02101", "2026-autumn", "enrolled", None),
        ("02105", "2026-autumn", None, None),
    ]
    # a row with its own status keeps it; the next status-only line is a heading again
    text = "02101 Intro Passed\nEnrolled\n02105 Algo\n"
    assert rows(parse(text)) == [("02101", None, "passed", None), ("02105", None, "enrolled", None)]


def test_status_headings_in_a_row_are_not_shifted_onto_the_row_above() -> None:
    assert rows(parse("Passed\n01005 A\n02105 B\nFailed\n02110 C\n")) == [
        ("01005", None, "passed", None),
        ("02105", None, "passed", None),
        ("02110", None, "failed", None),
    ]
    assert rows(parse("Planned\n02101 A\nEnrolled\n02102 B\n02103 C\n")) == [
        ("02101", None, "planned", None),
        ("02102", None, "enrolled", None),
        ("02103", None, "enrolled", None),
    ]
    # With only a term heading in force, a bare status belongs to the last row (PDF layout).
    assert rows(parse("Autumn 2024\n01005 A\n02105 B\nPassed\n02110 C\n")) == [
        ("01005", "2024-autumn", None, None),
        ("02105", "2024-autumn", "passed", None),
        ("02110", "2024-autumn", None, None),
    ]


def test_a_status_heading_with_credits_is_still_a_heading() -> None:
    assert rows(parse("Passed (35 ECTS)\n01005 A\n02105 B\nPlanned (10 ECTS)\n02110 C\n")) == [
        ("01005", None, "passed", None),
        ("02105", None, "passed", None),
        ("02110", None, "planned", None),
    ]
    assert rows(parse("Bestået - 35 ECTS\n01005 A\n")) == [("01005", None, "passed", None)]
    # but a wrapped programme name ending in the plan's credit total is not a status
    result = parse("MSc Eng in Computer Science and\nEngineering 120 ECTS planned\n02101 A\n")
    assert rows(result) == [("02101", None, None, None)]


def test_the_student_name_and_id_are_never_echoed_back() -> None:
    pastes = [
        "Studyplan for Anders Peter Hansen\nChristensen (s123456)\non the study MSc\n02101 A\n",
        "Studyplan for\nAnders Hansen\non the study MSc\n02101 A\n",  # split after "for"
        "Studyplan for\nAnders (s123456)\n02101 A\n",
        "Studyplan\u00a0for Anders\u00a0Hansen\n02101 A\n",  # non-breaking spaces from the PDF
        "Studieplan\tfor  Anders Hansen\npå studiet Civilingeniør\n02101 A\n",
        "Some header\nAnders Hansen s123456\n02101 A\n",  # an id anywhere drops the line
    ]
    for text in pastes:
        result = parse(text)
        assert rows(result) == [("02101", None, None, None)], text
        leaked = [w for w in ("Anders", "Hansen", "Christensen", "123456") if w in str(result)]
        assert not leaked, text


def test_a_status_line_under_a_row_keeps_its_grade() -> None:
    assert rows(parse("02101 A\nPassed Grade: 10\n")) == [("02101", None, "passed", 10)]


def test_an_unrecognised_line_closes_the_row() -> None:
    assert rows(parse("02101 A\nSome note\nPassed\n02105 B\n")) == [
        ("02101", None, None, None),
        ("02105", None, "passed", None),
    ]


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
