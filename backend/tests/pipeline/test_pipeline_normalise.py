"""Normaliser: raw store -> release rows (CAT-01, 07..13, 17, PLAN-12); regressions §5 #14, #15."""

from datetime import UTC, datetime
from decimal import Decimal

import pytest

from dtuca.catalogue.payloads import CourseStats, CourseText, TermEvalCounts
from dtuca.domain.metrics import GradeCounts, GradeState
from dtuca.domain.terms import Period
from dtuca.pipeline import vocabulary
from dtuca.pipeline.corpus import load_corpus
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.normalise import fields as f
from dtuca.pipeline.normalise import normalise
from dtuca.pipeline.normalise.offering import (
    make_vocabulary,
    normalise_offering,
    person_id,
    study_line_category,
    study_line_row,
)
from dtuca.pipeline.normalise.rows import Issue, ReleaseRows, Row
from dtuca.pipeline.normalise.stats import (
    TermData,
    course_stats,
    predecessor_chain,
    with_predecessors,
)
from dtuca.pipeline.records import CourseRecord, Teacher

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


def study_vocabulary() -> dict[str, str]:
    return {
        r["raw_value"]: r["canonical_value"]
        for r in vocabulary.seed_rows()
        if r["kind"] == vocabulary.STUDY_LINE
    }


@pytest.fixture
def rows(pipeline_store: RawStore) -> ReleaseRows:
    return normalise(load_corpus(pipeline_store, YEARS), study_vocabulary())


def course(rows: ReleaseRows, code: str, year: str = "2026-2027") -> Row:
    (found,) = [c for c in rows.courses if (c["code"], c["academic_year"]) == (code, year)]
    return found


def record(**fields: str | None) -> CourseRecord:
    return CourseRecord(code="02105", title_en="Test", academic_year_raw="2026/2027", **fields)


def one(rec: CourseRecord) -> tuple[Row, list[Row], list[Row], list[Issue]]:
    issues: list[Issue] = []
    o = normalise_offering("2026-2027", "02105", rec, study_vocabulary(), issues)
    return o.course, o.edges, o.hints, issues


# --- info table -> course row ---------------------------------------------------------------


def test_course_row_from_a_saved_page(rows: ReleaseRows) -> None:
    c = course(rows, "02105")
    assert (c["title_en"], c["title_da"]) == (
        "Algorithms and Data Structures 1",
        "Algoritmer og datastrukturer 1",
    )
    assert c["ects"] == Decimal("5.0") and c["language"] == ["English"]
    assert c["level"] == ["BSc"] and c["campus"] == "Lyngby"
    assert c["department_code"] == "02"  # from the code prefix (CAT-10) ...
    assert c["department_name"] == "Department of Applied Mathematics and Computer Science"
    assert c["slots"] == ["F2B"] and c["offered_periods"] == ["spring"] and c["span_periods"] == 1
    assert c["schedule_groups"] == [["F2B"]]
    assert c["duration_weeks"] == 13
    assert (c["exam_form"], c["aids"]) == (["Written"], "No aid")
    assert (c["grading_scale"], c["examiner"]) == ("7-step", "External")
    assert c["exam_slot"] == "F2B" and c["exam_date_text"] == "F2B"
    assert c["point_lock_codes"] == ["02326"]
    assert c["discontinued"] is False


def test_decimal_comma_pass_fail_and_beng(rows: ReleaseRows) -> None:
    c = course(rows, "MA100")
    assert c["ects"] == Decimal("2.5")  # §5 #11: never 25 or 75
    assert (c["level"], c["grading_scale"], c["examiner"]) == (["BEng"], "pass/fail", "Internal")
    assert c["exam_slot"] is None and c["exam_date_text"] == "Ongoing evaluation"
    assert c["department_code"] == "62"  # MA, LY and 62 are one group (BEng)
    assert c["department_name"] == "Other courses"


def test_code_with_letters_and_unusual_schedule(rows: ReleaseRows) -> None:
    c = course(rows, "KU002")
    assert c["department_code"] == "KU" and c["campus"] == "Other"
    assert c["slots"] == ["E3A", "E3B", "E4A", "E4B"]
    assert c["schedule_groups"] == [["E3A", "E3B", "E4A", "E4B"]]  # "and": all attended
    assert c["duration_weeks"] is None and c["span_periods"] == 1  # "not following DTU's schedule"
    assert c["point_lock_codes"] == ["22208", "KU001"]


def test_missing_values_are_null_never_a_sentinel() -> None:
    c, edges, hints, issues = one(record(remarks_untrusted="<p>None</p>", aid_raw="No data"))
    assert c["title_da"] is None and c["ects"] is None and c["campus"] is None
    assert c["aids"] is None and c["exam_form"] == [] and c["slots"] == []
    assert CourseText.model_validate(c["text_json"]).remarks is None
    assert not edges and not hints
    assert issues == []  # a placeholder is absent, not an unknown value


def test_text_sections_are_html_safe_and_validate() -> None:
    c, *_ = one(
        record(
            description_untrusted="<p>Hello</p>",
            scope_and_form_raw="Lectures <script>x</script> & labs\nsecond line",
            assessment_raw="Written examination",
            exam_duration_raw="4 hours",
        )
    )
    text = CourseText.model_validate(c["text_json"])
    assert text.description == "<p>Hello</p>"
    assert (
        text.scope_and_form == "Lectures &lt;script&gt;x&lt;/script&gt; &amp; labs<br>second line"
    )
    assert text.exam == "Written examination<br>4 hours"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("BSc\nOffered as a single course", ["BSc"]),
        ("BScMSc", ["MSc"]),
        ("Deltidsdiplom", ["BEng"]),
        ("Part-time master", ["MSc"]),
        ("Parttime master", ["MSc"]),
        ("MSc", ["MSc"]),
        ("Ph.D.", ["PhD"]),
        ("BSc + MSc", ["BSc", "MSc"]),
    ],
)
def test_level_mappings(raw: str, expected: list[str]) -> None:
    assert f.levels(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("02101", ["02101"]),
        ("02101 and 02102", ["02101", "02102"]),
        ("02101/02102, KU181", ["02101", "02102", "KU181"]),
        ("02101, 02101 and 02105", ["02101"]),  # de-duplicated, own code dropped
        ("n/a", []),
        (None, []),
    ],
)
def test_previous_codes_split_on_and_slash_comma(raw: str | None, expected: list[str]) -> None:
    assert f.previous_codes(raw, "02105") == expected


# --- periods vs span (PLAN-12) ---------------------------------------------------------------


@pytest.mark.parametrize(
    ("periods", "duration", "offered", "span", "ambiguous"),
    [
        ((Period.SPRING,), "13 weeks", ["spring"], 1, False),
        ((Period.AUTUMN, Period.SPRING), "13 weeks", ["autumn", "spring"], 1, False),  # either
        ((Period.JUN,), "3 weeks", ["jun"], 1, False),
        ((Period.SPRING, Period.JUN), "13 weeks + 3 weeks", ["spring"], 2, False),  # spans both
        ((Period.AUTUMN, Period.JAN), "13 weeks + 3 weeks", ["autumn"], 2, False),
        # ADR-003: 13 + 13 is autumn then spring, stored as one start period and span 2
        ((Period.AUTUMN, Period.SPRING), "13 weeks + 13 weeks", ["autumn"], 2, False),
        ((Period.AUTUMN, Period.SPRING), "26 weeks", ["autumn"], 2, False),
        # other shapes keep their flag, also autumn only or spring only
        ((Period.AUTUMN,), "26 weeks", ["autumn"], 2, True),
        ((Period.SPRING,), "26 weeks", ["spring"], 2, True),
        ((Period.AUTUMN, Period.JUN), "26 weeks", ["autumn"], 2, True),
        ((Period.AUTUMN, Period.SPRING), "39 weeks", ["autumn", "spring"], 3, True),
        (
            (Period.AUTUMN, Period.JAN, Period.SPRING, Period.JUN),
            "26 weeks",
            ["autumn", "jan", "spring", "jun"],
            2,
            True,
        ),
        ((Period.SPRING,), "16 weeks", ["spring"], 2, True),
        ((Period.SPRING, Period.JUN), "16 weeks", ["spring"], 2, False),
        ((Period.SPRING,), "13 weeks + 3 weeks", ["spring"], 2, True),  # names one of two
        ((Period.AUTUMN, Period.SPRING), "13 weeks or 3 weeks", ["autumn", "spring"], None, True),
        ((), "13 weeks + 3 weeks", [], 2, False),  # unknown schedule never blocks
        (
            (Period.SPRING,),
            "[The course is not following DTUs normal Schedule]",
            ["spring"],
            1,
            False,
        ),
    ],
)
def test_offered_periods_vs_span(
    periods: tuple[Period, ...],
    duration: str,
    offered: list[str],
    span: int | None,
    ambiguous: bool,
) -> None:
    result = f.periods_and_span(periods, f.duration(duration))
    assert (result.offered, result.span, result.ambiguous is not None) == (
        offered,
        span,
        ambiguous,
    )


def test_autumn_plus_spring_is_not_flagged(rows: ReleaseRows) -> None:
    c, *_, issues = one(record(schedule_raw="Autumn + Spring", duration_raw="13 weeks + 13 weeks"))
    assert "ambiguous_span" not in [i.kind for i in issues]
    assert (c["offered_periods"], c["span_periods"], c["duration_weeks"]) == (["autumn"], 2, 26)


def test_ambiguous_span_is_flagged_not_blocking(rows: ReleaseRows) -> None:
    c, *_, issues = one(record(schedule_raw="Autumn + June", duration_raw="26 weeks"))
    assert [i.kind for i in issues] == ["ambiguous_span"]
    assert issues[0].severity == "warning" and c["span_periods"] == 2


# --- prerequisites (CAT-09, §5 #14) ------------------------------------------------------------


def test_bug14_mandatory_prerequisites_are_kept(rows: ReleaseRows) -> None:
    """Edges: from the required course to the one that requires it; one group = OR."""
    edges = {
        (e["from_code"], e["kind"], e["group_id"])
        for e in rows.prereq_edges
        if e["to_code"] == "02105" and e["academic_year"] == "2026-2027"
    }
    mandatory = {code: gid for code, kind, gid in edges if kind == "mandatory"}
    assert set(mandatory) == {"01904", "02326", "02312", "02324"}
    assert len(set(mandatory.values())) == 4  # dots are AND: four requirements
    # the page's real "Academic prerequisites": (02002/…/02102).(01017/01019) = two OR-groups
    recommended = {code: gid for code, kind, gid in edges if kind == "recommended"}
    first = {"02002", "02003", "02100", "02101", "02102"}
    assert set(recommended) == first | {"01017", "01019"}
    assert len({recommended[c] for c in first}) == 1
    assert recommended["01017"] == recommended["01019"] != recommended["02002"]


def test_bug14_no_digit_or_danish_letter_stripping() -> None:
    text = "02101/02102, KU181. Kendskab til matematik på 2. årgang æøå"
    _, edges, hints, _ = one(record(mandatory_prerequisites_raw=text))
    assert {(e["from_code"], e["kind"]) for e in edges} == {
        ("02101", "mandatory"),
        ("02102", "mandatory"),
        ("KU181", "mandatory"),
    }
    assert "Kendskab til matematik på 2" in [h["text"] for h in hints]
    assert "årgang æøå" in [h["text"] for h in hints]
    assert all(h["kind"] == "mandatory" for h in hints)


def test_prereq_group_ids_are_unique_per_offering_across_kinds() -> None:
    _, edges, _, _ = one(
        record(
            mandatory_prerequisites_raw="02101",
            academic_prerequisites_raw="01001/01002",
            recommended_prerequisites_raw="02102",
        )
    )
    by_group: dict[int, set[str]] = {}
    for e in edges:
        by_group.setdefault(e["group_id"], set()).add(e["kind"])
    assert all(len(kinds) == 1 for kinds in by_group.values()) and len(by_group) == 3
    assert {e["kind"] for e in edges} == {"mandatory", "recommended", "legacy"}


def test_a_course_never_requires_itself() -> None:
    _, edges, _, _ = one(record(mandatory_prerequisites_raw="02105/02101"))
    assert [e["from_code"] for e in edges] == ["02101"]


# --- teachers (CAT-07, §5 #15) -------------------------------------------------------------------


def test_bug15_each_year_has_its_own_teachers(rows: ReleaseRows) -> None:
    def teachers(year: str) -> list[tuple[str, str, int]]:
        found = [
            p for p in rows.course_persons if (p["code"], p["academic_year"]) == ("02105", year)
        ]
        return [(rows.persons[p["person_id"]]["name"], p["role"], p["position"]) for p in found]

    assert teachers("2026-2027") == [("Philip Bille", "main", 0), ("Inge Li Gørtz", "co", 1)]
    assert teachers("2025-2026") == [("Ole Gammel", "main", 0), ("Eva Gammel", "co", 1)]


def test_person_ids_are_stable() -> None:
    with_link = Teacher(
        name="A B",
        role="main",
        profile_url="http://www.dtu.dk/Service/Telefonbog.aspx?id=53341&type=person",
    )
    assert person_id(with_link) == "dtu-53341"
    assert person_id(Teacher(name="Søren Åkerström", role="co")) == "name-soeren-aakerstrom"
    assert person_id(Teacher(name="  søren  åkerström ", role="co")) == "name-soeren-aakerstrom"


# --- study lines (CAT-08) -----------------------------------------------------------------------


def test_study_lines_go_through_the_vocabulary(rows: ReleaseRows) -> None:
    names = {r["code"]: r["name"] for r in rows.study_lines.values()}
    assert names["bsc-data-science-and-management"] == "Data Science and Management"
    assert rows.study_lines["beng-healthcare-technology"]["level"] == "BEng"
    mine = {
        r["study_line_code"]
        for r in rows.course_study_lines
        if (r["code"], r["academic_year"]) == ("02105", "2026-2027")
    }
    assert "bsc-data-science-and-management" in mine and "bsc-software-technology" in mine
    assert not [i for i in rows.issues if i.kind == "unknown_study_line"]


def test_technological_core_spelling_maps_like_technology_core() -> None:
    """DTU's 2026-2027 pages also write "Technological Core Courses" (seen on 20 offerings)."""
    vocab = study_vocabulary()
    assert (
        vocab["Technological Core Courses, Life Science and Technology"]
        == vocab["Technology Core Courses, Life Science and Technology"]
        == "BSc, Human Life Science Engineering"
    )
    rec = record().model_copy(
        update={"study_lines": ["Technological Core Courses, Life Science and Technology"]}
    )
    issues: list[Issue] = []
    out = normalise_offering("2026-2027", "02105", rec, make_vocabulary(vocab), issues)
    assert not issues and out.course["code"] == "02105"


def test_unknown_study_line_is_an_error_not_a_guess() -> None:
    rec = record()
    rec = rec.model_copy(update={"study_lines": ["Underwater Basket Weaving (BSc)", "Mandatory"]})
    issues: list[Issue] = []
    o = normalise_offering("2026-2027", "02105", rec, {"mandatory": ""}, issues)
    assert o.study_lines == []  # "" canonical = not a study line, silently ignored
    assert [(i.kind, i.severity, i.detail) for i in issues] == [
        ("unknown_study_line", "error", "Underwater Basket Weaving (BSc)")
    ]


@pytest.mark.parametrize(
    ("raw", "category"),
    [
        ("Polytechnical foundation (BSc), Software Technology", "foundation"),
        ("polytechnical  foundation (MSc) , Wind Energy", "foundation"),
        ("Programme specific course (BSc), Software Technology", "programme"),
        ("Programme-specific course (MSc), Wind Energy", "programme"),
        ("Projects (BSc), Software Technology", None),
        ("Technology Core Courses, Software Technology", None),
        ("Elective course (B Eng), Software Technology", None),
    ],
)
def test_study_line_category_is_the_heading_of_the_raw_name(raw: str, category: str | None) -> None:
    assert study_line_category(raw) == category


def test_course_study_line_rows_carry_the_category_and_study_line_rows_do_not(
    rows: ReleaseRows,
) -> None:
    by_line = {
        r["study_line_code"]: r["category"]
        for r in rows.course_study_lines
        if (r["code"], r["academic_year"]) == ("02105", "2026-2027")
    }
    assert by_line["bsc-software-technology"] == "programme"
    assert by_line["bsc-data-science-and-management"] == "programme"
    assert all("category" not in line for line in rows.study_lines.values())


def test_a_second_heading_for_one_line_keeps_the_one_with_a_name() -> None:
    vocab = {
        "Projects (BSc), Wind": "BSc, Wind",
        "Polytechnical foundation (BSc), Wind": "BSc, Wind",
    }
    for order in (list(vocab), list(reversed(vocab))):
        rec = record().model_copy(update={"study_lines": order})
        o = normalise_offering("2026-2027", "02105", rec, make_vocabulary(vocab), [])
        assert [r["category"] for r in o.study_lines] == ["foundation"]


def test_study_line_row_shape() -> None:
    assert study_line_row("MSc, Human Centered Artificial Intelligence") == {
        "code": "msc-human-centered-artificial-intelligence",
        "name": "Human Centered Artificial Intelligence",
        "level": "MSc",
    }


# --- statistics, back-fill, discontinued ------------------------------------------------------


def test_term_rows_from_grades_and_evaluations(rows: ReleaseRows) -> None:
    by = {(t["code"], t["term"]): t for t in rows.term_stats}
    own = by[("02105", "2025-spring")]  # Summer-2025
    assert own["grade_counts"] == [102, 84, 119, 73, 26, 51, 1, 0, 0, 32]  # 'Ej mødt' -> absent
    assert own["inherited_from_code"] is None and own["eval_counts"] is None
    ev = by[("02105", "2026-spring")]["eval_counts"]  # F-26-13
    assert ev["learning"] == [1, 1, 10, 41, 33] and ev["workload"] == [3, 8, 55, 11, 9]
    assert ev["feedback"] == [0, 2, 15, 44, 25] and ev["motivation"] == [2, 5, 18, 32, 29]
    assert by[("02105", "2022-spring")]["eval_counts"]["learning"] == [1, 6, 17, 48, 76]


def test_hidden_grades_state_in_stats() -> None:
    stats = course_stats({"2024-autumn": TermData(hidden=True)})
    assert stats.grade.state is GradeState.HIDDEN
    assert course_stats({}).grade.state is GradeState.NO_DATA


def test_stats_json_and_inherited_terms(rows: ReleaseRows) -> None:
    by = {(t["code"], t["term"]): t for t in rows.term_stats}
    # 02105's previous courses are "62024, KU002" (the page of 2026-2027): KU002 has Winter-2025
    inherited = by[("02105", "2025-autumn")]
    assert inherited["inherited_from_code"] == "KU002" and inherited["grade_counts"][0] == 22
    assert by[("KU002", "2025-autumn")]["inherited_from_code"] is None
    # own data wins over the first-listed predecessor's (62024 also has Summer-2025)
    assert by[("02105", "2025-spring")]["inherited_from_code"] is None
    stats = CourseStats.model_validate(course(rows, "02105")["stats_json"])
    assert stats.grade.state is GradeState.OK and stats.terms_run >= 1
    # stats are per code: every offering of it carries the same numbers
    assert course(rows, "02105", "2025-2026")["stats_json"] == course(rows, "02105")["stats_json"]
    assert course(rows, "02105")["previous_codes"] == ["62024", "KU002"]


def test_discontinued_flag_for_codes_missing_from_the_latest_year(rows: ReleaseRows) -> None:
    assert course(rows, "02002", "2025-2026")["discontinued"] is True  # CAT-13
    assert course(rows, "02105", "2025-2026")["discontinued"] is False  # still offered in 2026
    assert course(rows, "KU002")["discontinued"] is False


def test_no_data_for_the_latest_year_flags_nothing(pipeline_store: RawStore) -> None:
    out = normalise(load_corpus(pipeline_store, [*YEARS, "2027-2028"]), study_vocabulary())
    assert not any(c["discontinued"] for c in out.courses)
    assert [i.kind for i in out.issues if i.kind == "no_latest_year"] == ["no_latest_year"]


def test_as_of_dates_and_parse_counts(rows: ReleaseRows) -> None:
    today = datetime.now(UTC).date()  # the store dates fetches in UTC (fetch/store.py)
    assert (rows.info_as_of, rows.grades_as_of, rows.evals_as_of) == (today, today, today)
    assert rows.sources["parse"]["info"]["ok"] == 5  # 02105 x2, 02002, KU002, MA100
    assert rows.sources["parse"]["info"]["skipped"] == 1  # 01005 is not offered: not a failure


def test_corpus_is_limited_to_the_requested_years(pipeline_store: RawStore) -> None:
    only_latest = load_corpus(pipeline_store, ["2026-2027"])
    assert {y for y, _ in only_latest.courses} == {"2026-2027"}
    assert ("02105", "2025-spring") not in only_latest.grades  # Summer-2025 is 2024-2025
    assert ("02105", "2022-spring") not in only_latest.evals


# --- predecessor back-fill (CAT-17) --------------------------------------------------------------


def _g(n: int) -> TermData:
    return TermData(grades=GradeCounts(g12=n))


def test_backfill_first_listed_predecessor_wins_and_own_data_wins() -> None:
    own = {
        "NEW01": {"2024-autumn": _g(1)},
        "OLD01": {"2024-autumn": _g(2), "2023-autumn": _g(3)},
        "OLD02": {"2023-autumn": _g(4), "2022-autumn": _g(5)},
    }
    out = with_predecessors(["NEW01"], own, {"NEW01": ["OLD01", "OLD02"]})["NEW01"]
    assert out["2024-autumn"] == _g(1)  # own data is never overridden
    assert out["2023-autumn"] == TermData(GradeCounts(g12=3), inherited_from="OLD01")  # first
    assert out["2022-autumn"] == TermData(GradeCounts(g12=5), inherited_from="OLD02")


def test_backfill_follows_chains_and_survives_cycles() -> None:
    own = {"A0001": {}, "B0001": {}, "C0001": {"2020-autumn": _g(7)}}
    chain = {"A0001": ["B0001"], "B0001": ["C0001"], "C0001": ["A0001"]}  # a cycle
    out = with_predecessors(["A0001", "C0001"], own, chain)
    assert out["A0001"]["2020-autumn"].inherited_from == "C0001"  # reached through B0001
    assert out["C0001"]["2020-autumn"].inherited_from is None
    assert predecessor_chain("A0001", chain) == ["B0001", "C0001"]


def test_backfill_is_breadth_first_listed_predecessors_before_their_predecessors() -> None:
    """41972 lists "41964 and 41517"; 41964 has a predecessor of its own (11352) with data for the
    same terms as 41517. The course's own listed 41517 beats the deeper 11352 (CAT-17)."""
    own = {
        "41972": {"2022-spring": _g(1)},
        "41964": {},
        "11352": {"2021-spring": _g(99), "2022-spring": _g(95), "2020-spring": _g(90)},
        "41517": {"2021-spring": _g(7), "2022-spring": _g(8)},
    }
    previous = {"41972": ["41964", "41517"], "41964": ["11352"]}
    assert predecessor_chain("41972", previous) == ["41964", "41517", "11352"]
    out = with_predecessors(["41972"], own, previous)["41972"]
    assert out["2022-spring"] == _g(1)  # own data first
    assert out["2021-spring"] == TermData(GradeCounts(g12=7), inherited_from="41517")
    assert out["2020-spring"] == TermData(GradeCounts(g12=90), inherited_from="11352")  # deeper
    assert predecessor_chain("A0001", {"A0001": ["B0001", "C0001"], "B0001": ["D0001"]}) == [
        "B0001",
        "C0001",
        "D0001",
    ]


def test_backfill_fills_grades_and_evaluations_independently() -> None:
    evals = TermEvalCounts(learning=(0, 0, 0, 0, 5))
    own = {"N0001": {"2024-autumn": _g(1)}, "O0001": {"2024-autumn": TermData(evals=evals)}}
    out = with_predecessors(["N0001"], own, {"N0001": ["O0001"]})["N0001"]["2024-autumn"]
    assert out.grades == GradeCounts(g12=1) and out.evals == evals
    assert out.inherited_from is None  # own grades: the term is not labelled "as O0001"
    only_evals = {"N0001": {}, "O0001": {"2024-autumn": TermData(_g(4).grades, evals=evals)}}
    both = with_predecessors(["N0001"], only_evals, {"N0001": ["O0001"]})["N0001"]["2024-autumn"]
    assert both.inherited_from == "O0001"
    # a hidden term of its own (<= 3 students) counts as data and is not replaced
    hidden = {"N0001": {"2024-autumn": TermData(hidden=True)}, "O0001": {"2024-autumn": _g(9)}}
    kept = with_predecessors(["N0001"], hidden, {"N0001": ["O0001"]})["N0001"]["2024-autumn"]
    assert kept.hidden and kept.grades is None and kept.inherited_from is None
