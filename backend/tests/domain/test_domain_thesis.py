"""The master's thesis in a plan (PLAN-13, CAT-16): counting, the warning, ops, diff; and
``without_results``, what a link or a copy holds when no results are shown (SHR-01, SHR-03)."""

import random

import pytest

from dtuca.domain.curriculum import CategoryKind, curriculum_from_dict, evaluate, thesis_issue
from dtuca.domain.plan import (
    NO_EXTRAS,
    THESIS_ECTS,
    CourseInfo,
    Extras,
    Plan,
    PlanItem,
    Severity,
    Status,
    Thesis,
    extras_from_json,
    extras_json,
    validate,
    without_results,
)
from dtuca.domain.planedit import Doc, FieldChange, Meta, Op, OpsRejected, apply_ops, diff
from dtuca.domain.terms import Period, Term

A25, S26, A26, S27 = (
    Term(2025, Period.AUTUMN),
    Term(2026, Period.SPRING),
    Term(2026, Period.AUTUMN),
    Term(2027, Period.SPRING),
)
VIEW = {f"0{n}001": CourseInfo(f"0{n}001", ects=float(n), levels=("MSc",)) for n in (5, 10, 20, 25)}
VIEW = {**VIEW, "TWO": CourseInfo("TWO", ects=25.0, span_periods=2, duration_weeks=26)}
EMPTY = {
    "programme_code": "msc-x",
    "name": "X",
    "level": "MSc",
    "total_ects": 120,
    "intake_from": "2024-autumn",
    "source_url": "https://x",
    "spec_url": "https://x",
    "checked_on": "2026-12-14",
    "categories": [
        {"kind": "foundation", "min_ects": 10},
        {"kind": "programme", "min_ects": 50},
        {"kind": "elective", "min_ects": 30},
        {"kind": "thesis", "min_ects": 30},
    ],
}


def thesis(term: Term = S27, ects: float = 30.0) -> Extras:
    return Extras(Thesis(term, ects))


def item(n: int, ects: int, term: Term, status: Status = Status.PLANNED) -> PlanItem:
    return PlanItem(f"i{n}", f"0{ects}001", term, status=status)


def plan_with(before: tuple[int, ...], extras: Extras) -> tuple[Plan, dict[str, CourseInfo]]:
    """A plan of distinct courses of these ECTS, all in autumn 2025."""
    view = {f"C{n}": CourseInfo(f"C{n}", ects=float(e)) for n, e in enumerate(before)}
    items = tuple(PlanItem(f"i{n}", f"C{n}", A25) for n in range(len(before)))
    return Plan(items, extras=extras), view


# --- the warning ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ects", "before", "still_open"),
    [
        (30.0, (25, 25, 25), None),  # 15 open: allowed
        (30.0, (25, 25, 20), 20.0),
        (32.5, (25, 25, 22), 15.5),
        (35.0, (25, 25, 20), None),  # 15 open again: a larger thesis leaves fewer courses
        (30.0, (), 90.0),
    ],
)
def test_at_most_15_ects_may_be_open(
    ects: float, before: tuple[int, ...], still_open: float | None
) -> None:
    plan, view = plan_with(before, thesis(ects=ects))
    issue = thesis_issue(plan, view)
    if still_open is None:
        assert issue is None
        return
    assert issue
    assert (issue.code, issue.severity, issue.item_id) == (
        "thesis_too_early",
        Severity.WARNING,  # an exemption exists: never an error
        None,
    )
    assert (issue.term, issue.ects, issue.target) == ("2027-spring", still_open, 15.0)


def open_ects(*items: PlanItem, start: Term | None = None, at: Term = S27) -> float:
    issue = thesis_issue(Plan(items, extras=thesis(at)), VIEW, start)
    assert issue and issue.ects is not None
    return issue.ects


def test_only_courses_that_are_over_and_not_failed_count_once() -> None:
    assert open_ects(item(1, 25, A26)) == 65
    assert open_ects(item(1, 25, A26, Status.PASSED)) == 65
    assert open_ects(item(1, 25, A26, Status.FAILED)) == 90
    assert open_ects(item(1, 25, S27)) == 90  # beside the thesis: not over yet
    assert open_ects(item(1, 25, A25), item(2, 25, A26)) == 65  # one course twice
    assert open_ects(PlanItem("i1", "UNKNOWN", A25)) == 90
    # autumn + spring: over only after the spring the thesis starts in
    assert open_ects(PlanItem("i1", "TWO", A26, 2)) == 90
    assert open_ects(PlanItem("i1", "TWO", A25, 2)) == 65


def test_courses_from_before_the_intake_do_not_count() -> None:
    bachelor, master = item(1, 25, A25), item(2, 20, A26)
    assert open_ects(bachelor, master) == 45
    assert open_ects(bachelor, master, start=A26) == 70
    assert open_ects(bachelor, master, start=Term(2027, Period.JAN)) == 70  # the same intake


def test_no_thesis_no_warning() -> None:
    assert thesis_issue(Plan((item(1, 25, A25),)), VIEW) is None


def test_items_the_programme_does_not_count_are_still_open() -> None:
    """BEng courses and BSc courses over the elective cap (``Progress.not_counted``)."""
    a, b = item(1, 25, A25), item(2, 20, A26)
    plan = Plan((a, b), extras=thesis())
    issue = thesis_issue(plan, VIEW, not_counted=("i1",))
    assert issue and issue.ects == 70


# --- counting ------------------------------------------------------------------------------------


def test_the_thesis_counts_in_its_semester() -> None:
    r = validate(Plan((item(1, 25, A26),), extras=thesis(S27, 32.5)), VIEW)
    assert [(t.term, t.ects, t.passed_ects) for t in r.ects_by_term] == [
        ("2026-autumn", 25, 0),
        ("2027-spring", 32.5, 0),
    ]
    assert not [i for i in r.issues if i.code == "ects_off_target"]
    crowded = validate(Plan((item(1, 10, S27),), extras=thesis()), VIEW)
    (issue,) = [i for i in crowded.issues if i.code == "ects_off_target"]
    assert (issue.term, issue.ects) == ("2027-spring", 40)


@pytest.mark.parametrize(
    ("extras", "in_thesis", "in_electives"),
    [
        (NO_EXTRAS, 0, 25),
        (thesis(), 30, 25),
        (thesis(ects=35.0), 30, 30),  # above the 30 it counts as elective: the total stays 120
        (thesis(A25), 0, 25),  # before the intake: not part of this MSc
    ],
)
def test_the_thesis_fills_its_category(
    extras: Extras, in_thesis: float, in_electives: float
) -> None:
    cur = curriculum_from_dict(EMPTY)
    p = evaluate(Plan((item(1, 25, A26),), extras=extras), VIEW, cur, A26)
    got = {c.kind: (c.planned_ects, c.passed_ects, c.required_ects) for c in p.categories}
    assert got[CategoryKind.THESIS] == (in_thesis, 0, 30)
    assert got[CategoryKind.ELECTIVE] == (in_electives, 0, 30)


# --- plan JSON -----------------------------------------------------------------------------------


def test_extras_json_is_only_what_the_plan_holds_and_comes_back() -> None:
    assert extras_json(NO_EXTRAS) == {}
    for raw in (None, {}, {"thesis": None}, {"from_a_newer_version": 1}):
        assert extras_from_json(raw) == NO_EXTRAS
    for ects in THESIS_ECTS:
        x = thesis(ects=ects)
        assert extras_json(x) == {"thesis": {"start_term": "2027-spring", "ects": ects}}
        assert extras_from_json(extras_json(x)) == x


@pytest.mark.parametrize(
    ("raw", "field"),
    [
        ({"start_term": "0000-spring", "ects": 30}, "start_term"),
        ({"start_term": "2027-jan", "ects": 30}, "start_term"),
        ({"start_term": "soon", "ects": 30}, "start_term"),
        ({"start_term": "2027-spring", "ects": 31}, "ects"),
    ],
)
def test_a_malformed_thesis_names_its_field(raw: dict[str, object], field: str) -> None:
    with pytest.raises(ValueError, match=rf"thesis\.{field}"):
        extras_from_json({"thesis": raw})


def test_moved_shifts_the_thesis() -> None:
    assert thesis(S26).moved(lambda t: t + 6) == thesis(S27)
    assert NO_EXTRAS.moved(lambda t: t + 6) == NO_EXTRAS


# --- ops and diff --------------------------------------------------------------------------------

SET = Op("set_thesis", {"start_term": "2027-spring", "ects": 30.0})
REMOVE = Op("remove_thesis", {})


def doc(*items: PlanItem, extras: Extras = NO_EXTRAS, programme: str | None = None) -> Doc:
    return Doc(Meta("Plan", None, programme, None, (), 30), items, extras)


def run(d: Doc, *ops: Op) -> Doc:
    return apply_ops(
        d,
        ops,
        known_code=lambda c: True,
        known_programme=lambda p: True,
        span_of=lambda c: 1,
        takes_thesis=lambda p: p != "bsc-y",
    ).doc


def test_set_replace_and_remove_the_thesis() -> None:
    d = run(doc(), SET)
    assert d.extras == thesis()
    assert run(d, Op("set_thesis", {"start_term": "2026-autumn", "ects": 35.0})).extras == thesis(
        A26, 35.0
    )  # never two
    assert run(d, Op("replace_items", {"items": []})).extras == thesis()  # items only
    assert run(d, REMOVE) == doc() == run(doc(), REMOVE)  # none there: nothing happens


def test_a_thesis_needs_an_msc_whatever_the_order_of_the_ops() -> None:
    to_bsc, to_msc = (Op("set_meta", {"programme": p}) for p in ("bsc-y", "msc-x"))
    for d, ops, index in (
        (doc(programme="bsc-y"), (REMOVE, SET), 1),
        (doc(extras=thesis()), (to_bsc,), 0),
    ):
        with pytest.raises(OpsRejected) as e:
            run(d, *ops)
        (error,) = e.value.errors
        assert (error.code, error.index) == ("thesis_not_allowed", index)
    assert run(doc(programme="bsc-y"), SET, to_msc).extras == thesis()
    assert run(doc(extras=thesis()), to_bsc, REMOVE).extras == NO_EXTRAS


def test_a_malformed_thesis_op_fails_the_batch() -> None:
    with pytest.raises(OpsRejected) as e:
        run(doc(), Op("set_thesis", {"start_term": "2027-jan", "ects": 30.0}))
    assert e.value.errors[0].code == "invalid_thesis"


def test_diff_says_what_changed_about_the_thesis() -> None:
    a, b = doc(extras=thesis()), doc(extras=thesis(ects=32.5))
    d = diff(a, b)
    assert d.extras_changed == (FieldChange("thesis.ects", "30", "32.5"),)
    assert d.summary == "details: thesis" and d.meta_changed == ()
    assert diff(doc(), a).extras_changed == (
        FieldChange("thesis.start_term", None, "2027-spring"),
        FieldChange("thesis.ects", None, "30"),
    )
    assert diff(a, a).summary == "no change"


# --- without_results -----------------------------------------------------------------------------


def test_without_results_plans_everything_and_drops_grades() -> None:
    items = (
        PlanItem("a", "01001", A25, 2, Status.PASSED, 12),
        PlanItem("b", "01002", A25, 1, Status.ENROLLED, None, True),
        PlanItem("c", "01003", A25, 1, Status.FAILED, -3),
    )
    assert without_results(items) == (
        PlanItem("i1", "01001", A25, 2),
        PlanItem("i2", "01002", A25, suggested=True),  # about the plan, not the student
        PlanItem("i3", "01003", A25),
    )


def test_a_failed_attempt_beside_a_retake_does_not_show() -> None:
    F, P, N = Status.FAILED, Status.PASSED, Status.PLANNED

    def kept(*statuses: Status) -> list[int]:
        attempts = [PlanItem(f"x{n}", "01001", A25 + n, status=s) for n, s in enumerate(statuses)]
        out = without_results(attempts)
        # numbered afresh: a gap in the ids would tell that something was left out
        assert [i.item_id for i in out] == [f"i{n}" for n in range(1, len(out) + 1)]
        return [i.start_term.ordinal - A25.ordinal for i in out]

    assert kept(F, P) == [1] and kept(P, F) == [0] and kept(F, F, N) == [2]
    assert kept(F, F) == [1]  # still in the plan once
    assert kept(N, N) == [0, 1]  # a duplicate, not a result: left for the checks


def test_random_plans_never_keep_a_result() -> None:
    rng = random.Random(7)  # noqa: S311
    for _ in range(300):
        items = tuple(
            PlanItem(
                f"i{n}",
                rng.choice(("A", "B", "C")),
                A25 + rng.randrange(8),
                status=rng.choice(list(Status)),
                grade=rng.choice((None, 12, -3)),
            )
            for n in range(rng.randrange(7))
        )
        out = without_results(items)
        assert all(i.status is Status.PLANNED and i.grade is None for i in out)
        assert {i.code for i in out} == {i.code for i in items}  # no course is lost
