"""recommend_courses over REST (POST), /v1/tools and /mcp/public."""

import json

import pytest
from catalogue.course_fixtures import FixedSnapshot, mcp_client
from fastapi.testclient import TestClient

from dtuca.api.app import create_app
from dtuca.catalogue.snapshot import Snapshot

pytestmark = pytest.mark.usefixtures("embedder")


@pytest.fixture
def client(embedded_snapshot: Snapshot) -> TestClient:
    return TestClient(create_app(FixedSnapshot(embedded_snapshot)))


def test_rest_is_a_post_that_is_never_cached(client: TestClient) -> None:
    assert client.get("/api/v1/recommend_courses").status_code == 405  # a basket stays out of URLs
    r = client.post(
        "/api/v1/recommend_courses",
        json={"basket_codes": ["02101"], "filter": {"languages": ["English"]}, "limit": 2},
    )
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    body = r.json()
    assert body["items"][0]["code"] == "02200"
    assert body["items"][0]["breakdown"][0]["code"] == "02101"
    assert body["next_cursor"] is None or isinstance(body["next_cursor"], str)


def test_rest_errors_say_how_to_fix_the_call(client: TestClient) -> None:
    r = client.post("/api/v1/recommend_courses", json={})
    assert r.status_code == 422 and r.json()["code"] == "invalid_input"
    r = client.post("/api/v1/recommend_courses", json={"basket_codes": ["99999"]})
    assert r.status_code == 422 and r.json()["code"] == "no_usable_input" and r.json()["fix"]


def test_rest_on_a_release_without_vectors_is_503(source: FixedSnapshot) -> None:
    r = TestClient(create_app(source)).post(
        "/api/v1/recommend_courses", json={"basket_codes": ["01001"]}
    )
    assert r.status_code == 503 and r.json()["code"] == "embeddings_unavailable"


def test_openai_tools_list_has_it_with_a_strict_schema(client: TestClient) -> None:
    tools = {t["function"]["name"]: t["function"] for t in client.get("/v1/tools").json()}
    fn = tools["recommend_courses"]
    params = fn["parameters"]
    assert set(params["required"]) == set(params["properties"])
    assert {
        "basket_codes",
        "interests_text",
        "filter",
        "cursor",
        "limit",
        "include",
        "plan_json",
        "plan_link",
        "plan_id",
    } == set(params["properties"])
    assert (
        "search_courses" in tools and "mode" in tools["search_courses"]["parameters"]["properties"]
    )


async def test_mcp_public_lists_and_calls_it(embedded_snapshot: Snapshot) -> None:
    async with mcp_client(FixedSnapshot(embedded_snapshot)) as c:
        tools = {t.name: t for t in (await c.list_tools()).tools}
        r = await c.call_tool(
            "recommend_courses", {"basket_codes": ["02101"], "interests_text": "matrices"}
        )
    t = tools["recommend_courses"]
    assert t.annotations and t.annotations.read_only_hint is True
    assert not r.is_error and r.structured_content
    assert r.structured_content["items"][0]["breakdown"]
    assert json.loads(r.content[0].text) == r.structured_content  # type: ignore[union-attr]
