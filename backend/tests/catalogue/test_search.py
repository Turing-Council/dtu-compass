import pytest
from pydantic import ValidationError

from dtuca.catalogue.search import (
    CourseFilter,
    InvalidCursorError,
    SearchPage,
    SearchRequest,
    search,
)
from dtuca.catalogue.snapshot import Snapshot, Teacher
from dtuca.domain.intent import parse_intent
from dtuca.domain.metrics import level

from .factories import offering, snapshot, stats

SORT_KEYS = [
    "code",
    "title",
    "rating",
    "workload",
    "avg_grade",
    "ects",
    "students_per_term",
    "schedule",
    "fail_pct",
    "votes",
    "learning",
    "motivation",
    "feedback",
    "best_value",
]


def run(snap: Snapshot, **kw: object) -> SearchPage:
    f = kw.pop("f", None)
    flt = CourseFilter.model_validate(f or {})
    return search(snap, SearchRequest.model_validate({"filter": flt, **kw}))


def codes(page: SearchPage) -> list[str]:
    return [h.code for h in page.items]


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering(
            "01001",
            title_en="Mathematics 1",
            title_da="Matematik 1",
            ects=5.0,
            language=("Danish",),
            level=("BSc",),
            offered_periods=("autumn",),
            slots=("E1A", "E1B"),
            exam_form=("Written",),
            grading_scale="7-step",
            campus="Lyngby",
            department_code="01",
            aids="Written aids",
            examiner="Internal",
            duration_weeks=13,
            study_lines=("MATH",),
            teachers=(Teacher(person_id="p1", name="Ann", role="main"),),
            stats=stats(
                avg=8.0,
                fail=10.0,
                rating=4.0,
                workload=3.0,
                learning=4.2,
                motivation=3.8,
                feedback=4.0,
                votes=50,
                students=300,
            ),
        ),
        offering("01001", "2024-2025", title_en="Old title", ects=10.0),
        offering(
            "01002",
            title_en="Linear Algebra",
            title_da="Lineær algebra",
            ects=7.5,
            language=("English",),
            level=("BSc", "MSc"),
            offered_periods=("spring",),
            slots=("F4B",),
            exam_form=("Oral",),
            grading_scale="7-step",
            campus="Lyngby",
            department_code="02",
            study_lines=("MATH", "PHYS"),
            teachers=(Teacher(person_id="p2", name="Bo", role="main"),),
            stats=stats(
                avg=6.0,
                fail=30.0,
                rating=3.0,
                workload=4.5,
                learning=3.0,
                motivation=3.0,
                feedback=3.0,
                votes=20,
                students=100,
            ),
        ),
        offering(
            "KU181",
            title_en="Quantum Physics (KU)",
            ects=7.5,
            language=("English",),
            offered_periods=("autumn", "spring"),
            slots=("E2A",),
            grading_scale="pass/fail",
            campus="Copenhagen",
            department_code="02",
            stats=stats(fail=0.0, rating=4.5, workload=2.0, votes=12, students=40),
        ),
        offering("02001", title_en="Course With No Data", ects=5.0),  # stats(): no data at all
        offering("02002", title_en="Hidden Grades", ects=5.0, stats=stats(hidden=True)),
        offering("03001", title_en="Discontinued Thing", discontinued=True, ects=5.0),
    )


# --- text (SRCH-01, §5 #4, §5 #5) ------------------------------------------------------------


def test_code_prefix_is_case_insensitive(snap: Snapshot) -> None:
    assert codes(run(snap, q="ku1")) == ["KU181"]
    assert codes(run(snap, q="KU181")) == ["KU181"]
    assert codes(run(snap, q="0100")) == ["01001", "01002"]


def test_code_prefix_beats_fuzzy(snap: Snapshot) -> None:
    # "0100" would not fuzzy-match any title; an exact code outranks prefix siblings.
    assert codes(run(snap, q="01001"))[0] == "01001"


def test_fuzzy_title_en_and_da(snap: Snapshot) -> None:
    assert codes(run(snap, q="mathematics"))[0] == "01001"
    assert codes(run(snap, q="lineær algebra"))[0] == "01002"
    assert codes(run(snap, q="matematik"))[0] == "01001"  # Danish title


def test_latest_offering_wins(snap: Snapshot) -> None:
    hit = run(snap, q="01001").items[0]
    assert (hit.academic_year, hit.title_en, hit.ects) == ("2025-2026", "Mathematics 1", 5.0)
    assert snap.offerings[("01001", "2024-2025")].title_en == "Old title"


@pytest.mark.parametrize("q", [".*", "(unclosed", "[a-z", "\\", "a{9999999}", "(a+)+$"])
def test_text_is_never_a_regex(snap: Snapshot, q: str) -> None:
    # Would raise (bad pattern) or match everything (".*") if it reached `re`.
    assert run(snap, q=q).total < len(snap.codes)


def test_blank_query_is_no_query(snap: Snapshot) -> None:
    assert run(snap, q="   ").total == run(snap).total


# --- filters (SRCH-02) -----------------------------------------------------------------------


def test_or_within_and_across_facets(snap: Snapshot) -> None:
    assert codes(run(snap, f={"languages": ["Danish", "English"]})) == ["01001", "01002", "KU181"]
    assert codes(run(snap, f={"languages": ["English"], "levels": ["BSc"]})) == ["01002"]
    assert run(snap, f={"languages": ["Danish"], "campuses": ["Copenhagen"]}).total == 0


def test_every_facet_field_filters(snap: Snapshot) -> None:
    for field, value, expected in [
        ("periods", "spring", ["01002", "KU181"]),
        ("slots", "e1a", ["01001"]),  # slot codes are upper-cased
        ("exam_forms", "Oral", ["01002"]),
        ("grading_scales", "pass/fail", ["KU181"]),
        ("campuses", "Copenhagen", ["KU181"]),
        ("departments", "02", ["01002", "KU181"]),
        ("study_lines", "PHYS", ["01002"]),
    ]:
        assert codes(run(snap, f={field: [value]})) == expected, field


def test_unknown_facet_value_matches_nothing(snap: Snapshot) -> None:
    assert run(snap, f={"languages": ["Klingon"]}).total == 0


def test_exclude_slots_and_days(snap: Snapshot) -> None:
    assert "01001" not in codes(run(snap, f={"exclude_slots": ["E1B"]}))
    assert "01002" not in codes(run(snap, f={"exclude_days": ["Friday"]}))  # F4B = Fri 8-12
    # any matching slot excludes the course: 01001 has E1A (Mon) and E1B (Thu)
    assert "01001" not in codes(run(snap, f={"exclude_days": ["thu"]}))
    assert "01001" not in codes(run(snap, f={"exclude_days": ["Tues", "Monday"]}))
    assert "01001" in codes(run(snap, f={"exclude_days": ["fri"]}))
    assert "KU181" not in codes(run(snap, f={"exclude_days": ["mon"]}))  # E2A = Mon 13-17


def test_exclude_days_only_needs_slot_codes_and_rejects_unknown_days() -> None:
    # Days come from the slot code, not scraped time text: no time, Danish text etc. cannot escape.
    s = snapshot(
        offering("A0001", slots=("E1A",)), offering("B0001", slots=("F1",)), offering("C0001")
    )
    assert codes(run(s, f={"exclude_days": ["monday"]})) == ["B0001", "C0001"]  # F1 is not a code
    for bad in ["xyz", "monkey", "", "weekend"]:
        with pytest.raises(ValidationError):
            CourseFilter.model_validate({"exclude_days": [bad]})


def test_ranges_and_no_data_fails_a_range(snap: Snapshot) -> None:
    assert codes(run(snap, f={"ects_min": 7})) == ["01002", "KU181"]
    assert codes(run(snap, f={"ects_max": 5})) == ["01001", "02001", "02002"]
    assert codes(run(snap, f={"avg_grade_min": 7})) == ["01001"]
    assert codes(run(snap, f={"pass_pct_min": 95})) == ["KU181"]
    assert codes(run(snap, f={"rating_min": 4})) == ["01001", "KU181"]
    assert codes(run(snap, f={"workload_max": 3})) == ["01001", "KU181"]
    assert codes(run(snap, f={"min_votes": 15})) == ["01001", "01002"]
    # 02001 has no rating/grade: it never sneaks through a bound as 0
    assert "02001" not in codes(run(snap, f={"workload_max": 5}))


def test_within_codes_teacher_and_discontinued(snap: Snapshot) -> None:
    assert codes(run(snap, f={"within_codes": ["ku181", "01002", "99999"]})) == ["01002", "KU181"]
    assert codes(run(snap, f={"teacher_id": "p2"})) == ["01002"]
    assert run(snap, f={"teacher_id": "nobody"}).total == 0
    assert "03001" not in codes(run(snap))
    assert "03001" in codes(run(snap, f={"include_discontinued": True}))


def test_filter_is_flat_and_bounded() -> None:
    with pytest.raises(ValidationError):
        CourseFilter.model_validate({"within_codes": [f"{i:05d}" for i in range(101)]})
    with pytest.raises(ValidationError):
        CourseFilter.model_validate({"surprise": 1})
    with pytest.raises(ValidationError):
        SearchRequest.model_validate({"limit": 51})
    with pytest.raises(ValidationError):
        SearchRequest.model_validate({"q": "x" * 201})


# --- sorting (SRCH-06, §5 #19) ---------------------------------------------------------------


@pytest.mark.parametrize("key", SORT_KEYS)
@pytest.mark.parametrize("order", ["asc", "desc"])
def test_sort_no_data_last_in_both_directions(snap: Snapshot, key: str, order: str) -> None:
    page = run(snap, sort=key, order=order, f={"include_discontinued": True})
    rows = [snap.rows[c] for c in codes(page)]
    values = [getattr(r, key, r.code) for r in rows]
    present = [v for v in values if v is not None]
    assert values[: len(present)] == present  # all data first, no-data trailing
    assert present == sorted(present, reverse=order == "desc")


def test_no_data_course_is_not_zero_percent_fail(snap: Snapshot) -> None:
    by_fail = run(snap, sort="fail_pct", order="asc")
    assert codes(by_fail)[:2] == ["KU181", "01001"]  # real 0% first
    assert snap.rows["02001"].fail_pct is None
    assert by_fail.items[-1].grade_state in {"no_data", "hidden"}
    assert {h.code: h.grade_state for h in by_fail.items}["02002"] == "hidden"


def test_sort_by_code_and_ties(snap: Snapshot) -> None:
    assert codes(run(snap, sort="code", order="desc"))[:2] == ["KU181", "02002"]
    # equal ects (5.0): the most students first, also when the sort is descending
    desc = codes(run(snap, sort="ects", order="desc"))
    assert desc[:2] == ["01002", "KU181"] and desc[2:] == ["01001", "02001", "02002"]


def test_relevance_defaults_and_falls_back_to_code(snap: Snapshot) -> None:
    assert codes(run(snap)) == sorted(codes(run(snap)))
    assert codes(run(snap, q="01001"))[0] == "01001"


def tied() -> Snapshot:
    """Four courses that match "robotics" equally well; only the students per term differ."""
    students = {"00001": None, "00002": 10, "00003": 200, "00004": 10}
    return snapshot(
        *(
            offering(c, title_en="Robotics", ects=5.0, stats=stats(students=n))
            for c, n in students.items()
        )
    )


@pytest.mark.parametrize(
    "query", [{"q": "robotics"}, {"q": "0000"}, {"sort": "ects"}, {"sort": "ects", "order": "desc"}]
)
def test_equal_matches_put_the_most_students_first(query: dict[str, str]) -> None:
    # A missing number counts as least; the same number goes by course code.
    assert codes(run(tied(), **query)) == ["00003", "00002", "00004", "00001"]


def test_a_listing_by_code_ignores_the_students() -> None:
    by_code = ["00001", "00002", "00003", "00004"]
    assert codes(run(tied())) == by_code  # no words: nothing to match, so by code
    assert codes(run(tied(), sort="code")) == by_code
    assert codes(run(tied(), q="robotics", sort="code", order="desc")) == by_code[::-1]


def test_cursor_walks_equal_matches_once() -> None:
    first = run(tied(), q="robotics", limit=3)
    second = run(tied(), q="robotics", limit=3, cursor=first.next_cursor)
    assert codes(first) + codes(second) == ["00003", "00002", "00004", "00001"]


def test_schedule_sort_uses_the_earliest_slot_and_puts_unknown_last() -> None:
    s = snapshot(
        offering("A0001", slots=("E5B", "E3B")),  # Wed 13-17, Fri 13-17 -> Wed 13
        offering("B0001", slots=("F1B", "F2A")),  # Thu 13-17, Mon 13-17 -> Mon 13
        offering("C0001", slots=("E7",)),  # Tue 18-22
        offering("D0001", slots=("E1A",)),  # Mon 8-12
        offering("E0001"),  # no slot
        offering("F0001", slots=("Z9",)),  # unknown slot
    )
    assert codes(run(s, sort="schedule")) == ["D0001", "B0001", "C0001", "A0001", "E0001", "F0001"]
    assert codes(run(s, sort="schedule", order="desc")) == [
        "A0001",
        "C0001",
        "B0001",
        "D0001",
        "E0001",
        "F0001",
    ]


def test_aids_examiner_and_duration_facets(snap: Snapshot) -> None:
    assert codes(run(snap, f={"aids": ["Written aids"]})) == ["01001"]
    assert codes(run(snap, f={"examiners": ["Internal"]})) == ["01001"]
    assert codes(run(snap, f={"durations": [13]})) == ["01001"]
    page = run(snap, facets=True)
    assert page.facets is not None and page.facets["durations"] == {"13": 1}


def test_best_value_formula() -> None:
    s = snapshot(
        offering("A0001", stats=stats(rating=5.0, workload=1.0, votes=10)),
        offering("B0001", stats=stats(rating=3.0, workload=3.0, votes=10)),
        offering("C0001", stats=stats(rating=1.0, workload=5.0, votes=10)),
        offering("D0001", stats=stats(rating=5.0, workload=1.0, votes=9)),  # too few votes
    )
    # population z-scores over A, B, C: rating z = (+sqrt(1.5), 0, -sqrt(1.5)), workload mirrors
    # it, so best_value = z_rating - z_workload = (+2, 0, -2) * sqrt(1.5)
    k = 1.5**0.5
    bv = {c: s.rows[c].best_value for c in s.codes}
    assert bv["A0001"] == pytest.approx(2 * k)
    assert bv["B0001"] == pytest.approx(0.0)
    assert bv["C0001"] == pytest.approx(-2 * k)
    assert bv["D0001"] is None
    page = run(s, sort="best_value")  # best first by default
    assert codes(page) == ["A0001", "B0001", "C0001", "D0001"]
    assert codes(run(s, sort="best_value", order="asc")) == ["C0001", "B0001", "A0001", "D0001"]


# --- cursor (SRCH-08) ------------------------------------------------------------------------


def many(n: int, release_id: int = 1) -> Snapshot:
    return snapshot(*(offering(f"{i:05d}") for i in range(n)), release_id=release_id)


def test_cursor_walks_every_course_once() -> None:
    s = many(23)
    seen: list[str] = []
    cursor = None
    while True:
        page = run(s, limit=10, cursor=cursor)
        assert page.total == 23 and len(page.items) <= 10
        seen += codes(page)
        if (cursor := page.next_cursor) is None:
            break
    assert seen == [f"{i:05d}" for i in range(23)]


def test_cursor_from_another_release_or_query_restarts() -> None:
    old = run(many(23, release_id=1), limit=10)
    assert old.next_cursor
    fresh = run(many(23, release_id=2), limit=10, cursor=old.next_cursor)
    assert codes(fresh)[0] == "00000"  # restarted, not offset 10
    same_release_other_sort = run(
        many(23), limit=10, sort="code", order="desc", cursor=old.next_cursor
    )
    assert codes(same_release_other_sort)[0] == "00022"


def test_garbage_cursor_is_rejected() -> None:
    for bad in ["!!!", "e30", "WzEsInhAIiwtMV0"]:  # not base64 / {} / negative offset
        with pytest.raises(InvalidCursorError):
            run(many(3), cursor=bad)


# --- facet counts (SRCH-05) and summary (SRCH-09, §5 #10) -------------------------------------


def test_facet_counts_ignore_own_facet_but_respect_the_rest(snap: Snapshot) -> None:
    page = run(snap, f={"languages": ["Danish"], "campuses": ["Lyngby"]}, facets=True)
    assert page.facets is not None
    # languages: counts given campus=Lyngby only, so "English" still shows its Lyngby course
    assert page.facets["languages"] == {"Danish": 1, "English": 1}
    # campuses: counts given language=Danish only
    assert page.facets["campuses"] == {"Lyngby": 1}
    assert page.total == 1
    assert run(snap).facets is None


def test_facet_counts_keep_selected_zero_values(snap: Snapshot) -> None:
    page = run(snap, f={"languages": ["Danish"], "periods": ["spring"]}, facets=True)
    assert page.total == 0
    assert page.facets is not None and page.facets["periods"]["spring"] == 0


def test_summary_covers_the_result_set_not_the_page(snap: Snapshot) -> None:
    page = run(snap, summary=True, limit=1)
    assert len(page.items) == 1 and page.summary is not None
    assert page.summary["fail_pct"].count == 3


def test_summary_values(snap: Snapshot) -> None:
    summary = run(snap, summary=True).summary
    assert summary is not None
    assert summary["fail_pct"].count == 3
    assert summary["fail_pct"].mean == pytest.approx(40 / 3)  # the 0% course is included
    assert summary["fail_pct"].minimum == 0.0
    assert summary["rating"].count == 3  # no-data and hidden courses are excluded
    assert summary["avg_grade"].mean == pytest.approx(7.0)
    empty = run(snap, summary=True, f={"languages": ["Klingon"]}).summary
    assert empty is not None and empty["rating"].mean is None


def test_a_hit_carries_the_sample_behind_average_and_pass_rate() -> None:
    # CRS-02: the word for these two needs every grade of the course, not students per term.
    s = snapshot(
        offering("01001", stats=stats(avg=8.0, fail=10.0, students=25)),
        offering("01002", stats=stats(hidden=True)),
        offering("02001"),
    )
    got = {h.code: (h.grade_students, h.students_per_term) for h in run(s).items}
    assert got == {"01001": (100, 25), "01002": (None, None), "02001": (None, None)}


def test_filters_compare_the_number_the_page_shows() -> None:
    # SRCH-02: 3.12 is shown as 3.1, so "at most 3.1" must find it. Half rounds up: 3.15 is 3.2.
    s = snapshot(
        offering("01001", stats=stats(avg=6.94, fail=14.6, rating=4.15, workload=3.12, votes=50)),
        offering("01002", stats=stats(avg=6.95, fail=14.5, rating=4.14, workload=3.15, votes=50)),
    )
    assert codes(run(s, f={"workload_max": 3.1})) == ["01001"]
    assert codes(run(s, f={"rating_min": 4.2})) == ["01001"]
    assert codes(run(s, f={"avg_grade_min": 7})) == ["01002"]  # shown 7.0
    assert codes(run(s, f={"avg_grade_max": 6.9})) == ["01001"]  # shown 6.9
    assert codes(run(s, f={"pass_pct_min": 86})) == ["01002"]  # 85.5 is shown as 86%, 85.4 as 85%


def test_totals_facets_and_reasons_follow_the_shown_number() -> None:
    s = snapshot(
        offering("01001", level=("BSc",), stats=stats(rating=4.15, workload=3.14, votes=50)),
        offering("01002", level=("MSc",), stats=stats(rating=4.0, workload=3.15, votes=50)),
    )
    page = run(s, f={"workload_max": 3.1, "rating_min": 4.2}, facets=True, summary=True)
    assert page.total == 1 and page.facets is not None and page.facets["levels"] == {"BSc": 1}
    assert [r.kind for r in page.items[0].reasons] == ["well_rated", "light_workload"]
    assert page.summary is not None and page.summary["workload"].maximum == 3.14  # stored number
    best = run(s, sort="best_value", f={"min_votes": 1})
    assert {h.code: [r.kind for r in h.reasons] for h in best.items}["01001"] == [
        "well_rated",
        "light_workload",
    ]


def test_a_light_workload_search_finds_exactly_the_courses_called_light() -> None:
    values = [2.5, 3.0, 3.04, 3.05, 3.1, 3.12, 3.14, 3.145, 3.15, 3.2, 3.7]
    s = snapshot(
        *(offering(f"010{i:02}", stats=stats(workload=v, votes=40)) for i, v in enumerate(values))
    )
    found = parse_intent("light workload").chips[0]
    light = {h.code for h in run(s, f={found.field: found.value}, limit=50).items}
    everything = run(s, limit=50).items
    assert light == {h.code for h in everything if level("workload", h.workload, h.votes) == "low"}
    assert len(light) == 8  # up to 3.145
