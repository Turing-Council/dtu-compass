"""Generated REST routes, /v1/tools and the OpenAPI document (AGT-05, §5 #16)."""

import re
from dataclasses import replace
from typing import Any

import pytest
from catalogue.course_fixtures import FixedSnapshot
from fastapi.testclient import TestClient
from pydantic import BaseModel

from dtuca.api.app import create_app
from dtuca.api.rest import flatten, nest
from dtuca.catalogue.search import CourseFilter
from dtuca.catalogue.snapshot import Snapshot
from dtuca.tools import registry as reg
from dtuca.tools.courses import SearchCoursesIn
from dtuca.tools.registry import ToolCtx

CACHE = "public, s-maxage=300, stale-while-revalidate=86400"


@pytest.fixture
def client(source: FixedSnapshot) -> TestClient:
    return TestClient(create_app(source))


def test_get_search_flattens_filter_and_repeats_arrays(client: TestClient) -> None:
    q: dict[str, Any] = {
        "languages": ["English", "Danish"],
        "ects_min": 5,
        "sort": "code",
        "limit": 1,
    }
    r = client.get("/api/v1/search_courses", params={**q, "include": ["facet_counts"]})
    assert r.status_code == 200
    body = r.json()
    assert [i["code"] for i in body["items"]] == ["01001"]
    assert body["total"] == 2 and body["next_cursor"]
    assert body["facet_counts"]["languages"]["English"] == 2
    page2 = client.get("/api/v1/search_courses", params={**q, "cursor": body["next_cursor"]})
    assert [i["code"] for i in page2.json()["items"]] == ["02105"]


def test_get_courses_with_repeated_codes(client: TestClient) -> None:
    r = client.get("/api/v1/get_courses", params={"codes": ["01001", "02105"], "detail": "stats"})
    assert r.status_code == 200
    assert [c["code"] for c in r.json()["courses"]] == ["01001", "02105"]
    assert "stats" in r.json()["courses"][0]


def test_in_short_over_get(client: TestClient) -> None:
    q = {"codes": ["01001", "02105"], "include": ["in_short"]}
    body = client.get("/api/v1/get_courses", params=q).json()
    assert body["in_short"]["text_en"].startswith("01001 has the highest grades.")


def test_workloads_over_get(client: TestClient) -> None:
    body = client.get("/api/v1/get_dataset_info", params={"include": "workloads"}).json()
    assert [w["code"] for w in body["workloads"]] == ["01001", "02105"]
    assert "workloads" not in client.get("/api/v1/get_dataset_info").json()


def test_new_course_fields_and_random_seed_over_rest(client: TestClient) -> None:
    c = client.get("/api/v1/get_courses", params={"codes": "01001", "detail": "stats"}).json()
    course = c["courses"][0]
    h = course["stats"]["history"][-1]
    assert h["grade_counts"]["12"] == 5 and "answer_counts" in h and h["reexam_only"] is False
    assert course["links"]["kurser_url"].endswith("/01001")
    q: dict[str, Any] = {"sort": "random", "seed": 3}
    a, b = (client.get("/api/v1/search_courses", params=q).json() for _ in range(2))
    assert a == b and a["total"] > 1


def test_get_dataset_info(client: TestClient) -> None:
    r = client.get("/api/v1/get_dataset_info")
    assert r.status_code == 200 and r.json()["release_id"] == 7


def test_get_is_cacheable_with_release_etag(client: TestClient) -> None:
    r = client.get("/api/v1/get_dataset_info")
    assert r.headers["cache-control"] == CACHE
    etag = r.headers["etag"]
    assert re.fullmatch(r'W/"7-[0-9a-f]{16}"', etag)  # release id + hash
    assert r.headers["cache-tag"] == "release"
    again = client.get("/api/v1/get_dataset_info", headers={"If-None-Match": etag})
    assert again.status_code == 304 and again.content == b""
    assert again.headers["etag"] == etag
    other = client.get("/api/v1/get_dataset_info", headers={"If-None-Match": 'W/"6-abc"'})
    assert other.status_code == 200


def test_etag_depends_on_the_query_not_on_parameter_order(client: TestClient) -> None:
    a = client.get("/api/v1/get_courses?codes=01001&codes=02105&detail=stats")
    b = client.get("/api/v1/get_courses?detail=stats&codes=01001&codes=02105")
    c = client.get("/api/v1/get_courses?codes=01001&detail=stats")
    assert a.headers["etag"] == b.headers["etag"] != c.headers["etag"]


def test_etag_changes_with_the_release(course_snapshot: Snapshot) -> None:
    def etag(release_id: int) -> str:
        snap = replace(course_snapshot, release_id=release_id)
        return (
            TestClient(create_app(FixedSnapshot(snap)))
            .get("/api/v1/get_dataset_info")
            .headers["etag"]
        )

    assert etag(7) != etag(8)


def test_not_modified_does_not_run_the_tool(source: FixedSnapshot) -> None:
    r = reg.Registry()
    calls: list[int] = []

    @r.tool("counted", "Counts calls.")
    def counted(ctx: ToolCtx, inp: Echo) -> Echo:
        calls.append(1)
        return inp

    c = TestClient(create_app(source, r))
    etag = c.get("/api/v1/counted?text=a").headers["etag"]
    assert c.get("/api/v1/counted?text=a", headers={"If-None-Match": etag}).status_code == 304
    assert len(calls) == 1


def test_weekday_aliases_work_on_get_like_on_post_and_mcp(client: TestClient) -> None:
    for day in ("Tuesday", "tue", "Tues"):
        r = client.get("/api/v1/search_courses", params={"exclude_days": day})
        assert r.status_code == 200, day
    assert client.get("/api/v1/search_courses?exclude_days=funday").status_code == 422


def test_unknown_course_is_404_json_with_suggestions(client: TestClient) -> None:
    r = client.get("/api/v1/get_courses", params={"codes": "01003"})
    assert r.status_code == 404  # §5 #16: never 200
    body = r.json()
    assert body["code"] == "course_not_found" and body["fix"] and body["message"]
    assert body["not_found"][0]["suggestions"]
    assert r.headers["cache-control"] == "no-store"
    assert "etag" not in r.headers


def test_partial_unknown_is_200_with_not_found(client: TestClient) -> None:
    r = client.get("/api/v1/get_courses", params={"codes": ["01001", "01003"]})
    assert r.status_code == 200 and r.json()["not_found"][0]["code"] == "01003"


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 51},
        {"sort": "nope"},
        {"ects_min": "lots"},
        {"colour": "red"},  # unknown parameter
        {"include": "everything"},
    ],
)
def test_invalid_query_is_422_json(client: TestClient, params: dict[str, Any]) -> None:
    r = client.get("/api/v1/search_courses", params=params)
    assert r.status_code == 422
    body = r.json()
    assert (
        body["code"] == "invalid_input" and body["fix"] and set(body) == {"code", "message", "fix"}
    )
    assert next(iter(params)) in body["message"]
    assert r.headers["cache-control"] == "no-store"


def test_missing_required_codes_is_422(client: TestClient) -> None:
    r = client.get("/api/v1/get_courses")
    assert r.status_code == 422 and "codes" in r.json()["message"]


def test_tool_level_validation_is_422(client: TestClient) -> None:
    codes = [f"0{i:04d}" for i in range(11)]
    r = client.get("/api/v1/get_courses", params={"codes": codes, "detail": "full"})
    assert r.status_code == 422 and "at most 10" in r.json()["message"]


def test_bad_cursor_is_422(client: TestClient) -> None:
    r = client.get("/api/v1/search_courses", params={"cursor": "nonsense!!"})
    assert r.status_code == 422 and r.json()["code"] == "invalid_cursor"


def test_not_ready_is_503() -> None:
    r = TestClient(create_app(FixedSnapshot(None))).get("/api/v1/get_dataset_info")
    assert r.status_code == 503
    assert r.json()["code"] == "not_ready" and r.json()["fix"]


def test_unknown_route_and_method_are_json_errors(client: TestClient) -> None:
    r = client.get("/api/v1/nope")
    assert r.status_code == 404 and r.json()["code"] == "not_found"
    r = client.post("/api/v1/get_dataset_info")
    assert r.status_code == 405 and r.json()["code"] == "http_error"


def test_health_endpoints_still_work(source: FixedSnapshot) -> None:
    c = TestClient(create_app(source))
    assert c.get("/healthz").json() == {"status": "ok"}
    assert c.get("/readyz").json()["release_id"] == 7


# --- POST: tools that are not course-only reads ---------------------------------------------


class Echo(BaseModel):
    text: str
    n: int = 1


@pytest.fixture
def post_client(source: FixedSnapshot) -> TestClient:
    r = reg.Registry()

    @r.tool("echo", "Echo.", http="POST")
    def echo(ctx: ToolCtx, inp: Echo) -> Echo:
        return Echo(text=inp.text * inp.n, n=inp.n)

    @r.tool("mine", "Needs sign-in.", auth="user", http="POST")
    def mine(ctx: ToolCtx, inp: Echo) -> Echo:
        return inp

    return TestClient(create_app(source, r))


def test_post_tool_takes_a_json_body_and_is_not_cached(post_client: TestClient) -> None:
    r = post_client.post("/api/v1/echo", json={"text": "ab", "n": 2})
    assert r.status_code == 200 and r.json() == {"text": "abab", "n": 2}
    assert r.headers["cache-control"] == "no-store" and "etag" not in r.headers
    assert post_client.get("/api/v1/echo").status_code == 405


def test_post_validation_is_422_json(post_client: TestClient) -> None:
    r = post_client.post("/api/v1/echo", json={"n": "x"})
    assert r.status_code == 422 and r.json()["code"] == "invalid_input"


def test_v1_tools_leaves_out_user_tools_but_rest_serves_them(post_client: TestClient) -> None:
    names = {t["function"]["name"] for t in post_client.get("/v1/tools").json()}
    assert names == {"echo"}  # `mine` needs sign-in: not on the public surface


def test_user_tool_is_401_on_rest_even_with_a_bearer(post_client: TestClient) -> None:
    """Sign-in tools are /mcp only (AGT-03); a personal token is not accepted on REST."""
    for headers in ({}, {"Authorization": "Bearer dtuca_pat_anything"}):
        r = post_client.post("/api/v1/mine", json={"text": "a"}, headers=headers)
        assert r.status_code == 401 and r.json()["code"] == "sign_in_tool_not_on_rest"
        assert "/mcp" in r.json()["fix"]


# --- flatten / nest ---------------------------------------------------------------------------


def test_flatten_and_nest_round_trip() -> None:
    flat, groups = flatten(SearchCoursesIn)
    assert set(CourseFilter.model_fields) <= set(flat.model_fields)
    assert "filter" not in flat.model_fields and "query" in flat.model_fields
    given = {"languages": ["English"], "query": "math", "ects_min": 5.0}
    assert nest(given, groups) == {
        "query": "math",
        "filter": {"languages": ["English"], "ects_min": 5.0},
    }
    assert SearchCoursesIn.model_validate(nest(given, groups)).filter.ects_min == 5.0


# --- /v1/tools and OpenAPI --------------------------------------------------------------------


def test_v1_tools_is_an_openai_tool_list(client: TestClient) -> None:
    r = client.get("/v1/tools")
    assert r.headers["x-calls-to"] == "/api/v1/{name}"
    tools = r.json()
    assert [t["function"]["name"] for t in tools] == [d.name for d in reg.REGISTRY.public()]
    for t in tools:
        f = t["function"]
        assert t["type"] == "function" and f["strict"] is True
        assert f["description"] and f["parameters"]["type"] == "object"


def test_openapi_has_one_operation_per_tool(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    for name, d in reg.REGISTRY.tools.items():
        op = spec["paths"][f"/api/v1/{name}"][d.http.lower()]
        assert op["operationId"] == name
        ok = op["responses"]["200"]["content"]["application/json"]["schema"]
        assert ok["$ref"].endswith(f"/{d.output_model.__name__}")
        assert op["responses"]["404"] and op["responses"]["422"]["content"]
    err = spec["components"]["schemas"]["ErrorBody"]["properties"]
    assert "not_found" in err and "NotFound" in spec["components"]["schemas"]
    params = {p["name"]: p for p in spec["paths"]["/api/v1/search_courses"]["get"]["parameters"]}
    assert {"query", "languages", "ects_min", "sort", "limit"} <= params.keys()
    assert params["languages"]["schema"]["type"] == "array"
    assert "/mcp/public" not in spec["paths"]
