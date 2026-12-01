"""export_plan through the registry: plan JSON and plan link in, RFC 5545 text out (PLAN-08)."""

import json
from typing import Any, cast

import pytest
from catalogue.factories import offering, snapshot
from icalendar import Calendar

from dtuca.catalogue.snapshot import Snapshot
from dtuca.tools import registry as reg
from dtuca.tools.export import teaching_terms
from dtuca.tools.plan_codec import pack
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering("01001", offered_periods=("autumn",), slots=("E2A",)),
        offering("01002", offered_periods=("autumn", "spring"), slots=("E1A",), title_en="A; B, C"),
        release_id=7,
    )


async def call(snap: Snapshot, **args: Any) -> dict[str, Any]:
    d = reg.REGISTRY.tools["export_plan"]
    ctx = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap)
    return await reg.invoke(d, ctx, reg.validate_input(d, args))


PLAN = {
    "title": "My plan",
    "items": [
        {"code": "01001", "start_term": "2027-autumn"},
        {"code": "01002", "start_term": "2025-autumn"},
    ],
}


def without_stamp(ics: str) -> list[str]:
    return [ln for ln in ics.splitlines() if not ln.startswith("DTSTAMP")]


async def test_plan_json_gives_a_valid_calendar_and_the_skipped_terms(snap: Snapshot) -> None:
    out = await call(snap, plan_json=PLAN)
    assert out["format"] == "ics" and out["release_id"] == 7 and out["event_count"] == 1
    (ev,) = cast(list[Any], Calendar.from_ical(out["ics"]).walk("VEVENT"))
    assert ev["RRULE"]["COUNT"] == [14]
    assert out["skipped_terms"] == [
        {"item_id": "i2", "code": "01002", "term": "2025-autumn", "reason": "unknown_term_dates"}
    ]
    assert str(Calendar.from_ical(out["ics"])["X-WR-CALNAME"]) == "My plan"


async def test_plan_link_gives_the_same_calendar(snap: Snapshot) -> None:
    a, b = (
        await call(snap, plan_json=PLAN),
        await call(snap, plan_link=pack(json.dumps(PLAN).encode())),
    )
    assert without_stamp(a["ics"]) == without_stamp(b["ics"])


async def test_course_title_is_escaped(snap: Snapshot) -> None:
    plan = {"items": [{"code": "01002", "start_term": "2027-spring"}]}
    out = await call(snap, plan_json=plan)
    assert "SUMMARY:01002 A\\; B\\, C" in out["ics"]


async def test_exactly_one_source_and_only_ics(snap: Snapshot) -> None:
    for bad in ({}, {"plan_json": PLAN, "plan_link": "v1.x"}, {"plan_json": PLAN, "format": "pdf"}):
        with pytest.raises(ToolError) as e:
            await call(snap, **bad)
        assert e.value.status == 422
    with pytest.raises(ToolError) as e:
        await call(snap, plan_link="v1.!!")
    assert e.value.code == "invalid_plan_link"


def test_cost_matches_validate_plan_and_the_dates_file_loads() -> None:
    d = reg.REGISTRY.tools["export_plan"]
    v = reg.REGISTRY.tools["validate_plan"]
    assert d.cost_for(reg.validate_input(d, {"plan_json": PLAN})) == v.cost
    t = teaching_terms()["2027-spring"]
    assert (t.start.weekday(), t.end.weekday()) == (0, 2)  # Mon 1 Feb, Wed 12 May
    assert [(m.isoformat(), w.value) for m, w in t.moves] == [
        ("2027-05-11", "thu"),
        ("2027-05-12", "fri"),
    ]
