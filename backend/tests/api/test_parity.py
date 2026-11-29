"""AGT-05: every registry tool is reachable through REST, /v1/tools and (public ones) MCP."""

from catalogue.course_fixtures import FixedSnapshot, mcp_client
from fastapi.testclient import TestClient

from dtuca.api.app import create_app
from dtuca.tools import registry as reg
from dtuca.tools.registry import ToolCtx


def test_same_tools_in_rest_and_openai_list(source: FixedSnapshot) -> None:
    client = TestClient(create_app(source))
    openai = {t["function"]["name"] for t in client.get("/v1/tools").json()}
    rest = {
        p.removeprefix("/api/v1/")
        for p in client.get("/openapi.json").json()["paths"]
        if p.startswith("/api/v1/")
    }
    assert rest == set(reg.REGISTRY.tools)  # nothing hand-written, nothing missing
    assert openai == {d.name for d in reg.REGISTRY.public()}


async def test_mcp_lists_exactly_the_public_tools(source: FixedSnapshot) -> None:
    async with mcp_client(source) as c:
        listed = {t.name for t in (await c.list_tools()).tools}
    assert listed == {d.name for d in reg.REGISTRY.tools.values() if d.auth == "public"}
    assert {"search_courses", "get_courses", "get_dataset_info"} <= listed


async def test_v1_tools_lists_exactly_what_mcp_public_lists(source: FixedSnapshot) -> None:
    openai = {t["function"]["name"] for t in TestClient(create_app(source)).get("/v1/tools").json()}
    async with mcp_client(source) as c:
        assert openai == {t.name for t in (await c.list_tools()).tools}


def test_every_entry_point_is_generated_for_a_tool_added_later(source: FixedSnapshot) -> None:
    r = reg.Registry()

    @r.tool("extra", "A tool added without touching any entry point.", http="POST")
    def extra(ctx: ToolCtx, inp: reg.ErrorBody) -> reg.ErrorBody:
        return inp

    client = TestClient(create_app(source, r))
    assert [t["function"]["name"] for t in client.get("/v1/tools").json()] == ["extra"]
    assert "/api/v1/extra" in client.get("/openapi.json").json()["paths"]
    body = {"code": "a", "message": "b", "fix": "c"}
    assert client.post("/api/v1/extra", json=body).json() == body
