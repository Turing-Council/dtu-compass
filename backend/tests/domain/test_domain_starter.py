from dtuca.domain.plan import CourseInfo
from dtuca.domain.prereqs import PrereqGroup, PrereqKind
from dtuca.domain.starter import (
    FOUNDATION_CAP_ECTS,
    FOUNDATION_CAPPED,
    MAX_SEMESTER_ECTS,
    MIN_SEMESTER_ECTS,
    Candidate,
    Draft,
    draft_first_year,
)
from dtuca.domain.terms import Period, Term

AUTUMN, SPRING = (Period.AUTUMN,), (Period.SPRING,)


def info(
    code: str,
    periods: tuple[Period, ...],
    ects: float = 5.0,
    slots: tuple[str, ...] = (),
    prereqs: tuple[PrereqGroup, ...] = (),
) -> CourseInfo:
    return CourseInfo(code, ects, periods, slots=slots, prereqs=prereqs)


def draft(
    view: dict[str, CourseInfo],
    candidates: list[Candidate],
    electives: list[Candidate] | None = None,
) -> Draft:
    return draft_first_year(candidates, view, 2027, electives or [])


def terms(d: Draft) -> dict[str, str]:
    return {i.code: str(i.start_term) for i in d.items}


def test_courses_go_to_a_term_they_are_offered_in() -> None:
    view = {"A": info("A", AUTUMN, 30, ("E1A",)), "B": info("B", SPRING, 30, ("F1A",))}
    d = draft(view, [Candidate("A", False), Candidate("B", False)])
    assert terms(d) == {"A": "2027-autumn", "B": "2028-spring"}
    assert d.ects_by_semester == (30.0, 30.0) and d.balanced and not d.issues


def test_a_clashing_course_is_left_out_with_a_reason() -> None:
    view = {"A": info("A", AUTUMN, 5, ("E1A",)), "B": info("B", AUTUMN, 5, ("E1A",))}
    d = draft(view, [Candidate("A", True), Candidate("B", True)])
    assert [i.code for i in d.items] == ["A"]
    assert "clash" in d.left_out["B"]


def test_foundation_courses_are_placed_before_programme_courses() -> None:
    view = {"A": info("A", AUTUMN, 5, ("E1A",)), "Z": info("Z", AUTUMN, 5, ("E1A",))}
    d = draft(view, [Candidate("A", False), Candidate("Z", True)])
    assert [i.code for i in d.items] == ["Z"]  # same slot: foundation wins, though A sorts first


def test_a_course_waits_for_its_mandatory_prerequisite() -> None:
    needs_a = PrereqGroup(("A",), PrereqKind.MANDATORY)
    view = {"B": info("B", AUTUMN, 5, prereqs=(needs_a,)), "A": info("A", AUTUMN, 5)}
    d = draft(view, [Candidate("B", True), Candidate("A", True)])
    assert [i.code for i in d.items] == ["A"]  # B would start with A, not after it
    view["B"] = info("B", SPRING, 5, prereqs=(needs_a,))
    assert terms(draft(view, [Candidate("B", True), Candidate("A", True)])) == {
        "A": "2027-autumn",
        "B": "2028-spring",
    }


def test_programme_course_needs_its_recommended_prerequisite_but_foundation_does_not() -> None:
    wants_x = PrereqGroup(("X",), PrereqKind.RECOMMENDED)
    view = {"P": info("P", AUTUMN, 5, prereqs=(wants_x,)), "X": info("X", AUTUMN, 5)}
    # only as a suggested filler (relaxed), never as a core course
    assert [(i.code, i.suggested) for i in draft(view, [Candidate("P", False)]).items] == [
        ("P", True)
    ]
    assert [(i.code, i.suggested) for i in draft(view, [Candidate("P", True)]).items] == [
        ("P", False)
    ]


def test_a_semester_never_goes_over_the_cap() -> None:
    view = {c: info(c, AUTUMN, 10, (f"E{n}A",)) for n, c in enumerate("ABCD", 1)}
    d = draft(view, [Candidate(c, False) for c in "ABCD"])
    assert len(d.items) == 3 and d.ects_by_semester[0] == 30.0 <= MAX_SEMESTER_ECTS
    assert "over 32.5" in d.left_out["D"]


def test_a_course_not_offered_in_the_first_year_is_reported() -> None:
    view = {"A": info("A", ())}  # offering unknown: nowhere to place it
    d = draft(view, [Candidate("A", True), Candidate("GONE", True)])
    assert d.items == () and d.left_out == {"A": "not offered in the first year"}


def test_short_semesters_are_filled_with_suggested_electives_most_attended_first() -> None:
    later = PrereqGroup(("NOT_IN_YEAR_ONE",), PrereqKind.RECOMMENDED)
    view = {
        "CORE": info("CORE", AUTUMN, 25, ("E1A",)),
        "E1": info("E1", AUTUMN, 5, ("E2A",), (later,)),
        "E2": info("E2", AUTUMN, 5, ("E3A",), (later,)),
        "S1": info("S1", SPRING, 15, ("F1A",)),
        "S2": info("S2", SPRING, 5, ("F2A",), (later,)),
        "OTHER": info("OTHER", SPRING, 10, ("F3A",)),
    }
    d = draft(
        view,
        [
            Candidate("CORE", False),
            Candidate("E1", False, popularity=1),
            Candidate("E2", False, popularity=9),
            Candidate("S1", False),
            Candidate("S2", False),
        ],
        electives=[Candidate("OTHER", False, popularity=50)],
    )
    by_code = {i.code: i for i in d.items}
    assert not by_code["CORE"].suggested and not by_code["S1"].suggested
    assert (
        by_code["E2"].suggested and "E1" not in by_code
    )  # one filler is enough: the most attended
    assert by_code["S2"].suggested and by_code["OTHER"].suggested  # OTHER: another programme's
    assert d.balanced and all(e >= MIN_SEMESTER_ECTS for e in d.ects_by_semester)


def test_a_two_semester_course_counts_in_both_semesters() -> None:
    long = CourseInfo("L", 20.0, (Period.AUTUMN,), duration_weeks=26)
    d = draft_first_year([Candidate("L", True, span_periods=2)], {"L": long}, 2027)
    assert d.items[0].start_term == Term(2027, Period.AUTUMN)
    assert d.ects_by_semester == (10.0, 10.0)


def foundation_heavy() -> tuple[dict[str, CourseInfo], list[Candidate]]:
    """Six 5-ECTS foundation courses and two programme courses, all autumn, no clashes."""
    view = {f"F{n}": info(f"F{n}", AUTUMN, 5, (f"E{n}A",)) for n in range(1, 7)}
    view |= {"P1": info("P1", AUTUMN, 5, ("E7A",)), "P2": info("P2", AUTUMN, 5, ("E7B",))}
    pool = [Candidate(f"F{n}", True, popularity=n) for n in range(1, 7)]
    return view, [*pool, Candidate("P1", False), Candidate("P2", False)]


def test_the_foundation_is_capped_so_programme_courses_fit() -> None:
    view, pool = foundation_heavy()
    d = draft(view, pool)
    # 4 x 5 ECTS of foundation, the most attended, then the programme's own courses
    assert {i.code for i in d.items} == {"F6", "F5", "F4", "F3", "P1", "P2"}
    assert not any(i.suggested for i in d.items) and d.ects_by_semester[0] == 30.0
    assert d.left_out == {"F2": FOUNDATION_CAPPED, "F1": FOUNDATION_CAPPED}


def test_under_the_cap_a_foundation_course_the_programme_builds_on_wins_over_seats() -> None:
    view, pool = foundation_heavy()
    view["P1"] = info("P1", SPRING, 5, ("F7A",), (PrereqGroup(("F1",), PrereqKind.RECOMMENDED),))
    d = draft(view, pool)
    assert "F1" in terms(d) and "F3" not in terms(d)  # F1 has the fewest seats, but P1 needs it
    assert terms(d)["P1"] == "2028-spring"


def test_a_wanted_foundation_course_waiting_for_its_prerequisite_keeps_its_place() -> None:
    # M2 (most seats) needs M1, so it fails the first pass; the unwanted U1-U4 must not take
    # its room under the cap before it gets another try (Mathematics 1b needs 1a).
    view = {
        "M1": info("M1", AUTUMN, 5, ("E1A",)),
        "M2": info("M2", SPRING, 5, ("F1A",), (PrereqGroup(("M1",), PrereqKind.MANDATORY),)),
    }
    view |= {f"U{n}": info(f"U{n}", SPRING, 5, (f"F{n + 1}A",)) for n in range(1, 5)}
    view["P"] = info("P", AUTUMN, 5, ("E7A",), (PrereqGroup(("M2",), PrereqKind.RECOMMENDED),))
    pool = [Candidate("M1", True, popularity=1), Candidate("M2", True, popularity=50)]
    pool += [Candidate(f"U{n}", True, popularity=10) for n in range(1, 5)]
    pool += [Candidate("P", False)]  # makes M2 wanted, so it sorts before M1
    d = draft(view, pool)
    assert terms(d)["M2"] == "2028-spring" and "M2" not in d.left_out


def test_the_cap_counts_a_two_semester_course_and_holds_for_fillers() -> None:
    view, pool = foundation_heavy()
    view["L"] = CourseInfo("L", 10.0, AUTUMN, slots=("E8A",), duration_weeks=26)
    d = draft(view, [Candidate("L", True, 2, popularity=99), *pool[:6]])  # foundation only
    # L (5 per semester) and three 5-ECTS courses; the short semester is not refilled with more
    assert d.ects_by_semester == (FOUNDATION_CAP_ECTS, 5.0) and len(d.left_out) == 3


def test_the_draft_is_deterministic_whatever_the_input_order() -> None:
    view, pool = foundation_heavy()
    first = draft(view, pool)
    assert draft(view, list(reversed(pool))) == first == draft(view, pool)
