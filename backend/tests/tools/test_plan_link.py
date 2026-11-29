"""make_plan_link: what it writes is exactly what validate_plan reads (one codec), grades never."""

import json
import secrets
from typing import Any

import pytest
from catalogue.factories import offering, snapshot

from dtuca.catalogue.snapshot import Snapshot
from dtuca.tools import plan_codec
from dtuca.tools import registry as reg
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering("01001", ects=5.0, offered_periods=("autumn",), slots=("E1A",)),
        offering("01002", ects=7.5, offered_periods=("autumn",), slots=("E1A",)),
        offering("02110", ects=16.0, offered_periods=("autumn",), span_periods=2, slots=("E3A",)),
        release_id=3,
    )


async def call(snap: Snapshot, name: str, **args: Any) -> dict[str, Any]:
    d = reg.REGISTRY.tools[name]
    ctx = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap)
    return await reg.invoke(d, ctx, reg.validate_input(d, args))


PLAN = {
    "title": "My first year",
    "description": "Plain text",
    "programme": "bsc-software-technology",
    "start_term": "2027-autumn",
    "tags": ["first-year"],
    "ects_target": 25,
    "items": [
        {"code": "01001", "start_term": "2027-autumn", "status": "passed", "grade": 12},
        {"item_id": "mine", "code": "02110", "start_term": "2027-autumn", "suggested": True},
    ],
}


async def test_the_link_round_trips_through_validate_plan(snap: Snapshot) -> None:
    out = await call(snap, "make_plan_link", plan_json=PLAN)
    assert out["url"].startswith("http://localhost:3000/plan/import#v1.")
    back = await call(snap, "validate_plan", plan_link=out["url"])
    direct = await call(snap, "validate_plan", plan_json=PLAN)
    assert back["plan"] == direct["plan"]  # same normalised plan: titles, terms, spans, ids
    assert back["issues"] == direct["issues"] == out["issues"]
    assert out["release_id"] == 3 and out["issue_counts"] == back["issue_counts"]


async def test_grades_are_stripped_and_suggested_is_kept(snap: Snapshot) -> None:
    out = await call(snap, "make_plan_link", plan_json=PLAN)
    body = json.loads(plan_codec.unpack(out["url"]))
    assert all("grade" not in i for i in body["items"])
    assert [i.get("suggested") for i in body["items"]] == [None, True]
    assert [i["status"] for i in body["items"]] == ["passed", "planned"]  # statuses stay
    assert body["items"][1]["item_id"] == "mine" and body["items"][0]["item_id"] == "i1"
    assert body["items"][1]["span_periods"] == 2  # filled from the course
    assert "12" not in out["url"] and body["ects_target"] == 25


async def test_site_url_comes_from_the_environment(
    snap: Snapshot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SITE_URL", "https://compass.example/")
    out = await call(snap, "make_plan_link", plan_json={"items": []})
    assert out["url"].startswith("https://compass.example/plan/import#v1.")
    assert out["issues"] == [] and "Fix issues" not in " ".join(out["next_steps"])


async def test_issues_are_reported_but_the_link_is_still_made(snap: Snapshot) -> None:
    plan = {
        "items": [{"code": "01001", "start_term": "2027-autumn"}] * 1
        + [{"code": "01002", "start_term": "2027-autumn"}]
    }
    out = await call(snap, "make_plan_link", plan_json=plan)
    assert {i["code"] for i in out["issues"]} >= {"schedule_clash"}
    assert any("fix_ops" in i for i in out["issues"]) and "Fix issues" in " ".join(
        out["next_steps"]
    )


async def test_a_plan_over_the_compressed_cap_is_refused_with_advice(snap: Snapshot) -> None:
    items = [
        {"item_id": secrets.token_urlsafe(24), "code": "01001", "start_term": "2027-autumn"}
        for _ in range(100)
    ]  # random ids do not compress
    with pytest.raises(ToolError) as e:
        await call(
            snap,
            "make_plan_link",
            plan_json={"description": secrets.token_urlsafe(1500), "items": items},
        )
    assert e.value.code == "plan_too_large" and e.value.status == 422
    assert "compressed" in e.value.message and "Remove items" in e.value.fix


async def test_malformed_input_is_a_structured_error(snap: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(snap, "make_plan_link", plan_json={"items": [{"code": "01001"}]})
    assert e.value.code == "invalid_input" and "start_term" in e.value.message
    with pytest.raises(ToolError) as e2:
        await call(snap, "make_plan_link", plan_json={"items": [{"code": "x", "start_term": "y"}]})
    assert e2.value.code == "invalid_plan"


def test_codec_round_trip_and_caps() -> None:
    link = plan_codec.pack(b'{"items":[]}')
    assert (
        link.startswith("v1.")
        and plan_codec.unpack("https://x/plan/import#" + link) == b'{"items":[]}'
    )
    with pytest.raises(plan_codec.PlanLinkError, match=r"as JSON"):
        plan_codec.pack(b"x" * (plan_codec.MAX_INFLATED_BYTES + 1))
    with pytest.raises(plan_codec.PlanLinkError, match="compressed"):
        plan_codec.pack(secrets.token_bytes(5000))
    with pytest.raises(plan_codec.PlanLinkError, match="fragment"):
        plan_codec.unpack("nothing")
