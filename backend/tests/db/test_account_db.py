"""Export my data and delete my account (ACC-04, PRIV-02, SEC-05; ``dtuca.api.account``): what the
export holds and leaves out, each plan choice on deletion, what cascades and what stays without a
person, old tokens and sessions after it, a fresh account on the next web sign-in, the recent
sign-in rule, CSRF, and a token call or a second deletion racing the first."""

import asyncio
import threading
import time
from collections.abc import Iterator
from datetime import date
from typing import Any
from uuid import UUID

import pytest
from catalogue.course_fixtures import FixedSnapshot
from fastapi.testclient import TestClient
from oidc_mock import ISSUER, SUB, MockIssuer
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session, sessionmaker

from db.signin import add_plan, call, make_snapshot
from db.test_web_signin_db import (  # noqa: F401  (the autouse fixtures: env, caches)
    COOKIE,
    SAME,
    SITE,
    _env,
    _fresh_caches,
    me,
    query,
    sign_in,
    start,
)
from dtuca import auth
from dtuca.api.app import create_app
from dtuca.db import models as m
from dtuca.tools.registry import ToolError

pytestmark = pytest.mark.db


@pytest.fixture
def client(factory: sessionmaker[Session], issuer: MockIssuer) -> Iterator[TestClient]:
    app = create_app(FixedSnapshot(make_snapshot()), sessions=factory)
    with TestClient(app, base_url=SITE, follow_redirects=False) as c:
        yield c


def user_id(f: sessionmaker[Session], sub: str = SUB) -> UUID | None:
    with f() as s:
        return s.scalar(select(m.AppUser.id).where(m.AppUser.idp_subject == sub))


def new_plan(c: TestClient, title: str, grade: int | None = None) -> str:
    pid = str(c.post("/api/v1/create_plan", json={"title": title}, headers=SAME).json()["plan_id"])
    op = {"type": "add", "code": "01001", "start_term": "2027-autumn", "status": "passed"}
    r = c.post(
        "/api/v1/edit_plan",
        json={"plan_id": pid, "ops": [op | {"grade": grade}], "expect_version": 1},
        headers=SAME,
    )
    assert r.status_code == 200, r.text
    return pid


def share(f: sessionmaker[Session], pid: str, visibility: str) -> None:
    with f.begin() as s:
        plan = s.get_one(m.Plan, UUID(pid))
        plan.visibility, plan.share_grades = visibility, True
        s.add(
            m.PendingApproval(
                plan_id=plan.id,
                action="delete",
                requested_by_kind="mcp",
                expires_at=plan.created_at.replace(year=2100),
            )
        )


def delete_account(c: TestClient, anonymise: list[str] | None = None, **headers: str) -> Any:
    return c.post(
        "/api/account/delete",
        json={"anonymise_plan_ids": anonymise or []},
        headers=headers or SAME,
    )


# --- export -----------------------------------------------------------------------------------


def test_export_has_all_my_data_and_no_secrets_or_other_users(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    assert client.get("/api/account/export").status_code == 401
    assert sign_in(client, issuer).status_code == 303
    assert client.get("/api/auth/me").json()["account_url"] == f"{ISSUER}/account/"
    uid = user_id(factory)
    pid = new_plan(client, "Mine", grade=7)
    with factory.begin() as s:
        _, pat = auth.create_token(s, uid, "laptop", ["plans:read"])  # type: ignore[arg-type]
        s.add(m.LlmUsageDaily(user_id=uid, day=date(2026, 12, 1), tokens_in=5, tokens_out=6))
    with factory.begin() as s:
        stranger = auth.create_user(s, "Stranger")
        _, foreign_pat = auth.create_token(s, stranger.id, "theirs", ["plans:read"])
    add_plan(factory, stranger.id, [("01002", "2028-spring")], title="Not yours", grades=True)

    r = client.get("/api/account/export")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.headers["content-disposition"].startswith("attachment;")
    data = r.json()
    assert data["profile"]["idp_subject"] == SUB and data["profile"]["display_name"] == "Ada"
    assert [p["id"] for p in data["plans"]] == [pid]
    assert [i["grade"] for i in data["plan_items"]] == [7]
    assert [v["version"] for v in data["plan_versions"]] == [1, 2]
    assert data["plan_versions"][1]["items_json"][0]["grade"] == 7  # history is the owner's
    assert [t["name"] for t in data["personal_tokens"]] == ["laptop"]
    assert len(data["web_sessions"]) == 1 and data["assistant_usage"][0]["tokens_out"] == 6
    for secret in ("hash", "token_hash", "refresh_token_enc"):
        assert f'"{secret}"' not in r.text
    for leaked in (pat, auth.hash_token(pat), client.cookies[COOKIE], "opaque-refresh"):
        assert leaked not in r.text
    for theirs in ("Stranger", "Not yours", "theirs", foreign_pat, str(stranger.id)):
        assert theirs not in r.text


# --- delete -----------------------------------------------------------------------------------


def test_delete_anonymises_the_chosen_shared_plans_and_deletes_everything_else(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    assert sign_in(client, issuer).status_code == 303
    uid = user_id(factory)
    private = new_plan(client, "Private", grade=10)
    kept = new_plan(client, "Kept public", grade=12)
    dropped = new_plan(client, "Dropped unlisted", grade=4)
    share(factory, kept, "public")
    share(factory, dropped, "unlisted")
    with factory.begin() as s:
        _, pat = auth.create_token(s, uid, "agent", ["plans:read"])  # type: ignore[arg-type]
        s.add(m.LlmUsageDaily(user_id=uid, day=date(2026, 12, 1), tokens_in=1, cost_eur=1))
        stranger = auth.create_user(s, "Stranger")
    theirs = add_plan(factory, stranger.id, title="Theirs", visibility="public", grades=True)

    # a private plan or somebody else's in the list is not anonymised
    r = delete_account(client, [kept, private, theirs])
    assert r.status_code == 200, r.text
    assert r.json() == {"deleted_plans": 2, "anonymised_plans": 1, "redirect_to": f"{SITE}/"}
    assert r.headers["cache-control"] == "no-store"
    assert any(h.startswith(f"{COOKIE}=") for h in r.headers.get_list("set-cookie"))

    with factory() as s:
        assert s.get(m.AppUser, uid) is None
        assert s.get(m.Plan, UUID(private)) is None and s.get(m.Plan, UUID(dropped)) is None
        plan = s.get_one(m.Plan, UUID(kept))
        assert (plan.owner_id, plan.visibility, plan.share_grades) == (None, "public", False)
        assert plan.template_kind is None
        items = s.scalars(select(m.PlanItem).where(m.PlanItem.plan_id == plan.id)).all()
        assert [(i.course_code, i.grade) for i in items] == [("01001", None)]
        versions = s.scalars(select(m.PlanVersion).where(m.PlanVersion.plan_id == plan.id)).all()
        assert [(v.version, v.actor_user_id, v.actor_kind) for v in versions] == [
            (1, None, "web"),
            (2, None, "web"),
        ]  # the audit trail, without the person
        assert versions[1].items_json[0] | {"grade": None} == versions[1].items_json[0]
        assert versions[1].items_json[0]["code"] == "01001"
        assert not s.scalars(select(m.PendingApproval)).all()
        assert not s.scalars(select(m.WebSession)).all()
        assert not s.scalars(select(m.PersonalToken).where(m.PersonalToken.name == "agent")).all()
        [usage] = s.scalars(select(m.LlmUsageDaily)).all()
        assert usage.user_id is None and usage.cost_eur == 1  # the month's spend stays counted
        other = s.get_one(m.Plan, UUID(theirs))
        assert other.owner_id == stranger.id
        assert s.scalar(select(m.PlanItem.grade).where(m.PlanItem.plan_id == other.id)) is None
    assert me(client) is None
    with pytest.raises(auth.AuthError) as e:
        auth.authenticate(factory, f"Bearer {pat}", SITE)
    assert e.value.status == 401


def test_after_deletion_old_tokens_are_401_at_mcp_and_a_web_sign_in_starts_afresh(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    assert sign_in(client, issuer).status_code == 303
    old = user_id(factory)
    new_plan(client, "Mine")
    with factory.begin() as s:
        _, pat = auth.create_token(s, old, "agent", ["plans:read"])  # type: ignore[arg-type]
    oauth = issuer.token(aud=f"{SITE}/mcp")
    assert auth.authenticate(factory, f"Bearer {oauth}", SITE).user_id == old
    stale_cookie = client.cookies[COOKIE]

    assert delete_account(client).status_code == 200
    for bearer, code in ((pat, "invalid_token"), (oauth, "account_not_found")):
        r = client.post("/mcp", headers={"Authorization": f"Bearer {bearer}"}, json={})
        assert r.status_code == 401 and r.json()["code"] == code
    assert user_id(factory) is None  # /mcp created nothing
    client.cookies.set(COOKIE, stale_cookie)
    assert me(client) is None
    assert client.get("/api/account/export").status_code == 401

    assert sign_in(client, issuer).status_code == 303  # a deliberate web sign-in
    fresh = user_id(factory)
    assert fresh is not None and fresh != old
    assert client.post("/api/v1/get_me", json={}, headers=SAME).json()["plans"] == []
    assert auth.authenticate(factory, f"Bearer {oauth}", SITE).user_id == fresh


@pytest.mark.parametrize("auth_time", [None, -11 * 60])
def test_deletion_needs_a_recent_sign_in(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer, auth_time: int | None
) -> None:
    at = None if auth_time is None else int(time.time()) + auth_time
    assert sign_in(client, issuer, id_claims={"auth_time": at}).status_code == 303
    r = delete_account(client)
    assert r.status_code == 403 and r.json()["code"] == "reauth_required"
    assert "/api/auth/login?reauth=1" in r.json()["fix"]
    assert user_id(factory) is not None and me(client) is not None

    url, q = start(client)
    assert "prompt" not in q and "max_age" not in q
    r = client.get("/api/auth/login", params={"return_to": "/privacy", "reauth": "1"})
    url, q = r.headers["location"], query(r.headers["location"])
    assert (q["prompt"], q["max_age"]) == ("login", "0")
    code = issuer.authorize(url)  # the mock's ID token says it authenticated just now
    params = {"code": code, "state": q["state"], "iss": ISSUER}
    r = client.get("/api/auth/callback", params=params)
    assert r.status_code == 303 and r.headers["location"] == "/privacy"
    assert delete_account(client).status_code == 200


@pytest.mark.parametrize(
    "headers", [{}, {"Origin": "https://study.turingcouncil.com"}, {"Sec-Fetch-Site": "same-site"}]
)
def test_delete_is_csrf_checked(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer, headers: dict[str, str]
) -> None:
    assert delete_account(client).status_code == 401  # not signed in
    assert sign_in(client, issuer).status_code == 303
    r = client.post("/api/account/delete", json={"anonymise_plan_ids": []}, headers=headers)
    assert r.status_code == 403 and r.json()["code"] == "cross_site_request"
    assert user_id(factory) is not None


# --- races ------------------------------------------------------------------------------------


def _in_thread(fn: Any) -> tuple[threading.Thread, list[Any]]:
    """Runs ``fn`` in a thread; the list gets its result or exception."""
    out: list[Any] = []

    def run() -> None:
        try:
            out.append(fn())
        except Exception as e:  # the test reads it
            out.append(e)

    t = threading.Thread(target=run)
    t.start()
    return t, out


def test_a_token_call_and_a_second_deletion_racing_a_deletion(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    assert sign_in(client, issuer).status_code == 303
    uid = user_id(factory)
    with factory.begin() as s:
        _, pat = auth.create_token(s, uid, "agent", ["plans:read", "plans:write"])  # type: ignore[arg-type]
    snap = make_snapshot()

    with factory() as first, first.begin():  # a deletion in flight: the user row is locked and gone
        first.execute(text("SELECT id FROM app_user FOR UPDATE"))
        first.execute(delete(m.AppUser))
        create, made = _in_thread(
            lambda: asyncio.run(call(snap, factory, pat, "create_plan", title="x"))
        )
        second, answer = _in_thread(lambda: delete_account(client))
        time.sleep(0.5)
        assert create.is_alive() and second.is_alive()  # both wait for the first one
    create.join(10)
    second.join(10)
    [err] = made
    assert isinstance(err, ToolError) and err.status == 401  # not a 500 from the foreign key
    [r] = answer
    assert r.status_code == 200 and r.json()["deleted_plans"] == 0  # idempotent
    with factory() as s:
        assert not s.scalars(select(m.Plan)).all() and not s.scalars(select(m.WriteRate)).all()
