"""``/mcp/public`` driven by the SDK's own client over HTTP, against the ASGI app (AGT-01)."""

import json

import httpx2
import pytest
from catalogue.course_fixtures import FixedSnapshot, mcp_client

from dtuca.api.app import create_app
from dtuca.tools import registry as reg

URL = "http://test/mcp/public"


async def test_initialize_and_list_tools(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        assert c.server_info and c.server_info.name == "dtu-compass"
        assert "_untrusted" in (c.instructions or "")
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
        ("nope", {}, "unknown_tool"),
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


async def test_user_tools_are_not_listed_or_callable() -> None:
    r = reg.Registry()

    @r.tool("private", "Needs sign-in.", auth="user", http="POST")
    def private(ctx: reg.ToolCtx, inp: reg.ErrorBody) -> reg.ErrorBody:
        return inp

    async with mcp_client(FixedSnapshot(None), r) as c:
        assert (await c.list_tools()).tools == []
        res = await c.call_tool("private", {"code": "a", "message": "b", "fix": "c"})
    assert res.is_error and json.loads(res.content[0].text)["code"] == "unknown_tool"  # type: ignore[union-attr]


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
