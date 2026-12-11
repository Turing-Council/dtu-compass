"""The empty planner's example plan (web/lib/example-plan.json, I-5) has no issues.

The fixture carries the catalogue facts it was built from (slots, exam slots, periods,
prerequisites, point locks), so validate_plan checks the plan against exactly those facts:
an edit that adds a clash, a missing prerequisite or an ECTS warning fails here.
"""

import json
from pathlib import Path
from typing import Any

from catalogue.factories import offering, snapshot

from dtuca.catalogue.snapshot import PrereqRef
from dtuca.tools import registry as reg
from dtuca.tools.registry import CallerKind, ToolCtx

FIXTURE = Path(__file__).resolve().parents[3] / "web" / "lib" / "example-plan.json"


def _offering(code: str, c: dict[str, Any]) -> Any:
    prereqs = tuple(
        PrereqRef(from_code=f, kind=g["kind"], group_id=n)
        for n, g in enumerate(c["prereqs"], 1)
        for f in g["any_of"]
    )
    return offering(
        code,
        "2026-2027",
        title_en=c["title_en"],
        ects=c["ects"],
        offered_periods=tuple(c["offered_periods"]),
        span_periods=c["span_periods"],
        duration_weeks=c["duration_weeks"],
        slots=tuple(c["slots"]),
        schedule_groups=tuple(tuple(g) for g in c["schedule_groups"]),
        exam_slot=c["exam_slot"],
        point_lock_codes=tuple(c["point_lock_codes"]),
        prereqs=prereqs,
    )


async def test_example_plan_has_no_issues() -> None:
    data = json.loads(FIXTURE.read_text())
    snap = snapshot(*(_offering(k, c) for k, c in data["courses"].items()))
    plan = data["plan"]
    assert {i["code"] for i in plan["items"]} == set(data["courses"])
    d = reg.REGISTRY.tools["validate_plan"]
    ctx = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap)
    out = await reg.invoke(d, ctx, reg.validate_input(d, {"plan_json": plan}))
    assert out["issues"] == []
    # Both semesters at the 30 ECTS target (autumn; spring + June).
    by_term = {r["term"]: r["ects"] for r in out["ects_by_term"]}
    assert by_term["2026-autumn"] == 30
    assert by_term["2027-spring"] + by_term["2027-jun"] == 30
