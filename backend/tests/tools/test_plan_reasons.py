"""A "fits your plan" row says which terms each course fits and that its prerequisites are met
(SRCH-04, PLAN-07)."""

from catalogue.factories import offering, snapshot

from dtuca.catalogue.snapshot import PrereqRef

from .test_tools import call


async def test_fitting_courses_say_which_terms_and_that_prereqs_are_met() -> None:
    snap = snapshot(
        offering("01001", offered_periods=("autumn",), slots=("E1A",)),
        offering("01003", offered_periods=("autumn",), slots=("E3A",)),
        offering(
            "02105",
            offered_periods=("spring",),
            slots=("F2A",),
            prereqs=(PrereqRef(from_code="01001", kind="mandatory", group_id=1),),
        ),
    )
    plan = {"items": [{"item_id": "a", "code": "01001", "start_term": "2027-autumn"}]}
    out = await call(
        snap,
        "search_courses",
        plan_json=plan,
        filter={"fits_terms": ["2027-autumn", "2028-spring"], "prereqs_met": True},
    )
    got = {i["code"]: [(r["kind"], r["terms"]) for r in i["reasons"]] for i in out["items"]}
    assert got == {
        "01003": [("fits_terms", ["2027-autumn"]), ("prereqs_met", None)],
        "02105": [("fits_terms", ["2028-spring"]), ("prereqs_met", None)],
    }
