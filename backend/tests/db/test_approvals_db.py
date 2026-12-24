"""Owner approvals (AGT-08, ADR-013; ``dtuca.tools.approvals``): the owner, or an agent acting for
them, approves or rejects a request exactly once, within the expiry; from a browser (the web app
or its assistant) only after a recent sign-in; every decision audited with its caller."""

from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from catalogue.course_fixtures import FixedSnapshot
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from oidc_mock import ISSUER, SUB, WEB_SECRET, MockIssuer
from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from db.signin import BOTH, call, ctx_for, make_snapshot, mcp_client
from dtuca import auth
from dtuca.api import web_auth
from dtuca.api.app import create_app
from dtuca.db import models as m
from dtuca.tools import ratelimit
from dtuca.tools import registry as reg
from dtuca.tools.approvals import DecideApprovalIn, decide_approval
from dtuca.tools.registry import CallerKind, ToolError

pytestmark = pytest.mark.db

SITE = "https://compass.example"
SAME = {"Sec-Fetch-Site": "same-origin"}
SNAP = make_snapshot()


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(reg, "WRITES_PER_SECOND", 10_000)
    monkeypatch.setenv("AUTH_ENABLED", "true")
    monkeypatch.setenv("SITE_URL", SITE)
    monkeypatch.setenv("PUBLIC_API_URL", SITE)
    monkeypatch.setenv("OIDC_WEB_CLIENT_SECRET", WEB_SECRET)
    monkeypatch.setenv("SESSION_ENCRYPTION_KEY", Fernet.generate_key().decode())
    web_auth._discovered.clear()
    ratelimit.reset()
    yield
    web_auth._discovered.clear()


@pytest.fixture
def client(factory: sessionmaker[Session], issuer: MockIssuer) -> Iterator[TestClient]:
    app = create_app(FixedSnapshot(SNAP), sessions=factory)
    with TestClient(app, base_url=SITE, follow_redirects=False) as c:
        yield c


def sign_in(c: TestClient, issuer: MockIssuer, reauth: bool = False, **id_claims: Any) -> None:
    r = c.get(
        "/api/auth/login", params={"return_to": "/approvals", **({"reauth": "1"} if reauth else {})}
    )
    url = r.headers["location"]
    state = dict(p.split("=", 1) for p in url.split("?", 1)[1].split("&"))["state"]
    code = issuer.authorize(url, id_claims=id_claims)
    r = c.get("/api/auth/callback", params={"code": code, "state": state, "iss": ISSUER})
    assert r.status_code == 303, r.text


def owner_token(f: sessionmaker[Session]) -> str:
    """A personal token of the signed-in user (SUB): the agent acting for them."""
    with f.begin() as s:
        uid = s.scalar(select(m.AppUser.id).where(m.AppUser.idp_subject == SUB))
        assert uid is not None
        return auth.create_token(s, uid, "agent", list(BOTH))[1]


def rest(c: TestClient, name: str, **body: Any) -> Any:
    return c.post(f"/api/v1/{name}", json=body, headers=SAME)


def setup(c: TestClient, issuer: MockIssuer, f: sessionmaker[Session]) -> tuple[str, str]:
    """Signed in, one private plan, and the agent's token: (plan id, token)."""
    sign_in(c, issuer)
    plan = rest(c, "create_plan", title="Mine").json()
    return plan["plan_id"], owner_token(f)


async def assistant_edit(f: sessionmaker[Session], token: str, plan_id: str, title: str) -> Any:
    """The built-in assistant's set_meta on a shared plan: filed as an ``edit`` request."""
    ctx = replace(ctx_for(SNAP, f, token), caller=CallerKind.ASSISTANT, actor_kind="assistant")
    d = reg.REGISTRY.tools["edit_plan"]
    with f() as s:
        version = s.get(m.Plan, UUID(plan_id)).version  # type: ignore[union-attr]
    ops = [{"type": "set_meta", "title": title}]
    inp = reg.validate_input(d, {"plan_id": plan_id, "ops": ops, "expect_version": version})
    return await reg.invoke(d, ctx, inp)


def approval(f: sessionmaker[Session], aid: str) -> m.PendingApproval:
    with f() as s:
        row = s.get(m.PendingApproval, UUID(aid))
        assert row is not None
        return row


def versions(f: sessionmaker[Session], plan_id: str) -> list[m.PlanVersion]:
    with f() as s:
        q = select(m.PlanVersion).where(m.PlanVersion.plan_id == UUID(plan_id))
        return list(s.scalars(q.order_by(m.PlanVersion.version)))


def opened(f: sessionmaker[Session], pid: str) -> None:
    """The plan as it was opened before ADR-017 (no tool can open one any more)."""
    with f.begin() as s:
        plan = s.get_one(m.Plan, UUID(pid))
        plan.visibility, plan.slug = "unlisted", "oldlink"


def filed(f: sessionmaker[Session], pid: str, action: str, change: dict[str, Any]) -> str:
    """A request row as it was stored; its approval id."""
    with f.begin() as s:
        row = m.PendingApproval(
            plan_id=UUID(pid),
            action=action,
            change_json=change,
            requested_by_kind="assistant",
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
        s.add(row)
        s.flush()
        return str(row.id)


@pytest.mark.parametrize(
    ("action", "change"),
    [
        ("publish", {"visibility": "public", "share_grades": True}),
        ("unlist", {"visibility": "unlisted"}),
        ("share_grades", {"share_grades": True}),
        ("publish", {"visibility": "everyone"}),
    ],
)
async def test_an_old_request_to_share_cannot_be_approved_only_rejected(
    client: TestClient,
    factory: sessionmaker[Session],
    issuer: MockIssuer,
    action: str,
    change: dict[str, Any],
) -> None:
    """Filed before the deploy that made the link the only way to share (ADR-017)."""
    pid, tok = setup(client, issuer, factory)
    aid = filed(factory, pid, action, change)
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert (r.status_code, r.json()["code"]) == (409, "shared_by_link_only")
    assert "make_plan_link" in r.json()["fix"]
    with pytest.raises(ToolError) as e:
        await call(SNAP, factory, tok, "decide_approval", approval_id=aid, decision="approve")
    assert e.value.code == "shared_by_link_only"
    with factory() as s:
        plan = s.get_one(m.Plan, UUID(pid))
        assert (plan.visibility, plan.share_grades, plan.slug) == ("private", False, None)
    assert len(versions(factory, pid)) == 1
    [listed] = rest(client, "list_approvals").json()["approvals"]  # still open, to be rejected
    assert (listed["approval_id"], listed["action"]) == (aid, action)
    r = rest(client, "decide_approval", approval_id=aid, decision="reject").json()
    assert (r["status"], r["plan_version"]) == ("rejected", 1)
    assert approval(factory, aid).decision == "rejected"
    assert rest(client, "list_approvals").json()["approvals"] == []


async def test_approving_a_delete_deletes_the_plan(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is not None  # the agent's call alone deleted nothing
    r = rest(client, "decide_approval", approval_id=aid, decision="approve").json()
    assert (r["status"], r["plan_version"]) == ("deleted", None)
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is None
        assert s.get(m.PendingApproval, UUID(aid)) is None  # cascaded with the plan


async def test_approving_an_assistant_edit_applies_its_ops(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    opened(factory, pid)
    out = await assistant_edit(factory, tok, pid, "<b>Injected</b>")
    assert out["status"] == "pending_approval"
    aid = out["approve_url"].rsplit("/", 1)[1]
    [listed] = rest(client, "list_approvals").json()["approvals"]
    assert (listed["action"], listed["requested_by"]) == ("edit", "assistant")
    assert listed["requested_untrusted"] == ["set_meta title=<b>Injected</b>"]
    assert listed["client_id_untrusted"].startswith("pat:") and listed["approval_id"] == aid
    assert listed["plan_title_untrusted"] == "Mine"
    r = rest(client, "decide_approval", approval_id=aid, decision="approve").json()
    assert (r["status"], r["plan_version"]) == ("applied", 2)
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)).title == "<b>Injected</b>"  # type: ignore[union-attr]
    last = versions(factory, pid)[-1]
    assert (last.actor_kind, last.message) == ("web", f"approved {aid}: edit")
    row = approval(factory, aid)
    assert row.decision == "approved" and row.decided_at is not None
    assert rest(client, "list_approvals").json()["approvals"] == []
    # once: a second click is refused and changes nothing
    again = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert (again.status_code, again.json()["code"]) == (409, "approval_closed")
    assert len(versions(factory, pid)) == 2


async def test_an_edit_the_plan_moved_past_is_stale_and_changes_nothing(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    opened(factory, pid)
    aid = (await assistant_edit(factory, tok, pid, "Agent's"))["approve_url"].rsplit("/", 1)[1]
    ops = [{"type": "set_meta", "title": "Owner's"}]
    assert rest(client, "edit_plan", plan_id=pid, ops=ops, expect_version=1).status_code == 200
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert r.status_code == 200 and r.json()["status"] == "stale"
    assert "version 2, not 1" in r.json()["message"]
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)).title == "Owner's"  # type: ignore[union-attr]
    assert len(versions(factory, pid)) == 2
    assert approval(factory, aid).decision == "stale"
    assert rest(client, "list_approvals").json()["approvals"] == []


async def test_rejecting_applies_nothing_and_needs_no_fresh_sign_in(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    with factory.begin() as s:  # signed in long ago
        s.execute(update(m.WebSession).values(auth_time=datetime.now(UTC) - timedelta(hours=2)))
    r = rest(client, "decide_approval", approval_id=aid, decision="reject").json()
    assert (r["status"], r["plan_version"]) == ("rejected", 1)
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is not None
    assert approval(factory, aid).decision == "rejected"
    again = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert again.status_code == 403  # an old sign-in: refused before looking at the request


async def test_approving_needs_a_recent_sign_in_and_reauth_asks_keycloak_again(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    with factory() as s:  # the ID token's auth_time is on the session
        at = s.scalars(select(m.WebSession.auth_time)).one()
        assert at and abs((datetime.now(UTC) - at).total_seconds()) < 60
    old = datetime.now(UTC) - timedelta(minutes=11)
    with factory.begin() as s:
        s.execute(update(m.WebSession).values(auth_time=old))
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert (r.status_code, r.json()["code"]) == (403, "recent_sign_in_required")
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is not None
    # a sign-in "in the future" (clock skew beyond the token leeway) is not trusted as recent
    with factory.begin() as s:
        s.execute(update(m.WebSession).values(auth_time=datetime.now(UTC) + timedelta(minutes=2)))
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert r.json()["code"] == "recent_sign_in_required"
    with factory.begin() as s:  # within the leeway it is
        s.execute(update(m.WebSession).values(auth_time=datetime.now(UTC) + timedelta(seconds=30)))
    pid2 = rest(client, "create_plan", title="Other").json()["plan_id"]
    aid2 = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid2))["approval_id"]
    r = rest(client, "decide_approval", approval_id=aid2, decision="approve")
    assert r.json()["status"] == "deleted"
    # an ID token without auth_time is never recent
    sign_in(client, issuer, auth_time=None)
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert r.json()["code"] == "recent_sign_in_required"

    login = client.get("/api/auth/login", params={"return_to": "/approvals", "reauth": "1"})
    assert "prompt=login" in login.headers["location"] and "max_age=0" in login.headers["location"]
    assert "prompt=" not in client.get("/api/auth/login").headers["location"]
    sign_in(client, issuer, reauth=True)
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert r.json()["status"] == "deleted"


async def test_expired_requests_cannot_be_approved_and_are_not_listed(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    with factory.begin() as s:
        s.execute(update(m.PendingApproval).values(expires_at=datetime.now(UTC)))
    assert rest(client, "list_approvals").json()["approvals"] == []
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert (r.status_code, r.json()["code"]) == (410, "approval_expired")
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is not None


async def test_only_the_owner_sees_or_decides_a_request(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    with factory.begin() as s:
        other = auth.create_user(s, "Other").id
    ctx = web_auth.with_web_user(
        reg.ToolCtx(CallerKind.ANONYMOUS, frozenset(), SNAP, sessions=factory),
        other,
        datetime.now(UTC),
    )
    for name, args in (
        ("decide_approval", {"approval_id": aid, "decision": "approve"}),
        ("decide_approval", {"approval_id": "not-a-uuid", "decision": "approve"}),
    ):
        d = reg.REGISTRY.tools[name]
        with pytest.raises(ToolError) as e:
            await reg.invoke(d, ctx, reg.validate_input(d, args))
        assert (e.value.status, e.value.code) == (404, "approval_not_found")
    d = reg.REGISTRY.tools["list_approvals"]
    assert (await reg.invoke(d, ctx, reg.validate_input(d, {})))["approvals"] == []
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is not None


@pytest.mark.parametrize("kind", ["pat", "oauth"])
async def test_an_agent_lists_and_approves_its_own_request_audited_as_itself(
    client: TestClient,
    factory: sessionmaker[Session],
    issuer: MockIssuer,
    caplog: pytest.LogCaptureFixture,
    kind: str,
) -> None:
    pid, pat = setup(client, issuer, factory)
    tok = pat if kind == "pat" else issuer.token(aud=f"{SITE}/mcp")
    caplog.set_level("INFO", logger="dtuca.tools.approvals")
    async with mcp_client(SNAP, factory, tok) as c:
        listed = {t.name for t in (await c.list_tools()).tools}
        assert {"list_approvals", "decide_approval"} <= listed
        req = await c.call_tool("delete_plan", {"plan_id": pid})
        req_out = req.structured_content or {}
        assert req_out["status"] == "pending_approval"
        assert "decide_approval" in " ".join(req_out["next_steps"])
        aid = req_out["approval_id"]
        found = (await c.call_tool("list_approvals", {})).structured_content or {}
        assert [a["approval_id"] for a in found["approvals"]] == [aid]
        args = {"approval_id": aid, "decision": "approve"}
        assert (await c.call_tool("decide_approval", args)).structured_content == {
            "status": "deleted", "approval_id": aid, "plan_id": pid,
            "plan_version": None,
        }  # fmt: skip
    who = (
        "oauth:claude-ai"
        if kind == "oauth"
        else f"pat:{auth.authenticate(factory, f'Bearer {pat}', SITE).token_id}"
    )
    assert f"approval {aid} (delete) approve by {who}" in caplog.text
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is None


async def test_an_agent_approval_is_the_applied_version_s_author(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    opened(factory, pid)
    aid = (await assistant_edit(factory, tok, pid, "New"))["approve_url"].rsplit("/", 1)[1]
    r = await call(SNAP, factory, tok, "decide_approval", approval_id=aid, decision="approve")
    assert r["status"] == "applied"
    last = versions(factory, pid)[-1]
    assert last.actor_kind == "mcp" and last.client_id == ctx_for(SNAP, factory, tok).client_id
    assert last.message == f"approved {aid}: edit"
    assert approval(factory, aid).client_id == last.client_id  # requested and approved by it


async def test_approval_tools_need_their_scopes(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    with factory.begin() as s:
        uid = s.scalar(select(m.AppUser.id).where(m.AppUser.idp_subject == SUB))
        _, reader = auth.create_token(s, uid, "reader", ["plans:read"])  # type: ignore[arg-type]
        _, writer = auth.create_token(s, uid, "writer", ["plans:write"])  # type: ignore[arg-type]
    assert len((await call(SNAP, factory, reader, "list_approvals"))["approvals"]) == 1
    for token, name, args in (
        (reader, "decide_approval", {"approval_id": aid, "decision": "approve"}),
        (writer, "list_approvals", {}),
    ):
        with pytest.raises(ToolError) as e:
            await call(SNAP, factory, token, name, **args)
        assert (e.value.status, e.value.code) == (403, "insufficient_scope")
    oauth_reader = issuer.token(aud=f"{SITE}/mcp", scope="openid compass.plans.read")
    async with mcp_client(SNAP, factory, oauth_reader) as c:
        listed = {t.name for t in (await c.list_tools()).tools}
        assert "list_approvals" in listed and "decide_approval" not in listed
        r: Any = await c.call_tool("decide_approval", {"approval_id": aid, "decision": "approve"})
        assert r.is_error and "compass.plans.write" in r.content[0].text
    assert approval(factory, aid).decided_at is None


async def test_the_assistant_approves_only_after_a_recent_sign_in(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    args = {"approval_id": aid, "decision": "approve"}
    d = reg.REGISTRY.tools["decide_approval"]
    assert "decide_approval" in {
        t["function"]["name"] for t in reg.openai_tools(scopes=frozenset(BOTH))
    }
    assistant = replace(ctx_for(SNAP, factory, tok), caller=CallerKind.ASSISTANT,
                        actor_kind="assistant", client_id=None)  # fmt: skip
    for stale in (None, datetime.now(UTC) - timedelta(minutes=11)):
        with pytest.raises(ToolError) as e:
            await reg.invoke(d, replace(assistant, auth_time=stale), reg.validate_input(d, args))
        assert e.value.code == "recent_sign_in_required"
    assert approval(factory, aid).decided_at is None
    # only token callers skip it: any other caller kind is held to the browser rule
    for kind in (CallerKind.ANONYMOUS, CallerKind.WEB_SESSION):
        with pytest.raises(ToolError) as e:
            await reg.invoke(d, replace(assistant, caller=kind), reg.validate_input(d, args))
        assert e.value.code == "recent_sign_in_required"
    fresh = replace(assistant, auth_time=datetime.now(UTC))
    assert (await reg.invoke(d, fresh, reg.validate_input(d, args)))["status"] == "deleted"


def test_the_api_logs_the_approval_audit_at_info() -> None:
    import logging

    for name in ("dtuca", "httpx"):  # a fresh process: no level set yet
        logging.getLogger(name).setLevel(logging.NOTSET)
    create_app()
    create_app()  # once per app, never a second handler
    root_level = logging.getLogger().level
    logging.getLogger().setLevel(logging.WARNING)  # as under uvicorn: root left at WARNING
    try:
        audit = logging.getLogger("dtuca.tools.approvals")
        assert audit.isEnabledFor(logging.INFO)
        assert len([h for h in logging.getLogger("dtuca").handlers if getattr(h, "dtuca", 0)]) == 1
        assert not logging.getLogger("httpx").isEnabledFor(logging.INFO)
    finally:
        logging.getLogger().setLevel(root_level)


async def test_deciding_needs_a_same_origin_request(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    aid = (await call(SNAP, factory, tok, "delete_plan", plan_id=pid))["approval_id"]
    for headers in ({}, {"Sec-Fetch-Site": "same-site"}, {"Origin": "https://evil.example"}):
        r = client.post("/api/v1/decide_approval", json={"approval_id": aid, "decision": "approve"},
                        headers=headers)  # fmt: skip
        assert (r.status_code, r.json()["code"]) == (403, "cross_site_request")
    assert approval(factory, aid).decided_at is None


async def test_two_approvals_at_once_apply_once(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    opened(factory, pid)
    aid = (await assistant_edit(factory, tok, pid, "New"))["approve_url"].rsplit("/", 1)[1]
    with factory() as s:
        uid = s.scalar(select(m.AppUser.id).where(m.AppUser.idp_subject == SUB))
    assert uid is not None
    ctx = web_auth.with_web_user(
        reg.ToolCtx(CallerKind.ANONYMOUS, frozenset(), SNAP, sessions=factory),
        uid,
        datetime.now(UTC),
    )

    def decide(_: int) -> str:
        try:
            out = decide_approval(ctx, DecideApprovalIn(approval_id=aid, decision="approve"))
            return str(out.model_dump()["status"])
        except ToolError as e:
            return e.code

    with ThreadPoolExecutor(4) as pool:
        results = sorted(pool.map(decide, range(4)))
    assert results == ["applied", "approval_closed", "approval_closed", "approval_closed"]
    assert len(versions(factory, pid)) == 2  # one edit, not four


async def test_get_plan_lists_a_pending_edit(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    pid, tok = setup(client, issuer, factory)
    opened(factory, pid)
    await assistant_edit(factory, tok, pid, "New")
    [pending] = rest(client, "get_plan", plan_id=pid).json()["pending_approvals"]
    assert (pending["action"], pending["requested"]) == ("edit", ["set_meta title=New"])


@pytest.mark.parametrize(
    ("action", "change"),
    [
        ("edit", {"ops": [{"type": "no_such_op"}], "expect_version": 1}),  # unreadable now
        ("edit", {"ops": [{"type": "set_meta", "title": "X"}]}),  # no expect_version: never skip it
        (
            "edit",
            {
                "ops": [{"type": "add", "code": "99999", "start_term": "2027-autumn"}],
                "expect_version": 1,
            },
        ),
    ],
)
async def test_a_request_that_no_longer_applies_is_stale_never_a_500_or_stuck(
    client: TestClient,
    factory: sessionmaker[Session],
    issuer: MockIssuer,
    action: str,
    change: dict[str, Any],
) -> None:
    pid, _ = setup(client, issuer, factory)
    aid = filed(factory, pid, action, change)
    assert len(rest(client, "list_approvals").json()["approvals"]) == 1  # listing never breaks
    r = rest(client, "decide_approval", approval_id=aid, decision="approve")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "stale" and r.json()["message"]
    assert approval(factory, aid).decision == "stale"
    assert rest(client, "list_approvals").json()["approvals"] == []
    assert len(versions(factory, pid)) == 1
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)).visibility == "private"  # type: ignore[union-attr]


def test_requested_lines_read_like_the_change() -> None:
    from dtuca.tools.my_plans import _requested

    items = [{"code": f"0{n:04d}", "start_term": "2027-autumn"} for n in range(12)]
    ops = [
        {"type": "replace_items", "items": items},
        {"type": "set_meta", "title": "T", "tags": ["a", "b"]},
        {"type": "remove", "item_id": "i3"},
    ]
    assert _requested({"ops": ops, "expect_version": 2}) == [
        "replace_items items=00000, 00001, 00002, 00003, 00004, 00005, 00006, 00007, 00008, "
        "00009 (+2 more)",
        "set_meta title=T tags=a, b",
        "remove item_id=i3",
    ]
    assert _requested({"visibility": "public", "reset_link": True}) == [
        "visibility=public",
        "reset_link=true",
    ]
    assert _requested({}) == ["delete the plan"]
