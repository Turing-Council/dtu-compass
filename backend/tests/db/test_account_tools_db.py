"""The account page's tools (ACC-03, ACC-04, ACC-05, SEC-05, SEC-07, ADR-013;
``dtuca.tools.account``): personal tokens shown once and stored hashed, listed without secrets,
revoked, capped (also under concurrent creates, and per day), created only after a recent sign-in,
and never by a token, an agent or the assistant; plain-text names; the display name and the data
export, for the web app and agents alike."""

import threading
import time
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from catalogue.course_fixtures import FixedSnapshot
from fastapi.testclient import TestClient
from mcp.shared.exceptions import MCPError
from oidc_mock import SUB, MockIssuer
from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from db.signin import ORIGIN, ctx_for, make_snapshot, make_user, mcp_client
from db.test_web_signin_db import (  # noqa: F401  (the autouse fixtures: env, caches)
    SAME,
    SITE,
    _env,
    _fresh_caches,
    me,
    sign_in,
)
from dtuca import auth
from dtuca.api import web_auth
from dtuca.api.app import create_app
from dtuca.db import models as m
from dtuca.tools import account
from dtuca.tools import registry as reg
from dtuca.tools.account import CreatePersonalTokenIn, create_personal_token
from dtuca.tools.registry import CallerKind, ToolError

pytestmark = pytest.mark.db

SNAP = make_snapshot()
WEB_TOOLS: tuple[tuple[str, dict[str, Any]], ...] = (
    ("create_personal_token", {"name": "x", "scopes": ["plans:read"]}),
    ("list_personal_tokens", {}),
    ("revoke_personal_token", {"token_id": str(uuid4())}),
)


@pytest.fixture
def client(factory: sessionmaker[Session], issuer: MockIssuer) -> Iterator[TestClient]:
    app = create_app(FixedSnapshot(SNAP), sessions=factory)
    with TestClient(app, base_url=SITE, follow_redirects=False) as c:
        r = sign_in(c, issuer)
        assert r.status_code == 303, r.text
        yield c


def rest(c: TestClient, tool: str, **body: Any) -> Any:
    return c.post(f"/api/v1/{tool}", json=body, headers=SAME)


def create(c: TestClient, name: str = "laptop", scopes: tuple[str, ...] = ("plans:read",)) -> Any:
    return rest(c, "create_personal_token", name=name, scopes=list(scopes))


def age_sign_in(f: sessionmaker[Session], by: timedelta) -> None:
    with f.begin() as s:
        s.execute(update(m.WebSession).values(auth_time=datetime.now(UTC) - by))


def test_a_token_is_shown_once_stored_hashed_and_works_on_mcp(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    r = create(client, "Claude Desktop", ("plans:write", "plans:read"))
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "no-store"
    out = r.json()
    token = out.pop("token")
    assert token.startswith(auth.PREFIX)
    assert out["name_untrusted"] == "Claude Desktop" and out["last_used_at"] is None
    assert out["scopes"] == ["plans:read", "plans:write"]  # sorted
    with factory() as s:
        row = s.scalars(select(m.PersonalToken)).one()
        assert row.hash == auth.hash_token(token) and token not in (row.hash, row.name)
        uid = s.scalar(select(m.AppUser.id).where(m.AppUser.idp_subject == SUB))
    p = auth.authenticate(factory, f"Bearer {token}", ORIGIN)
    assert (p.user_id, p.scopes) == (uid, frozenset({"plans:read", "plans:write"}))

    listed = rest(client, "list_personal_tokens").json()
    assert listed["max_tokens"] == account.MAX_TOKENS
    [t] = listed["tokens"]
    assert t["token_id"] == out["token_id"] and t["last_used_at"] is not None  # used just now
    assert "token" not in t and "hash" not in t and token not in str(listed)


def test_scopes_must_be_a_non_empty_subset(client: TestClient) -> None:
    for scopes in ((), ("plans:admin",), ("plans:read", "admin")):
        r = create(client, scopes=scopes)
        assert (r.status_code, r.json()["code"]) == (422, "invalid_input"), scopes
    assert (create(client, name="").status_code, create(client, name="x" * 81).status_code) == (
        422,
        422,
    )
    assert rest(client, "list_personal_tokens").json()["tokens"] == []


def test_revoking_ends_access_and_only_for_your_own_tokens(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    out = create(client).json()
    _, others = make_user(factory)
    with factory() as s:
        other_id = s.scalar(
            select(m.PersonalToken.id).where(m.PersonalToken.hash == auth.hash_token(others))
        )
    for tid in (str(other_id), "not-a-uuid", str(uuid4())):
        r = rest(client, "revoke_personal_token", token_id=tid)
        assert (r.status_code, r.json()["code"]) == (404, "token_not_found")
    auth.authenticate(factory, f"Bearer {others}", ORIGIN)  # someone else's still works

    r = rest(client, "revoke_personal_token", token_id=out["token_id"])
    assert r.json() == {"token_id": out["token_id"], "revoked": True}
    with pytest.raises(auth.AuthError):
        auth.authenticate(factory, f"Bearer {out['token']}", ORIGIN)
    assert rest(client, "list_personal_tokens").json()["tokens"] == []
    again = rest(client, "revoke_personal_token", token_id=out["token_id"])
    assert again.status_code == 404


def test_live_tokens_are_capped_and_revoking_frees_a_place(client: TestClient) -> None:
    made = [create(client, f"t{n}").json() for n in range(account.MAX_TOKENS)]
    r = create(client)
    assert (r.status_code, r.json()["code"]) == (409, "too_many_tokens")
    rest(client, "revoke_personal_token", token_id=made[0]["token_id"])
    assert create(client).status_code == 200
    assert len(rest(client, "list_personal_tokens").json()["tokens"]) == account.MAX_TOKENS


def test_creating_needs_a_recent_sign_in_listing_and_revoking_do_not(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    tid = create(client).json()["token_id"]
    for by in (timedelta(minutes=11), timedelta(minutes=-2)):  # too old, or "in the future"
        age_sign_in(factory, by)
        r = create(client)
        assert (r.status_code, r.json()["code"]) == (403, "recent_sign_in_required")
        # the page asks first, so nobody fills in a form for nothing
        assert rest(client, "list_personal_tokens").json()["signed_in_recently"] is False
    assert len(rest(client, "list_personal_tokens").json()["tokens"]) == 1
    assert rest(client, "revoke_personal_token", token_id=tid).status_code == 200
    age_sign_in(factory, timedelta(minutes=9))
    assert rest(client, "list_personal_tokens").json()["signed_in_recently"] is True
    assert create(client).status_code == 200


async def test_no_token_agent_or_assistant_can_reach_the_account_tools(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    _, tok = make_user(factory)
    pat = ctx_for(SNAP, factory, tok)
    for ctx in (  # a PAT (minting a PAT with a PAT), an OAuth agent, the assistant
        pat,
        replace(pat, caller=CallerKind.MCP_OAUTH, client_id="oauth:agent"),
        replace(
            pat, caller=CallerKind.ASSISTANT, actor_kind="assistant", auth_time=datetime.now(UTC)
        ),
    ):
        for name, args in WEB_TOOLS:
            d = reg.REGISTRY.tools[name]
            with pytest.raises(ToolError) as e:
                await reg.invoke(d, ctx, reg.validate_input(d, args))
            assert (e.value.status, e.value.code) == (403, "web_only")
    names = {n for n, _ in WEB_TOOLS}
    assert not names & {t["function"]["name"] for t in reg.openai_tools(scopes=pat.scopes)}
    async with mcp_client(SNAP, factory, tok) as c:
        assert not names & {t.name for t in (await c.list_tools()).tools}
        with pytest.raises(MCPError, match="No tool named 'create_personal_token'"):
            await c.call_tool("create_personal_token", WEB_TOOLS[0][1])
    bare = TestClient(client.app, base_url=SITE)  # REST with a bearer, no session cookie
    r = bare.post(
        "/api/v1/create_personal_token",
        json=WEB_TOOLS[0][1],
        headers={**SAME, "Authorization": f"Bearer {tok}"},
    )
    assert r.status_code == 401
    with factory() as s:
        assert len(s.scalars(select(m.PersonalToken)).all()) == 1  # only make_user's


def test_account_writes_need_a_same_origin_request(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    for headers in ({}, {"Sec-Fetch-Site": "cross-site"}, {"Origin": "https://evil.example"}):
        for name, args in WEB_TOOLS:
            r = client.post(f"/api/v1/{name}", json=args, headers=headers)
            assert (r.status_code, r.json()["code"]) == (403, "cross_site_request"), name
    with factory() as s:
        assert s.scalars(select(m.PersonalToken)).all() == []


def test_display_name_is_changed_in_the_web_app_and_kept_on_sign_in(
    client: TestClient, issuer: MockIssuer
) -> None:
    r = rest(client, "update_display_name", display_name="  Ada L.  ")
    assert r.status_code == 200 and r.json()["display_name_untrusted"] == "Ada L."
    assert sign_in(client, issuer).status_code == 303  # the council's name does not overwrite it
    assert me(client)["display_name"] == "Ada L."
    r = rest(client, "update_display_name", display_name=" ")
    assert r.json()["display_name_untrusted"] == "anonymous"
    assert rest(client, "update_display_name", display_name="x" * 81).status_code == 422


@pytest.mark.parametrize("kind", ["pat", "oauth"])
async def test_an_agent_sets_the_display_name_and_exports_the_data(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer, kind: str
) -> None:
    with factory.begin() as s:
        uid = s.scalar(select(m.AppUser.id).where(m.AppUser.idp_subject == SUB))
        _, pat = auth.create_token(s, uid, "agent", ["plans:read", "plans:write"])  # type: ignore[arg-type]
    tok = pat if kind == "pat" else issuer.token(aud=f"{SITE}/mcp")
    async with mcp_client(SNAP, factory, tok) as c:
        listed = {t.name for t in (await c.list_tools()).tools}
        assert {"update_display_name", "export_my_data"} <= listed
        r = await c.call_tool("update_display_name", {"display_name": "Ada via agent"})
        assert (r.structured_content or {})["display_name_untrusted"] == "Ada via agent"
        made = await c.call_tool("create_plan", {"title": "Agent's"})
        pid = (made.structured_content or {})["plan_id"]
        ops = [{"type": "add", "code": "01001", "start_term": "2027-autumn"}]
        await c.call_tool("edit_plan", {"plan_id": pid, "ops": ops})
        data = (await c.call_tool("export_my_data", {})).structured_content or {}
    export = data["data_untrusted"]
    assert export["profile"]["display_name"] == "Ada via agent"
    assert [p["id"] for p in export["plans"]] == [pid]
    assert [i["course_code"] for i in export["plan_items"]] == ["01001"]
    # credentials stay web-only (ADR-013); no per-version snapshots, so the size stays bounded
    assert "personal_tokens" not in export and "web_sessions" not in export
    assert [v["version"] for v in export["plan_versions"]] == [1, 2]
    assert not {"items_json", "meta_json"} & {k for v in export["plan_versions"] for k in v}
    text = str(export)
    for secret in ("'hash'", "token_hash", "refresh_token_enc", pat, auth.hash_token(pat)):
        assert secret not in text
    # the web download still has all of it
    full = client.get("/api/account/export", headers={"Sec-Fetch-Site": "same-origin"}).json()
    assert [t["name"] for t in full["personal_tokens"]] == ["agent"]
    assert "items_json" in full["plan_versions"][-1] and full["web_sessions"]
    assert me(client)["display_name"] == "Ada via agent"  # the web shows the agent's change


async def test_display_name_and_export_need_their_scopes(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    _, reader = make_user(factory, scopes=("plans:read",))
    _, writer = make_user(factory, scopes=("plans:write",))
    for token, name, args in (
        (reader, "update_display_name", {"display_name": "x"}),
        (writer, "export_my_data", {}),
    ):
        d = reg.REGISTRY.tools[name]
        with pytest.raises(ToolError) as e:
            await reg.invoke(d, ctx_for(SNAP, factory, token), reg.validate_input(d, args))
        assert (e.value.status, e.value.code) == (403, "insufficient_scope")
    oauth_reader = issuer.token(aud=f"{SITE}/mcp", scope="openid compass.plans.read")
    async with mcp_client(SNAP, factory, oauth_reader) as c:
        listed = {t.name for t in (await c.list_tools()).tools}
        assert "export_my_data" in listed and "update_display_name" not in listed
        r: Any = await c.call_tool("update_display_name", {"display_name": "x"})
        assert r.is_error and "compass.plans.write" in r.content[0].text


def test_two_creates_at_once_cannot_pass_the_cap(
    factory: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    real = auth.create_token

    def slow(*args: Any) -> Any:  # widens the gap between the count and the insert
        time.sleep(0.2)
        return real(*args)

    uid, _ = make_user(factory)  # one live token; fill up to one below the cap
    with factory.begin() as s:
        for n in range(account.MAX_TOKENS - 2):
            auth.create_token(s, uid, f"t{n}", ["plans:read"])
    monkeypatch.setattr(auth, "create_token", slow)
    ctx = web_auth.with_web_user(
        reg.ToolCtx(CallerKind.ANONYMOUS, frozenset(), SNAP, sessions=factory),
        uid,
        datetime.now(UTC),
    )
    inp = CreatePersonalTokenIn(name="race", scopes=["plans:read"])
    start = threading.Barrier(8)

    def create_one(_: int) -> str:
        start.wait()
        try:
            create_personal_token(ctx, inp)
        except ToolError as e:
            return e.code
        return "created"

    with ThreadPoolExecutor(8) as pool:
        results = sorted(pool.map(create_one, range(8)))
    assert results == ["created"] + ["too_many_tokens"] * 7
    with factory() as s:
        assert len(s.scalars(select(m.PersonalToken)).all()) == account.MAX_TOKENS


def test_creations_per_day_are_capped_even_when_revoked(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    for n in range(account.MAX_CREATED_PER_DAY):
        tid = create(client, f"t{n}").json()["token_id"]
        assert rest(client, "revoke_personal_token", token_id=tid).status_code == 200
    r = create(client)
    assert (r.status_code, r.json()["code"]) == (429, "token_rate_limited")
    with factory.begin() as s:  # a day later they no longer count
        s.execute(
            update(m.PersonalToken).values(created_at=datetime.now(UTC) - timedelta(hours=25))
        )
    assert create(client).status_code == 200


@pytest.mark.parametrize(
    "bad",
    ["two\nlines", "tab\there", "\u202eevil", "\u2066iso\u2069", "zero\u200bwidth", "a\u2028b"],
)
def test_names_refuse_control_and_format_characters(client: TestClient, bad: str) -> None:
    for r in (
        create(client, bad),
        rest(client, "update_display_name", display_name=bad),
    ):
        assert (r.status_code, r.json()["code"]) == (422, "invalid_input"), bad
    assert rest(client, "list_personal_tokens").json()["tokens"] == []
    assert create(client, "Zoë's laptop, Ærø").status_code == 200  # letters are fine
