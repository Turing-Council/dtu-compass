"""fits_terms / prereqs_met (SRCH-04, PLAN-07) over REST and MCP: search_courses and
recommend_courses, with the plan as JSON or as a link, never in a URL."""

import json
from typing import Any

import pytest
from catalogue.course_fixtures import FixedSnapshot, mcp_client
from catalogue.factories import offering, snapshot
from fastapi.testclient import TestClient

from dtuca.api.app import create_app
from dtuca.catalogue.snapshot import PrereqRef, Snapshot
from dtuca.tools import registry as reg


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering("01001", offered_periods=("autumn",), slots=("E1A",)),
        offering("01002", offered_periods=("autumn",), slots=("E1A",)),  # clashes with 01001
        offering("01003", offered_periods=("autumn",), slots=("E3A",)),
        offering(
            "02105",
            offered_periods=("spring",),
            slots=("F2A",),
            prereqs=(
                PrereqRef(from_code="01001", kind="mandatory", group_id=1),
                PrereqRef(from_code="01003", kind="mandatory", group_id=1),
            ),
        ),
        offering("02106", offered_periods=("spring",), slots=("F4A",)),
        release_id=5,
    )


@pytest.fixture
def client(snap: Snapshot) -> TestClient:
    return TestClient(create_app(FixedSnapshot(snap)))


PLAN = {"items": [{"item_id": "a", "code": "01001", "start_term": "2027-autumn"}]}


def post(client: TestClient, filt: dict[str, Any], **extra: Any) -> dict[str, Any]:
    r = client.post("/api/v1/search_courses", json={"filter": filt, "plan_json": PLAN, **extra})
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"  # a plan is never cached
    return r.json()  # type: ignore[no-any-return]


def fitting(body: dict[str, Any]) -> dict[str, list[str] | None]:
    return {i["code"]: i["fits_terms"] for i in body["items"]}


def test_search_with_a_plan_filters_by_fit_and_reports_the_terms(client: TestClient) -> None:
    body = post(client, {"fits_terms": ["2027-autumn"]})
    assert fitting(body) == {"01003": ["2027-autumn"]}  # 01002 clashes, 01001 is planned
    both = post(client, {"fits_terms": ["2027-autumn", "2028-spring"]})
    assert fitting(both) == {
        "01003": ["2027-autumn"],
        "02105": ["2028-spring"],
        "02106": ["2028-spring"],
    }
    assert both["total"] == 3


def test_prereqs_met_is_evaluated_per_term(client: TestClient) -> None:
    body = post(client, {"fits_terms": ["2026-spring", "2028-spring"], "prereqs_met": True})
    # 02105 needs 01001 or 01003 first: only the plan's 2027-autumn course, so only 2028-spring.
    assert fitting(body)["02105"] == ["2028-spring"]
    before = post(client, {"fits_terms": ["2026-spring"], "prereqs_met": True})
    assert "02105" not in fitting(before) and "02106" in fitting(before)


def test_prereqs_met_alone_asks_whether_the_plan_covers_them(client: TestClient) -> None:
    body = post(client, {"prereqs_met": True})
    assert set(fitting(body)) == {"01001", "01002", "01003", "02105", "02106"}
    assert set(fitting(body).values()) == {None}  # no terms asked: fits_terms stays null
    empty = client.post(
        "/api/v1/search_courses",
        json={"filter": {"prereqs_met": True}, "plan_json": {"items": []}},
    ).json()
    assert "02105" not in fitting(empty) and "02106" in fitting(empty)


def test_the_filter_combines_with_the_others_and_facets_follow_it(client: TestClient) -> None:
    body = post(client, {"fits_terms": ["2028-spring"], "slots": ["F4A"]}, include=["facet_counts"])
    assert fitting(body) == {"02106": ["2028-spring"]}
    assert body["facet_counts"]["slots"]["F2A"] == 1  # facet counts honour the fit filter too


def test_a_plan_link_works_like_plan_json(client: TestClient) -> None:
    url = client.post("/api/v1/make_plan_link", json={"plan_json": PLAN}).json()["url"]
    body = client.post(
        "/api/v1/search_courses",
        json={"filter": {"fits_terms": ["2027-autumn"]}, "plan_link": url},
    ).json()
    assert fitting(body) == {"01003": ["2027-autumn"]}


def test_pages_with_a_plan_keep_their_cursor_and_a_new_plan_restarts_it(client: TestClient) -> None:
    first = post(client, {"fits_terms": ["2028-spring"]}, limit=1)
    assert first["next_cursor"]
    second = post(client, {"fits_terms": ["2028-spring"]}, limit=1, cursor=first["next_cursor"])
    assert [i["code"] for i in second["items"]] != [i["code"] for i in first["items"]]
    other = {"items": [{"item_id": "a", "code": "02106", "start_term": "2028-spring"}]}
    r = client.post(
        "/api/v1/search_courses",
        json={
            "filter": {"fits_terms": ["2028-spring"]},
            "plan_json": other,
            "limit": 1,
            "cursor": first["next_cursor"],
        },
    )
    assert [i["code"] for i in r.json()["items"]] == ["02105"]  # offset 0 of this plan's result


def test_get_without_a_plan_is_unchanged_and_reports_no_terms(client: TestClient) -> None:
    r = client.get("/api/v1/search_courses", params={"periods": "autumn"})
    assert r.status_code == 200 and "s-maxage" in r.headers["cache-control"]  # still cacheable
    assert {i["fits_terms"] for i in r.json()["items"]} == {None}


def test_get_cannot_carry_a_plan_and_says_to_post(client: TestClient) -> None:
    r = client.get("/api/v1/search_courses", params={"fits_terms": "2027-autumn"})
    assert r.status_code == 422 and r.json()["code"] == "plan_required"
    assert "POST" in r.json()["fix"]
    r = client.get("/api/v1/search_courses", params={"plan_link": "v1.x"})
    assert r.status_code == 422  # the GET operation has no plan fields


def test_post_without_a_plan_and_with_a_bad_input_is_422(client: TestClient) -> None:
    r = client.post("/api/v1/search_courses", json={"filter": {"prereqs_met": True}})
    assert r.status_code == 422 and r.json()["code"] == "plan_required"
    for body in (
        {"filter": {"fits_terms": ["2027-winter"]}, "plan_json": PLAN},
        {"plan_json": PLAN, "plan_link": "v1.x"},
        {"plan_json": PLAN, "plan_id": "x"},
    ):
        r = client.post("/api/v1/search_courses", json=body)
        assert r.status_code == 422 and r.json()["code"] == "invalid_input", body


def test_plan_id_needs_a_signed_in_caller(client: TestClient) -> None:
    r = client.post(
        "/api/v1/search_courses",
        json={
            "filter": {"fits_terms": ["2027-autumn"]},
            "plan_id": "4c1ed3a3-7c4b-4b23-8f87-1c7a7b3e9d11",
        },
    )
    assert r.status_code == 401 and r.json()["code"] == "auth_required"


def test_a_plan_that_is_given_but_not_asked_for_is_not_read(client: TestClient) -> None:
    body = post(client, {})
    assert body["total"] == 5 and {i["fits_terms"] for i in body["items"]} == {None}


def test_a_malformed_plan_is_a_422_naming_the_item(client: TestClient) -> None:
    r = client.post(
        "/api/v1/search_courses",
        json={
            "filter": {"fits_terms": ["2027-autumn"]},
            "plan_json": {"items": [{"code": "x", "start_term": "2027-autumn"}]},
        },
    )
    assert r.status_code == 422 and r.json()["code"] == "invalid_plan"


# --- registry, schemas, parity -------------------------------------------------------------


def test_the_path_has_a_get_and_a_post_operation_with_distinct_ids(client: TestClient) -> None:
    path = client.get("/openapi.json").json()["paths"]["/api/v1/search_courses"]
    assert set(path) == {"get", "post"}
    assert (path["get"]["operationId"], path["post"]["operationId"]) == (
        "search_courses",
        "search_courses_post",
    )
    get_params = {p["name"] for p in path["get"]["parameters"]}
    assert {"fits_terms", "prereqs_met"} <= get_params
    assert not get_params & {"plan_json", "plan_link", "plan_id"}
    body = path["post"]["requestBody"]["content"]["application/json"]["schema"]
    assert body["$ref"].endswith("SearchCoursesIn")


def test_mcp_and_openai_publish_one_search_tool_that_takes_the_plan(client: TestClient) -> None:
    d = reg.REGISTRY.tools["search_courses"]
    assert d.http == "GET" and d.post_fields == ("plan_json", "plan_link", "plan_id")
    props = d.input_schema()["properties"]
    assert {"plan_json", "plan_link", "plan_id"} <= set(props)
    tools = {t["function"]["name"]: t["function"] for t in client.get("/v1/tools").json()}
    strict = tools["search_courses"]["parameters"]
    assert set(strict["required"]) == set(strict["properties"])  # strict mode: all required
    assert "plan_json" in strict["properties"]


async def test_mcp_search_with_a_plan(snap: Snapshot) -> None:
    async with mcp_client(FixedSnapshot(snap)) as c:
        r = await c.call_tool(
            "search_courses",
            {"filter": {"fits_terms": ["2027-autumn"]}, "plan_json": PLAN},
        )
        bad = await c.call_tool("search_courses", {"filter": {"fits_terms": ["2027-autumn"]}})
        anon = await c.call_tool("search_courses", {"plan_id": "x"})
    assert not r.is_error and r.structured_content
    assert fitting(r.structured_content) == {"01003": ["2027-autumn"]}
    assert bad.is_error and json.loads(bad.content[0].text)["code"] == "plan_required"  # type: ignore[union-attr]
    assert not anon.is_error  # a plan_id with no filter that needs it is not read


def test_costs_count_the_plan_check() -> None:
    d = reg.REGISTRY.tools["search_courses"]
    plain = d.input_model.model_validate({})
    with_plan = d.input_model.model_validate({"filter": {"fits_terms": ["2027-autumn"]}})
    assert (d.cost_for(plain), d.cost_for(with_plan)) == (1, 2)
    r = reg.REGISTRY.tools["recommend_courses"]
    inp = {"basket_codes": ["01001"]}
    assert r.cost_for(r.input_model.model_validate(inp)) == 3
    assert r.cost_for(r.input_model.model_validate({**inp, "filter": {"prereqs_met": True}})) == 4


def test_the_pure_search_refuses_the_filter_without_a_plan(snap: Snapshot) -> None:
    from dtuca.catalogue.search import CourseFilter, SearchRequest, search

    with pytest.raises(ValueError, match="need a plan"):
        search(snap, SearchRequest(filter=CourseFilter(fits_terms=["2027-autumn"])))
    assert CourseFilter(fits_terms=["2027-AUTUMN "]).fits_terms == ["2027-autumn"]  # normalised


# --- recommend_courses ---------------------------------------------------------------------


@pytest.mark.usefixtures("embedder")
def test_recommend_fills_several_terms_in_one_call(embedded_snapshot: Snapshot) -> None:
    client = TestClient(create_app(FixedSnapshot(embedded_snapshot)))
    plan = {"items": [{"item_id": "a", "code": "02101", "start_term": "2027-autumn"}]}
    terms = ["2027-autumn", "2028-spring"]

    def call(filt: dict[str, Any]) -> dict[str, list[str] | None]:
        r = client.post(
            "/api/v1/recommend_courses",
            json={"basket_codes": ["02101"], "filter": filt, "plan_json": plan},
        )
        assert r.status_code == 200, r.text
        return fitting(r.json())

    loose = call({"fits_terms": terms})
    assert loose["02200"] == terms and "02101" not in loose
    strict = call({"fits_terms": terms, "prereqs_met": True})
    # 02200 also needs 02210 (a second mandatory group) that the plan lacks; 02210 only
    # recommends 02101, so it stays.
    assert "02200" not in strict and strict["02210"] == terms
    only_spring = call({"fits_terms": ["2027-autumn"], "prereqs_met": True})
    assert "02200" not in only_spring
    no_plan = client.post(
        "/api/v1/recommend_courses",
        json={"basket_codes": ["02101"], "filter": {"fits_terms": terms}},
    )
    assert no_plan.status_code == 422 and no_plan.json()["code"] == "plan_required"


@pytest.mark.usefixtures("embedder")
def test_recommend_resolves_the_plan_before_it_embeds_the_text(
    embedded_snapshot: Snapshot,
) -> None:
    from dtuca.catalogue.embeddings import reset_embedder

    reset_embedder()  # the model is now unavailable: embedding first would answer 503
    client = TestClient(create_app(FixedSnapshot(embedded_snapshot)))
    r = client.post(
        "/api/v1/recommend_courses",
        json={
            "interests_text": "matrices",
            "filter": {"fits_terms": ["2027-autumn"]},
            "plan_id": "4c1ed3a3-7c4b-4b23-8f87-1c7a7b3e9d11",
        },
    )
    assert r.status_code == 401 and r.json()["code"] == "auth_required"
    r = client.post(
        "/api/v1/recommend_courses",
        json={"interests_text": "matrices", "filter": {"prereqs_met": True}},
    )
    assert r.status_code == 422 and r.json()["code"] == "plan_required"


def test_the_post_variant_documents_the_plan_id_401(client: TestClient) -> None:
    post = client.get("/openapi.json").json()["paths"]["/api/v1/search_courses"]["post"]
    assert "401" in post["responses"]
