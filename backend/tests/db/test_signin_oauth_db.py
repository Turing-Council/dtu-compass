"""``/mcp`` with council access tokens next to PATs (AGT-07, SEC-05, ADR-010): the end-to-end
flow as the token's user, the audit identity, scope mapping, unknown or deleted subjects, a web
token refused at ``/mcp``, and an unreachable issuer."""

import json
from typing import Any

import httpx2
import pytest
from catalogue.course_fixtures import FixedSnapshot
from oidc_mock import SUB, MockIssuer
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, sessionmaker

from db.signin import ORIGIN, bearer, make_snapshot, make_user, mcp_client
from dtuca import auth
from dtuca.api.app import create_app
from dtuca.catalogue.snapshot import Snapshot
from dtuca.db import models as m
from dtuca.tools import registry as reg

pytestmark = pytest.mark.db

_LIST = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
_ACCEPT = {"accept": "application/json, text/event-stream"}


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reg, "WRITES_PER_SECOND", 10_000)
    monkeypatch.setenv("PUBLIC_API_URL", ORIGIN)
    monkeypatch.setenv("SITE_URL", "https://compass.example")
    monkeypatch.delenv("APP_ENV", raising=False)


@pytest.fixture
def snap() -> Snapshot:
    return make_snapshot()


def council_user(f: sessionmaker[Session], sub: str = SUB) -> str:
    """A user as the web sign-in callback will leave it: ``idp_subject`` is the council ``sub``."""
    with f.begin() as s:
        user = auth.create_user(s, "Council Student")
        user.idp_subject = sub
        return str(user.id)


async def post_mcp(snap: Snapshot, f: sessionmaker[Session], token: str) -> httpx2.Response:
    app = create_app(FixedSnapshot(snap), sessions=f)
    async with app.router.lifespan_context(app):
        async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app)) as http:
            return await http.post(
                f"{ORIGIN}/mcp", headers={**_ACCEPT, **bearer(token)}, json=_LIST
            )


def count_users(f: sessionmaker[Session]) -> int:
    with f() as s:
        return s.scalar(select(func.count()).select_from(m.AppUser)) or 0


async def test_a_council_token_edits_a_plan_as_its_user_audited_as_oauth(
    snap: Snapshot, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    uid = council_user(factory)
    async with mcp_client(snap, factory, issuer.token()) as c:
        names = {t.name for t in (await c.list_tools()).tools}
        assert {"get_me", "create_plan", "edit_plan"} <= names
        assert c.server_info and c.server_info.title == "Compass"
        made = (await c.call_tool("create_plan", {"title": "Via Claude"})).structured_content
        assert made and made["version"] == 1
        me = (await c.call_tool("get_me", {})).structured_content
        assert me and [p["plan_id"] for p in me["plans"]] == [made["plan_id"]]
        edit = (await c.call_tool("edit_plan", {
            "plan_id": made["plan_id"],
            "ops": [{"type": "add", "code": "42620", "start_term": "2028-jan"}],
        })).structured_content  # fmt: skip
        assert edit and edit["version"] == 2
        got = (await c.call_tool("get_plan", {"plan_id": made["plan_id"]})).structured_content
        assert got and [i["code"] for i in got["items"]] == ["42620"]
    with factory() as s:
        vs = s.scalars(select(m.PlanVersion)).all()
        assert {(str(v.actor_user_id), v.actor_kind, v.client_id) for v in vs} == {
            (uid, "mcp", "oauth:claude-ai")
        }


async def test_oauth_scopes_map_to_plan_scopes(
    snap: Snapshot, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    council_user(factory)
    reader = issuer.token(scope="openid compass.plans.read plans:write")  # PAT names don't count
    async with mcp_client(snap, factory, reader) as c:
        names = {t.name for t in (await c.list_tools()).tools}
        assert "get_me" in names and "create_plan" not in names
        r: Any = await c.call_tool("create_plan", {"title": "x"})
        assert r.is_error and json.loads(r.content[0].text)["code"] == "insufficient_scope"
    principal = auth.authenticate(factory, f"Bearer {reader}", ORIGIN)
    assert principal.scopes == {"plans:read"} and principal.token_id is None
    ctx = auth.with_principal(reg.ToolCtx(reg.CallerKind.ANONYMOUS, frozenset(), snap), principal)
    assert ctx.caller is reg.CallerKind.MCP_OAUTH and ctx.client_id == "oauth:claude-ai"


async def test_an_oauth_token_without_compass_scopes_sees_get_me_and_how_to_fix_it(
    snap: Snapshot, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    """I-3: Keycloak drops scopes a client may not ask for, so sign-in works but the token has no
    compass.plans.*. get_me still says who you are and how to get them; the hint is OAuth's."""
    council_user(factory)
    bare = issuer.token(scope="openid profile")
    async with mcp_client(snap, factory, bare) as c:
        names = {t.name for t in (await c.list_tools()).tools}
        assert "get_me" in names and not names & {"get_plan", "edit_plan", "create_plan"}
        me: Any = (await c.call_tool("get_me", {})).structured_content
        assert me["display_name_untrusted"] == "Council Student"
        assert me["plans"] is None and me["scopes"] == []  # titles need plans:read
        assert any("compass.plans.read" in n and "reconnect" in n.lower() for n in me["next_steps"])
        r: Any = await c.call_tool(
            "edit_plan", {"plan_id": "x", "ops": [{"type": "remove", "item_id": "i1"}]}
        )
        e = json.loads(r.content[0].text)
        assert r.is_error and e["code"] == "insufficient_scope"
        assert "compass.plans.write" in e["fix"] and "personal" not in e["fix"].lower()


@pytest.mark.parametrize("deleted", [False, True])
async def test_an_unknown_or_deleted_subject_is_told_to_sign_in_on_the_web(
    snap: Snapshot, factory: sessionmaker[Session], issuer: MockIssuer, deleted: bool
) -> None:
    if deleted:
        council_user(factory)
        with factory.begin() as s:
            s.execute(delete(m.AppUser))  # account deletion leaves no row (ACC-04)
    before = count_users(factory)
    r = await post_mcp(snap, factory, issuer.token())
    assert r.status_code == 401
    assert r.json()["code"] == "account_not_found"
    assert "Sign in on the web at https://compass.example first" in r.json()["fix"]
    assert r.headers["www-authenticate"].startswith(
        'Bearer error="invalid_token", error_description="No DTU Compass account for this '
        'sign-in: sign in on the web first", resource_metadata="'
    )
    assert count_users(factory) == before  # never created or brought back from here


async def test_a_web_token_is_refused_at_mcp_and_pats_still_work(
    snap: Snapshot, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    council_user(factory)
    web = issuer.token(aud=auth.WEB_AUDIENCE)
    r = await post_mcp(snap, factory, web)
    assert r.status_code == 401 and r.json()["code"] == "invalid_token"
    assert web not in r.text
    _, pat = make_user(factory)
    assert (await post_mcp(snap, factory, pat)).status_code == 200
    assert (await post_mcp(snap, factory, issuer.token())).status_code == 200


async def test_an_unreachable_issuer_is_503_and_pats_keep_working(
    snap: Snapshot, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    council_user(factory)
    issuer.discovery.respond(502)
    r = await post_mcp(snap, factory, issuer.token())
    assert r.status_code == 503 and r.json()["code"] == "auth_unavailable"
    _, pat = make_user(factory)
    assert (await post_mcp(snap, factory, pat)).status_code == 200
