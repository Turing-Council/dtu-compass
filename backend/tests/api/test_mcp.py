"""``/mcp/public`` driven by the SDK's own client over HTTP, against the ASGI app (AGT-01)."""

import json
from importlib.metadata import version
from typing import Any

import httpx2
import pytest
from catalogue.course_fixtures import FixedSnapshot, mcp_client
from fastapi import FastAPI
from mcp.shared.exceptions import MCPError
from pydantic import BaseModel

from dtuca.api import mcp as mcp_api
from dtuca.api.app import create_app
from dtuca.api.mcp import security_from_env
from dtuca.tools import registry as reg

URL = "http://localhost/mcp/public"
PLAN = {"items": [{"item_id": "a", "code": "02105", "start_term": "2027-autumn"}]}


async def test_initialize_and_list_tools(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        assert c.server_info and c.server_info.name == "dtu-compass"
        assert c.server_info.title == "Compass (courses only)"  # the connector name clients show
        assert "_untrusted" in (c.instructions or "")
        assert "signed-in server at" in (c.instructions or "") and "/connect" in (
            c.instructions or ""
        )
        assert "decide_approval" not in (c.instructions or "")
        tools = {t.name: t for t in (await c.list_tools()).tools}
    assert set(tools) == {d.name for d in reg.REGISTRY.public()}
    t = tools["search_courses"]
    assert t.annotations and t.annotations.read_only_hint is True
    assert t.annotations.destructive_hint is None and t.annotations.open_world_hint is False
    assert t.input_schema["properties"]["filter"]
    assert t.output_schema and "items" in t.output_schema["properties"]
    assert "_untrusted" in (t.description or "")


async def test_call_search_courses(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        r = await c.call_tool("search_courses", {"query": "math", "filter": {"levels": ["BSc"]}})
    assert not r.is_error
    assert r.structured_content and r.structured_content["items"][0]["code"] == "01001"
    assert json.loads(r.content[0].text) == r.structured_content  # type: ignore[union-attr]


async def test_call_get_courses_and_dataset_info(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        r = await c.call_tool("get_courses", {"codes": ["02105"], "detail": "full"})
        info = await c.call_tool("get_dataset_info", {})
    assert r.structured_content
    assert r.structured_content["courses"][0]["prerequisites"][0]["any_of"] == ["01001", "01002"]
    assert info.structured_content and info.structured_content["release_id"] == 7


@pytest.mark.parametrize(
    ("name", "args", "code"),
    [
        ("get_courses", {"codes": ["01003"]}, "course_not_found"),
        ("get_courses", {"codes": []}, "invalid_input"),
        ("search_courses", {"limit": 500}, "invalid_input"),
    ],
)
async def test_tool_errors_are_is_error_results_with_a_fix(
    source: FixedSnapshot, name: str, args: dict[str, object], code: str
) -> None:
    async with mcp_client(source) as c:
        r = await c.call_tool(name, args)
    assert r.is_error
    body = json.loads(r.content[0].text)  # type: ignore[union-attr]
    assert body["code"] == code and body["message"] and body["fix"]


async def test_not_ready_is_an_error_result() -> None:
    async with mcp_client(FixedSnapshot(None)) as c:
        r = await c.call_tool("get_dataset_info", {})
    assert r.is_error and json.loads(r.content[0].text)["code"] == "not_ready"  # type: ignore[union-attr]


async def test_new_fields_and_random_seed_over_mcp(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        g = await c.call_tool("get_courses", {"codes": ["01001"], "detail": "stats"})
        s = await c.call_tool("search_courses", {"sort": "random", "seed": 3})
    h = g.structured_content["courses"][0]["stats"]["history"][-1]
    assert h["grade_counts"]["12"] == 5 and h["answer_counts"]["learning"] is None
    assert s.structured_content["total"] > 1


@pytest.mark.parametrize(
    ("name", "args"),
    [
        ("get_dataset_info", {}),
        ("get_courses", {"codes": ["01001", "02105"], "detail": "full"}),
        ("validate_plan", {"plan_json": PLAN}),
    ],
)
async def test_fields_added_by_a_release_do_not_break_a_client_connected_before_it(
    source: FixedSnapshot, monkeypatch: pytest.MonkeyPatch, name: str, args: dict[str, Any]
) -> None:
    """The SDK's client checks each answer against the tool list it already holds (AGT-05)."""

    def newer(node: Any) -> Any:  # the next release: one more field in every object
        if isinstance(node, dict):
            return {**{k: newer(v) for k, v in node.items()}, "added_later": 1}
        return [newer(v) for v in node] if isinstance(node, list) else node

    async def invoke(d: reg.ToolDef, ctx: reg.ToolCtx, inp: BaseModel) -> dict[str, Any]:
        return newer(await reg.invoke(d, ctx, inp))  # type: ignore[no-any-return]

    async with mcp_client(source) as c:
        await c.list_tools()
        monkeypatch.setattr(mcp_api, "invoke", invoke)
        r = await c.call_tool(name, args)
    assert not r.is_error
    assert r.structured_content and r.structured_content["added_later"] == 1


async def test_user_tools_are_not_listed_or_callable() -> None:
    r = reg.Registry()

    @r.tool("private", "Needs sign-in.", auth="user", http="POST")
    def private(ctx: reg.ToolCtx, inp: reg.ErrorBody) -> reg.ErrorBody:
        return inp

    async with mcp_client(FixedSnapshot(None), r) as c:
        assert (await c.list_tools()).tools == []
        with pytest.raises(MCPError) as e:
            await c.call_tool("private", {"code": "a", "message": "b", "fix": "c"})
    assert e.value.code == -32602


async def test_endpoint_is_stateless(source: FixedSnapshot) -> None:
    """No session id is issued or needed: any replica can answer any request."""
    app = create_app(source)
    async with app.router.lifespan_context(app):
        async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app)) as http:
            r = await http.post(
                URL,
                headers={"Accept": "application/json, text/event-stream"},
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {"name": "get_dataset_info", "arguments": {}},
                },
            )
    assert r.status_code == 200
    assert "mcp-session-id" not in r.headers
    assert r.json()["result"]["structuredContent"]["release_id"] == 7


async def test_unknown_tool_is_a_jsonrpc_invalid_params_error(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        with pytest.raises(MCPError) as e:
            await c.call_tool("nope", {})
    assert e.value.code == -32602 and "search_courses" in e.value.message


async def test_server_info_carries_the_package_version(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        assert c.server_info and c.server_info.version == version("dtuca")


# --- transport: GET, DNS rebinding -------------------------------------------------------------

_LIST = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
_HEADERS = {"accept": "application/json, text/event-stream"}


async def _post(
    app: FastAPI, headers: dict[str, str], base: str = "http://localhost"
) -> httpx2.Response:
    async with app.router.lifespan_context(app):
        transport = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transport) as http:
            return await http.post(
                f"{base}/mcp/public", headers={**_HEADERS, **headers}, json=_LIST
            )


async def test_get_is_405_not_an_open_stream(source: FixedSnapshot) -> None:
    app = create_app(source)
    async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app)) as http:
        r = await http.get(URL, headers={"accept": "text/event-stream"})
    assert r.status_code == 405 and r.headers["allow"] == "POST"
    assert r.json()["code"] == "http_error"


async def test_foreign_origin_is_403(source: FixedSnapshot) -> None:
    r = await _post(create_app(source), {"origin": "https://evil.example"})
    assert r.status_code == 403


async def test_foreign_host_is_421(source: FixedSnapshot) -> None:
    r = await _post(create_app(source), {}, base="http://evil.example")
    assert r.status_code == 421


@pytest.mark.parametrize("origin", [None, "http://localhost:3000", "http://127.0.0.1:8080"])
async def test_no_origin_and_local_origins_work(source: FixedSnapshot, origin: str | None) -> None:
    r = await _post(create_app(source), {"origin": origin} if origin else {})
    assert r.status_code == 200 and r.json()["result"]["tools"]


@pytest.mark.parametrize(
    ("origin", "status"), [("https://compass.example", 200), ("https://evil.example", 403)]
)
async def test_configured_host_and_origin_are_allowed(
    source: FixedSnapshot, origin: str, status: int
) -> None:
    env = {"MCP_ALLOWED_HOSTS": "compass.example", "MCP_ALLOWED_ORIGINS": "https://compass.example"}
    app = create_app(source, mcp_security=security_from_env(env))
    r = await _post(app, {"origin": origin}, base="https://compass.example")
    assert r.status_code == status
