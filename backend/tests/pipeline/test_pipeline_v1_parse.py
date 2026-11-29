"""v1 parsers (pure), on excerpts of the real files in tests/fixtures/v1/."""

import re
from pathlib import Path

import pytest

from dtuca.domain.metrics import grade_counts_from_labels
from dtuca.pipeline.normalise import fields as f
from dtuca.pipeline.normalise.stats import eval_counts
from dtuca.pipeline.sources.v1 import files
from dtuca.pipeline.sources.v1.parse import (
    V1FormatError,
    _ects,
    _study_lines,
    parse_archive_json,
    parse_evals_csv,
    parse_grades_csv,
    parse_info_csv,
    parse_orbit_json,
    parse_teachers,
)

V1_FIXTURES = Path(__file__).parents[1] / "fixtures" / "v1"


def fx(name: str) -> str:
    return (V1_FIXTURES / name).read_text(encoding="utf-8")


# --- no code from the dataset ever runs ---------------------------------------------------


def test_nothing_in_dtuca_loads_pickles_or_runs_dataset_text() -> None:
    """The .pkl files next to the CSVs run code when loaded (issue #46); no deserialiser or
    evaluator that does is used anywhere in dtuca/."""
    source = Path(__file__).parents[2] / "dtuca"
    forbidden = re.compile(
        r"pickle|\.pkl\b|marshal|shelve|\bdill\b|joblib|yaml\.load|\b(?:eval|exec)\s*\(", re.I
    )
    offenders = [
        str(p.relative_to(source))
        for p in source.rglob("*.py")
        if forbidden.search(p.read_text(encoding="utf-8"))
    ]
    assert offenders == []


def test_only_csv_and_json_at_a_full_commit_sha_can_be_addressed() -> None:
    for name in ("scraped_info_2022_2023.pkl", "scraped_grades_F23.pickle", "../x.csv", "a/b.json"):
        with pytest.raises(ValueError, match="not a v1 CSV/JSON"):
            files.url(name, files.COMMIT)
    for commit in ("main", "v1.0", files.COMMIT[:12], files.COMMIT.upper(), files.COMMIT + "0", ""):
        with pytest.raises(ValueError, match="40-character commit SHA"):
            files.url("scraped_grades_F23.csv", commit)
    assert files.url("scraped_grades_F23.csv", files.COMMIT).endswith(
        f"/{files.COMMIT}/scraped_data/scraped_grades_F23.csv"
    )


def test_the_manifest_lists_every_file_of_the_pinned_years() -> None:
    pin = files.pinned()
    years = [f"{y}-{y + 1}" for y in range(2020, 2027)]
    assert pin.commit == files.COMMIT and pin.expected(years) == files.names_for(years)
    assert len(pin.files) == 49 and all(
        re.fullmatch(r"[0-9a-f]{64}", h) for h in pin.files.values()
    )
    assert pin.expected(["2030-2031"]) == []  # v1 has nothing for years it does not cover
    assert files.pin_for(files.COMMIT) == pin
    with pytest.raises(ValueError, match="no manifest for commit"):
        files.pin_for("0" * 40)
    with pytest.raises(ValueError, match="40-character"):
        files.pin_for("main")


def test_file_names_of_a_year() -> None:
    assert files.semesters("2020-2021") == ["E20", "F21"]
    assert files.names_for(["2022-2023"]) == [
        "scraped_info_2022_2023.csv",
        "archived_courses_2022_2023.json",
        "scraped_orbit_2022_2023.json",
        "scraped_grades_E22.csv",
        "scraped_evals_E22.csv",
        "scraped_grades_F23.csv",
        "scraped_evals_F23.csv",
    ]


# --- course info --------------------------------------------------------------------------


@pytest.fixture(scope="module")
def info_2022() -> dict[str, object]:
    titles = parse_archive_json(fx("archived_courses_2022_2023.json"), "2022-2023")
    parsed = parse_info_csv(fx("scraped_info_2022_2023.csv"), "2022-2023", titles)
    assert parsed.failed == []
    return {"courses": parsed.records.courses, "phonebook": parsed.records.phonebook}


def test_info_row_becomes_a_course_record(info_2022: dict[str, object]) -> None:
    courses = info_2022["courses"]
    assert isinstance(courses, dict)
    assert sorted(courses) == ["01005", "01020", "01034", "02105", "02223", "KU002"]
    r = courses["02105"]
    assert r.title_en == "Algorithms and Data Structures 1"  # from the archive file
    assert r.academic_year_raw == "2022/2023"
    assert (r.title_da, r.ects_raw, r.language_raw) == (
        "Algoritmer og datastrukturer 1",
        "5",
        "English",
    )
    assert r.course_type_raw == "BSc\nOffered as a single course"  # v1 glued the two lines
    assert f.levels(r.course_type_raw) == ["BSc"]
    assert r.schedule_raw == "Spring F2B (Thurs 8-12)"
    assert r.evaluation_raw == "7 step scale , external examiner"
    assert r.not_applicable_together_with_raw == "02326"
    assert r.last_updated_raw == "29. juli, 2022"
    assert r.study_lines == []  # v1 has no study lines before 2026-2027
    assert r.description_untrusted and "fundamental concepts" in r.description_untrusted


def test_v1_placeholders_never_survive_as_values(info_2022: dict[str, object]) -> None:
    courses = info_2022["courses"]
    assert isinstance(courses, dict)
    r = courses["02105"]
    assert (r.remarks_untrusted, r.highlighted_message_untrusted) == (None, None)  # "None"
    assert (r.previous_course_raw, r.recommended_prerequisites_raw) == (None, None)  # empty cells
    assert r.mandatory_prerequisites_raw is None
    for code, rec in courses.items():
        for name, value in rec.model_dump().items():
            for text in value if isinstance(value, list) else [value]:
                if isinstance(text, str):
                    assert text.strip().casefold() not in f.SENTINELS, (code, name, text)


def test_html_sections_go_through_the_allow_list(info_2022: dict[str, object]) -> None:
    courses = info_2022["courses"]
    assert isinstance(courses, dict)
    objectives = courses["02105"].learning_objectives_untrusted
    assert objectives is not None and objectives.startswith("A student who has met")
    assert "<br>" in objectives and "<script" not in objectives
    bad = fx("scraped_info_2022_2023.csv").replace(
        "A student who has met",
        "<script>alert(1)</script><b onclick=x>A student</b> who has met",
        1,
    )
    parsed = parse_info_csv(bad, "2022-2023")
    cleaned = parsed.records.courses["02105"].learning_objectives_untrusted
    assert cleaned is not None and "script" not in cleaned and "onclick" not in cleaned


def test_ects_misread_as_a_thousands_number_is_repaired(info_2022: dict[str, object]) -> None:
    courses = info_2022["courses"]
    assert isinstance(courses, dict)
    assert courses["02223"].ects_raw == "7,5"  # v1 wrote 75
    assert courses["01005"].ects_raw == "20"
    for raw, expected in {
        "75": "7,5",
        "25": "2,5",
        "125": "12,5",
        "175": "17,5",
        "45": "4,5",
        "05": "0,5",
        "15": "15",  # ambiguous with 1,5: kept
        "20": "20",
        "30": "30",
        "5": "5",
        "0": "0",
        "": None,
        "None": None,
        "No data": None,
        "7,5": "7,5",
    }.items():
        assert _ects(raw) == expected, raw


def test_teachers_come_from_the_year_specific_cells_not_the_current_pictures(
    info_2022: dict[str, object],
) -> None:
    courses = info_2022["courses"]
    assert isinstance(courses, dict)

    def people(code: str) -> list[tuple[str, str, str | None]]:
        return [(t.name, t.role, t.email) for t in courses[code].teachers]

    assert people("02105") == [
        ("Philip Bille", "main", "phbi@dtu.dk"),
        ("Inge Li Gørtz", "co", "inge@dtu.dk"),
    ]
    # NO_DATA in the picture columns says nothing about who taught that year
    assert next(n for n, _, _ in people("01005")) == "Ulrik Engelund Pedersen"
    assert len(people("01034")) >= 3
    phonebook = info_2022["phonebook"]
    assert isinstance(phonebook, dict)
    assert phonebook["philip bille"] == {"53341"}  # the id inside the portrait URL


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Philip Bille , Ph. (+45)\xa04525 3647 , phbi@dtu.dk", [("Philip Bille", "phbi@dtu.dk")]),
        (
            "Karsten Schmidt , ksch@dtu.dk  Michael Pedersen , Lyngby Campus, Building 303B, "
            "Ph. (+45)\xa04525 3012 , micp@dtu.dk",
            [("Karsten Schmidt", "ksch@dtu.dk"), ("Michael Pedersen", "micp@dtu.dk")],
        ),
        (  # a person without e-mail ends at the phone number
            "Mette Flindt , Ph. (+45)\xa04525 6118 Mathew Jon Rushton , matru@dtu.dk",
            [("Mette Flindt", None), ("Mathew Jon Rushton", "matru@dtu.dk")],
        ),
        ("Ida Stub Johansson (Primary contact person) , Lyngby", [("Ida Stub Johansson", None)]),
        ("Jens Hjortkj&#230;r , jhjort@dtu.dk", [("Jens Hjortkjær", "jhjort@dtu.dk")]),
        ("Name Only", [("Name Only", None)]),
        ("", []),
        ("None", []),
        ("NO_DATA", []),
    ],
)
def test_parse_teachers(raw: str, expected: list[tuple[str, str | None]]) -> None:
    assert [(t.name, t.email) for t in parse_teachers(raw, "co")] == expected


def test_study_lines_are_a_list_of_strings_or_unknown() -> None:
    parsed = parse_info_csv(fx("scraped_info_2026_2027.csv"), "2026-2027")
    lines = parsed.records.courses["KU101"].study_lines
    assert lines and all(isinstance(x, str) and x for x in lines)
    assert _study_lines("[ ]") == []
    assert _study_lines("[ 'a', 'b &amp; c' ]") == ["a", "b & c"]
    for bad in ("", "None", "__import__('os').getcwd()", "[1, 2]", "['a', ", "x" * 30_000):
        assert _study_lines(bad) is None


def test_info_defects_are_reported_per_row() -> None:
    text = fx("scraped_info_2022_2023.csv")
    lines = text.splitlines()
    junk = lines[0] + "\n" + lines[1].replace("02105", "x y", 1) + "\n" + lines[2] + "\n" + lines[2]
    parsed = parse_info_csv(junk + "\n", "2022-2023")
    assert [(k, why) for k, why in parsed.failed] == [
        ("x y", "not a course code"),
        ("01005", "duplicate row"),
    ]
    assert list(parsed.records.courses) == ["01005"]
    with pytest.raises(V1FormatError, match="missing columns"):
        parse_info_csv("COURSE,Foo\n02105,1\n", "2022-2023")
    with pytest.raises(V1FormatError, match="empty"):
        parse_info_csv("", "2022-2023")


def test_archive_titles() -> None:
    titles = parse_archive_json(fx("archived_courses_2022_2023.json"), "2022-2023")
    assert titles["KU002"] and titles["02105"] == "Algorithms and Data Structures 1"
    with pytest.raises(V1FormatError):
        parse_archive_json(fx("archived_courses_2022_2023.json"), "2021-2022")
    with pytest.raises(V1FormatError):
        parse_archive_json("not json", "2022-2023")


# --- grades -------------------------------------------------------------------------------


def test_grades_counts_floats_pass_fail_and_no_data() -> None:
    parsed = parse_grades_csv(fx("scraped_grades_F23.csv"), "F23")
    assert parsed.failed == []
    g = parsed.records
    # 02105: absent counts, the two pass/fail columns are "No data" (missing, not zero)
    assert g["02105"] is not None
    assert g["02105"].counts == {
        "12": 45, "10": 71, "7": 97, "4": 52, "02": 40, "00": 60, "-3": 8, "Ej mødt": 42,
    }  # fmt: skip
    # pandas wrote some columns as floats: 106.0 -> 106; an explicit 0.0 is a count of zero
    assert g["01005"] is not None and g["01005"].counts["12"] == 106
    assert g["01005"].counts["00"] == 0 and g["01005"].counts["Ikke bestået"] == 174
    # pass/fail course
    assert g["62024"] is not None
    assert g["62024"].counts == {"Bestået": 46, "Ikke bestået": 0, "Ej mødt": 1}
    # the labels are the ones the domain knows
    labelled: dict[object, int | None] = dict(g["02105"].counts.items())
    counts, unknown = grade_counts_from_labels(labelled)
    assert unknown == () and counts.total == 45 + 71 + 97 + 52 + 40 + 60 + 8 + 42


def test_all_no_data_is_unknown_never_hidden() -> None:
    """v1 wrote the same row for "grades hidden (<= 3 students)" and for "no exam": we cannot
    tell, so neither is reported as hidden (hidden only comes from our own fetch)."""
    g = parse_grades_csv(fx("scraped_grades_F23.csv"), "F23").records
    assert g["KU002"] is None and g["01017"] is None
    assert all(r is None or r.hidden is False for r in g.values())


def test_grades_bad_cells_and_wrong_semester() -> None:
    text = fx("scraped_grades_F23.csv")
    bad = text.replace("45,71,97", "45,seventy,97", 1)
    parsed = parse_grades_csv(bad, "F23")
    assert parsed.failed == [("02105", "bad count 'seventy'")]
    assert "02105" not in parsed.records and "01005" in parsed.records
    neg = parse_grades_csv(text.replace("45,71,97", "-45,71,97", 1), "F23")
    assert neg.failed and neg.failed[0][0] == "02105"
    with pytest.raises(V1FormatError, match="missing columns"):
        parse_grades_csv(text, "E22")


# --- evaluations --------------------------------------------------------------------------


def test_evals_become_a_synthetic_evaluation_per_course() -> None:
    parsed = parse_evals_csv(fx("scraped_evals_F23.csv"), "F23")
    assert parsed.failed == []
    assert sorted(parsed.records) == ["01005", "01020", "02105"]
    assert sorted(parse_evals_csv(fx("scraped_evals_E22.csv"), "E22").records) == ["01005"]  # empty
    counts = eval_counts(parsed.records["02105"])  # the normaliser reads it like a page
    assert counts is not None
    assert counts.learning == (0, 6, 20, 37, 37)
    assert counts.workload == (6, 18, 47, 23, 5)
    assert sum(counts.feedback or ()) == 100


@pytest.mark.parametrize(
    "cell",
    [
        "__import__('os').system('echo pwned')",
        "[1, 2, 3]",
        "[1, 2, 3, 4, -5]",
        "[1, 2, 3, 4, 5.5]",
        "[True, 0, 0, 0, 0]",
        "[1, 2, 3, 4, 5, 6]",
        "(1, 2, 3, 4, 5)",
        "[" + "1, " * 400 + "1]",
        "[[1], 2, 3, 4, 5]",
    ],
)
def test_eval_cells_that_are_not_five_counts_fail_the_row_and_run_nothing(cell: str) -> None:
    text = fx("scraped_evals_F23.csv")
    header, first = text.splitlines()[:2]
    code = first.split(",", 1)[0]
    bad = f'{header}\n{code},"{cell}",,,\n'
    parsed = parse_evals_csv(bad, "F23")
    assert [c for c, _ in parsed.failed] == [code] and parsed.records == {}


# --- orbit --------------------------------------------------------------------------------


def test_orbit_portraits() -> None:
    p = parse_orbit_json(fx("scraped_orbit_2022_2023.json"))
    assert p["Philip Bille"] and p["Philip Bille"].startswith("https://orbit.dtu.dk/files-asset/")
    text = """{
      "A": "https://orbit.dtu.dk/assets/no-portrait-473c6d005990baa1f418d9c668dcd4ec.png",
      "B": "http://orbit.dtu.dk/files-asset/1.jpg",
      "C": "https://evil.example/orbit.dtu.dk/files-asset/1.jpg",
      "D": "javascript:alert(1)",
      "E": "",
      "F": 5,
      "Kaj-&#197;ge H": "https://orbit.dtu.dk/files-asset/2/x.jpg?w=160&f=webp"
    }"""
    got = parse_orbit_json(text)
    assert got == {
        "A": None,
        "B": None,
        "C": None,
        "D": None,
        "E": None,
        "Kaj-Åge H": "https://orbit.dtu.dk/files-asset/2/x.jpg?w=160&f=webp",
    }
    with pytest.raises(V1FormatError):
        parse_orbit_json("[1]")
