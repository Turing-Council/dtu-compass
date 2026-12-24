"""get_curriculum, and the programme rules in validate_plan, get_dataset_info (CAT-16, PLAN-13)."""

from typing import Any

import pytest
from catalogue.course_fixtures import FixedSnapshot
from catalogue.factories import offering, snapshot
from fastapi.testclient import TestClient

from dtuca.api.app import create_app
from dtuca.catalogue.curricula import curriculum_codes, load_curricula
from dtuca.catalogue.snapshot import Snapshot
from dtuca.domain.plan import PlanItem
from dtuca.domain.planedit import Doc, Meta
from dtuca.domain.terms import parse_term
from dtuca.tools.my_plans import _checked
from dtuca.tools.registry import ToolError
from tools.test_plans import call

CSE = "msc-computer-science-and-engineering"


@pytest.fixture
def cse() -> Snapshot:
    """Every course the CSE file names (5 ECTS, MSc; 38103 is 10), plus a BSc and a BEng course."""
    codes = curriculum_codes(load_curricula()[CSE])
    return snapshot(
        *(offering(c, ects=10.0 if c == "38103" else 5.0, level=("MSc",)) for c in codes),
        *(offering(f"01{n:03d}", ects=5.0, level=("BSc",)) for n in range(1, 4)),
        offering("31001", ects=5.0, level=("BEng",)),
        release_id=5,
    )


def plan(*items: tuple[str, str], **meta: Any) -> dict[str, Any]:
    return {"items": [{"code": c, "start_term": t} for c, t in items], **meta}


# --- get_curriculum --------------------------------------------------------------------------


async def test_get_curriculum_covered_for_the_newest_rules(cse: Snapshot) -> None:
    out = await call(cse, "get_curriculum", programme=CSE)
    assert out["covered"] and out["intake"] == "2026-autumn" and out["total_ects"] == 120
    assert out["programme_name"] == "Computer Science and Engineering"
    assert [c["kind"] for c in out["categories"]] == [
        "foundation",
        "programme",
        "elective",
        "thesis",
    ]
    foundation = out["categories"][0]
    assert foundation["min_ects"] == 10
    innovation = next(g for g in foundation["groups"] if g["id"] == "innovation")
    assert innovation["min_courses"] == 1 and innovation["max_ects"] == 5
    assert "42500" not in innovation["codes"] and "38400" in innovation["codes"]
    assert out["notes_untrusted"] and out["source_url"].startswith("https://")


async def test_older_intake_also_gets_the_courses_that_counted_then(cse: Snapshot) -> None:
    out = await call(cse, "get_curriculum", programme=CSE, start_term="2025-autumn")
    innovation = next(g for g in out["categories"][0]["groups"] if g["id"] == "innovation")
    assert out["intake"] == "2025-autumn" and "42500" in innovation["codes"]


async def test_a_list_for_older_intakes_only_is_no_rule_for_a_newer_one() -> None:
    ba = "msc-business-analytics"
    snap = snapshot(*(offering(c, ects=5.0) for c in curriculum_codes(load_curricula()[ba])))
    for start, there in (("2024-autumn", True), ("2025-autumn", False)):
        rules = await call(snap, "get_curriculum", programme=ba, start_term=start)
        mine = plan(programme=ba, start_term=start)
        checked = (await call(snap, "validate_plan", plan_json=mine))["requirements"]
        for out in (rules, checked):
            groups = [g for c in out["categories"] for g in c["groups"]]
            assert all(g["codes"] for g in groups)
            assert ("earlier-intakes" in [g["id"] for g in groups]) is there


async def test_january_start_is_the_september_intake(cse: Snapshot) -> None:
    out = await call(cse, "get_curriculum", programme=CSE, start_term="2026-jan")
    assert out["intake"] == "2025-autumn"


async def test_not_covered_is_an_answer_not_an_error(cse: Snapshot) -> None:
    early = await call(cse, "get_curriculum", programme=CSE, start_term="2023-autumn")
    assert early["covered"] is False and early["categories"] == []
    assert early["programme_name"] and early["spec_url"] and early["next_steps"]
    unknown = await call(cse, "get_curriculum", programme="MSc CSE")
    assert unknown["covered"] is False and unknown["programme_name"] is None
    assert unknown["intake"] is None and CSE in " ".join(unknown["next_steps"])


async def test_programme_with_a_code_missing_from_the_release_is_not_served() -> None:
    thin = snapshot(offering("38400"), release_id=6)
    assert (await call(thin, "get_curriculum", programme=CSE))["covered"] is False
    assert (await call(thin, "get_dataset_info"))["programmes"] == []


async def test_bad_start_term_is_refused(cse: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(cse, "get_curriculum", programme=CSE, start_term="next autumn")
    assert e.value.code == "invalid_start_term"


def test_rest_get_is_cacheable(cse: Snapshot) -> None:
    client = TestClient(create_app(FixedSnapshot(cse)))
    r = client.get("/api/v1/get_curriculum", params={"programme": CSE})
    assert r.status_code == 200 and r.json()["covered"]
    assert r.headers["cache-control"].startswith("public, s-maxage=")
    assert (
        client.get("/api/v1/get_curriculum", params={"programme": "x"}).json()["covered"] is False
    )


# --- get_dataset_info ------------------------------------------------------------------------


async def test_dataset_info_lists_the_served_programmes(cse: Snapshot) -> None:
    out = await call(cse, "get_dataset_info")
    assert out["programmes"] == [
        {
            "code": CSE,
            "name": "Computer Science and Engineering",
            "level": "MSc",
            "intake_from": "2024-autumn",
            "source_url": load_curricula()[CSE].source_url,
        }
    ]


# --- validate_plan ---------------------------------------------------------------------------

CSE_PLAN = plan(
    ("12100", "2025-autumn"),
    ("38400", "2025-autumn"),
    ("02266", "2026-autumn"),
    ("38103", "2026-autumn"),
    ("01001", "2026-spring"),  # bachelor courses: only 10 ECTS count as electives
    ("01002", "2026-spring"),
    ("01003", "2026-spring"),
    ("31001", "2026-spring"),
    ("99999", "2026-spring"),
    programme=CSE,
    start_term="2025-autumn",
    ects_target=30,
)


async def test_validate_plan_returns_requirements_and_appends_programme_issues(
    cse: Snapshot,
) -> None:
    out = await call(cse, "validate_plan", plan_json=CSE_PLAN)
    req = out["requirements"]
    assert (req["programme"], req["intake"], req["total_ects"]) == (CSE, "2025-autumn", 120)
    by_kind = {c["kind"]: c for c in req["categories"]}
    assert (by_kind["foundation"]["planned_ects"], by_kind["foundation"]["required_ects"]) == (
        10,
        10,
    )
    assert by_kind["programme"]["planned_ects"] == 10  # 02266 and half of 38103
    assert by_kind["elective"]["planned_ects"] == 15  # other half of 38103 and two BSc courses
    assert by_kind["thesis"]["planned_ects"] == 0 and by_kind["thesis"]["groups"] == []
    group = next(g for g in by_kind["foundation"]["groups"] if g["id"] == "sustainability")
    assert group["courses"] == ["12100"] and group["met"] is True
    assert {"item_id": "i1", "category": "foundation"} in req["item_category"]
    assert set(req["not_counted"]) == {"i7", "i8", "i9"}  # third BSc, BEng and the unknown code
    issues = {i["code"]: i for i in out["issues"]}
    assert issues["bsc_elective_cap"]["codes"] == ["01003"]
    assert (issues["bsc_elective_cap"]["ects"], issues["bsc_elective_cap"]["target"]) == (5, 10)
    assert issues["beng_not_allowed"]["item_id"] == "i8"
    assert out["issue_counts"]["warning"] >= 2 and out["next_steps"]
    assert req["notes_untrusted"]


async def test_thesis_too_early_leaves_out_what_the_programme_does_not_count(
    cse: Snapshot,
) -> None:
    items = plan(("31001", "2025-autumn"), ("02266", "2025-autumn"), start_term="2025-autumn")
    items["thesis"] = {"start_term": "2026-autumn", "ects": 30}
    for programme, still_open in ((CSE, 85), (None, 80)):  # BEng: not in an MSc, else unknown
        out = await call(cse, "validate_plan", plan_json={**items, "programme": programme})
        (early,) = [i for i in out["issues"] if i["code"] == "thesis_too_early"]
        assert early["ects"] == still_open


async def test_requirements_follow_the_plan_start_term_not_a_default(cse: Snapshot) -> None:
    out = await call(cse, "validate_plan", plan_json=plan(("38400", "2026-spring"), programme=CSE))
    assert out["requirements"]["intake"] == "2026-spring"  # no start_term: the earliest item


async def test_no_requirements_without_an_exact_programme_or_a_covered_intake(
    cse: Snapshot,
) -> None:
    items = (("12100", "2025-autumn"),)
    for meta in (
        {},
        {"programme": "MSc Computer Science and Engineering"},
        {"programme": CSE.upper()},
        {"programme": CSE, "start_term": "2023-autumn"},
    ):
        out = await call(cse, "validate_plan", plan_json=plan(*items, **meta))
        assert out["requirements"] is None
        assert not {"bsc_elective_cap", "beng_not_allowed"} & {i["code"] for i in out["issues"]}


async def test_unserved_programme_gets_no_requirements() -> None:
    out = await call(
        snapshot(offering("12100")),
        "validate_plan",
        plan_json=plan(("12100", "2025-autumn"), programme=CSE),
    )
    assert out["requirements"] is None


def test_signed_in_plans_get_the_same_requirements(cse: Snapshot) -> None:
    """get_plan and edit_plan check a stored plan with ``_checked`` (DB tests cover the rest)."""
    term = parse_term("2025-autumn")
    assert term
    meta = Meta("t", None, CSE, "2025-autumn", (), 30)
    doc = Doc(meta, (PlanItem("i1", "12100", term), PlanItem("i2", "31001", term)))
    report, req = _checked(cse, doc)
    assert req and req.intake == "2025-autumn" and req.not_counted == ["i2"]
    assert "beng_not_allowed" in {i.code for i in report.issues}
    no_programme, none = _checked(cse, Doc(Meta("t", None, None, None, (), 30), doc.items))
    assert none is None and "beng_not_allowed" not in {i.code for i in no_programme.issues}


async def test_an_empty_plan_with_a_programme_gets_the_newest_rules(cse: Snapshot) -> None:
    out = await call(cse, "validate_plan", plan_json=plan(programme=CSE))
    assert out["requirements"]["intake"] == "2026-autumn"
