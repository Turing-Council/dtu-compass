"""validate_plan and parse_study_planner_text over REST (POST), /v1/tools and /mcp/public."""

import json
from typing import Any

import pytest
from catalogue.course_fixtures import FixedSnapshot, mcp_client
from fastapi.testclient import TestClient

from dtuca.api.app import create_app

PLAN = {
    "title": "Test",
    "items": [
        {"item_id": "a", "code": "01001", "start_term": "2027-autumn", "grade": 7},
        {"item_id": "b", "code": "02105", "start_term": "2028-spring"},
    ],
}
BAD_PLAN = {"items": [{"item_id": "b", "code": "02105", "start_term": "2027-autumn"}]}
PARSE = {"text": "Autumn 2024\n01001 Maths Passed Grade: 10\nnoise"}


@pytest.fixture
def client(source: FixedSnapshot) -> TestClient:
    return TestClient(create_app(source))


def test_rest_validate_plan_is_a_post_that_is_never_cached(client: TestClient) -> None:
    assert client.get("/api/v1/validate_plan").status_code == 405  # plans never go in a URL
    r = client.post("/api/v1/validate_plan", json={"plan_json": PLAN})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    body = r.json()
    assert [i["code"] for i in body["issues"]] == [
        "recommended_prereq_missing",  # 02101 is recommended for 02105 and not in the plan
        "ects_off_target",  # 5 ECTS in autumn, 5 in spring, target 30
        "ects_off_target",
    ]
    assert [t["term"] for t in body["ects_by_term"]] == ["2027-autumn", "2028-spring"]
    assert body["plan"]["items"][0] == {
        "item_id": "a",
        "code": "01001",
        "start_term": "2027-autumn",
        "span_periods": 1,
        "status": "planned",
    }
    assert body["release_id"] == 7 and body["data_as_of"]["info"] == "2026-01-05"


def test_rest_issues_have_fix_ops(client: TestClient) -> None:
    body = client.post("/api/v1/validate_plan", json={"plan_json": BAD_PLAN}).json()
    codes = {i["code"]: i for i in body["issues"]}
    assert codes["mandatory_prereq_missing"]["fix_ops"] == []
    assert codes["not_offered"]["fix_ops"] == [
        {"type": "update", "item_id": "b", "code": None, "start_term": "2028-spring"}
    ]


def test_rest_issues_carry_the_structured_facts_additively(client: TestClient) -> None:
    body = client.post("/api/v1/validate_plan", json={"plan_json": BAD_PLAN}).json()
    by_code = {i["code"]: i for i in body["issues"]}
    mandatory, not_offered = by_code["mandatory_prereq_missing"], by_code["not_offered"]
    assert mandatory["message"] and mandatory["codes"] == ["02105"]  # message is kept
    assert mandatory["missing_any_of"] == ["01001", "01002"]
    assert (not_offered["term"], not_offered["offered_periods"]) == ("2027-autumn", ["spring"])
    off = by_code["ects_off_target"]
    assert (off["ects"], off["target"], off["codes"]) == (5.0, 30.0, [])
    for issue in body["issues"]:  # every issue has every field: null or empty when n/a
        assert {"codes", "term", "missing_any_of", "slot", "exam_slot"} <= set(issue)
        assert {"offered_periods", "ects", "target"} <= set(issue)
    assert by_code["recommended_prereq_missing"]["missing_any_of"] == ["02101"]


@pytest.mark.parametrize(
    ("body", "code"),
    [
        ({}, "invalid_input"),
        ({"plan_json": PLAN, "plan_link": "v1.x"}, "invalid_input"),
        ({"plan_link": "https://x.example/plan/import#v1.!!"}, "invalid_plan_link"),
        ({"plan_json": {"items": [{"code": "x", "start_term": "2027-autumn"}]}}, "invalid_plan"),
    ],
)
def test_rest_errors_are_422_with_a_fix(
    client: TestClient, body: dict[str, Any], code: str
) -> None:
    r = client.post("/api/v1/validate_plan", json=body)
    assert r.status_code == 422
    assert r.json()["code"] == code and r.json()["fix"]


def test_rest_parse_study_planner_text(client: TestClient) -> None:
    r = client.post("/api/v1/parse_study_planner_text", json=PARSE)
    assert r.status_code == 200
    assert r.json()["items"] == [
        {"code": "01001", "term": "2024-autumn", "status": "passed", "grade": 10}
    ]
    assert r.json()["unrecognised_lines_untrusted"] == ["noise"]


def test_v1_tools_lists_both_with_strict_schemas(client: TestClient) -> None:
    tools = {t["function"]["name"]: t["function"] for t in client.get("/v1/tools").json()}
    assert {"validate_plan", "parse_study_planner_text"} <= tools.keys()
    schema = tools["validate_plan"]["parameters"]
    assert set(schema["required"]) == {"plan_json", "plan_link", "groups"}
    item = schema["properties"]["plan_json"]["anyOf"][0]["properties"]["items"]["items"]
    assert item["additionalProperties"] is False and "grade" in item["properties"]
    assert "text" in tools["parse_study_planner_text"]["parameters"]["properties"]


async def test_mcp_returns_the_same_as_rest(source: FixedSnapshot) -> None:
    client = TestClient(create_app(source))
    async with mcp_client(source) as c:
        listed = {t.name: t for t in (await c.list_tools()).tools}
        for name, args in (
            ("validate_plan", {"plan_json": BAD_PLAN}),
            ("validate_plan", {"plan_json": PLAN, "groups": [{"label": "g", "codes": ["01001"]}]}),
            ("parse_study_planner_text", PARSE),
        ):
            r = await c.call_tool(name, args)
            assert not r.is_error
            rest = client.post(f"/api/v1/{name}", json=args).json()
            assert r.structured_content == rest
            assert json.loads(r.content[0].text) == rest  # type: ignore[union-attr]
    for name in ("validate_plan", "parse_study_planner_text"):
        t = listed[name]
        assert t.annotations and t.annotations.read_only_hint is True
        assert t.output_schema


async def test_export_plan_is_a_public_post_on_rest_and_mcp(source: FixedSnapshot) -> None:
    client = TestClient(create_app(source))
    assert client.get("/api/v1/export_plan").status_code == 405
    r = client.post("/api/v1/export_plan", json={"plan_json": PLAN})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    body = r.json()
    assert body["format"] == "ics" and body["ics"].startswith("BEGIN:VCALENDAR\r\n")
    assert body["event_count"] + len(body["skipped_terms"]) >= 1
    async with mcp_client(source) as c:
        assert "export_plan" in {t.name for t in (await c.list_tools()).tools}
        assert not (await c.call_tool("export_plan", {"plan_json": PLAN})).is_error


async def test_mcp_errors_are_results_with_a_fix(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        r = await c.call_tool("validate_plan", {"plan_link": "v1.!!"})
    assert r.is_error
    body = json.loads(r.content[0].text)  # type: ignore[union-attr]
    assert body["code"] == "invalid_plan_link" and body["fix"]
