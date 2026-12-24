"""Web sign-in with server-side sessions (#87, ACC-02, SEC-05, SEC-07; ``dtuca.api.web_auth``)
against the mock council issuer: the code + PKCE flow, every refusal of the callback, users made
only here (once; signing in after a deletion: ``test_account_db``), the session cookie, CSRF,
sign-out, expiry, and that ``/mcp`` never takes the cookie."""

import time
from collections.abc import Iterator
from datetime import timedelta
from typing import Any
from urllib.parse import parse_qs, urlsplit
from uuid import UUID, uuid4

import httpx
import pytest
import respx
from catalogue.course_fixtures import FixedSnapshot
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from httpx2 import Response
from oidc_mock import ISSUER, SUB, WEB_CLIENT, WEB_SECRET, MockIssuer
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, sessionmaker

from db.signin import make_snapshot
from dtuca import auth
from dtuca.api import web_auth
from dtuca.api.app import create_app
from dtuca.db import models as m
from dtuca.tools import ratelimit
from dtuca.tools import registry as reg

pytestmark = pytest.mark.db

SITE = "https://compass.example"
COOKIE = "__Host-dtuca_session"
SAME = {"Origin": SITE}
KEY = Fernet.generate_key().decode()


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reg, "WRITES_PER_SECOND", 10_000)
    monkeypatch.setenv("AUTH_ENABLED", "true")
    monkeypatch.setenv("SITE_URL", SITE)
    monkeypatch.setenv("PUBLIC_API_URL", SITE)
    monkeypatch.setenv("OIDC_WEB_CLIENT_SECRET", WEB_SECRET)
    monkeypatch.setenv("SESSION_ENCRYPTION_KEY", KEY)
    monkeypatch.delenv("OIDC_WEB_CLIENT_ID", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)


@pytest.fixture(autouse=True)
def _fresh_caches() -> Iterator[None]:
    web_auth._discovered.clear()
    ratelimit.reset()
    yield
    web_auth._discovered.clear()
    ratelimit.reset()


@pytest.fixture
def client(factory: sessionmaker[Session], issuer: MockIssuer) -> Iterator[TestClient]:
    app = create_app(FixedSnapshot(make_snapshot()), sessions=factory)
    with TestClient(app, base_url=SITE, follow_redirects=False) as c:
        yield c


def query(url: str) -> dict[str, str]:
    return {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}


def start(c: TestClient, return_to: str = "/plan") -> tuple[str, dict[str, str]]:
    r = c.get("/api/auth/login", params={"return_to": return_to})
    assert r.status_code == 302, r.text
    return r.headers["location"], query(r.headers["location"])


def sign_in(c: TestClient, issuer: MockIssuer, **grant: Any) -> Response:
    url, q = start(c)
    code = issuer.authorize(url, **grant)
    return c.get("/api/auth/callback", params={"code": code, "state": q["state"], "iss": ISSUER})


def failed(r: Response) -> bool:
    """The browser got the readable error page: no JSON, no codes, a way to try again."""
    assert r.status_code == 400 and r.headers["content-type"].startswith("text/html")
    assert r.headers["cache-control"] == "no-store" and "location" not in r.headers
    assert 'href="/api/auth/login"' in r.text and "Prøv igen" in r.text
    return "sign_in_failed" not in r.text


RESTART = "/api/auth/login?return_to=%2F&retry=1"


def me(c: TestClient) -> Any:
    return c.get("/api/auth/me").json()["user"]


def users(f: sessionmaker[Session]) -> list[m.AppUser]:
    with f() as s:
        return list(s.scalars(select(m.AppUser)))


def sessions(f: sessionmaker[Session]) -> list[m.WebSession]:
    with f() as s:
        return list(s.scalars(select(m.WebSession)))


# --- the flow ----------------------------------------------------------------------------------


def test_sign_in_creates_the_user_and_a_session_and_rest_runs_as_them(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    url, q = start(client, "/plan?x=1")
    assert q["redirect_uri"] == f"{SITE}/api/auth/callback" and q["scope"] == "openid"
    assert q["code_challenge_method"] == "S256" and len(q["code_challenge"]) == 43
    assert "code_verifier" not in url and "__Host-dtuca_login" in client.cookies
    code = issuer.authorize(url)
    r = client.get("/api/auth/callback", params={"code": code, "state": q["state"], "iss": ISSUER})
    assert r.status_code == 303 and r.headers["location"] == "/plan?x=1"
    # the PKCE verifier went to the token endpoint (the mock checks it against the challenge)
    sent = query("?" + issuer.token_endpoint.calls.last.request.content.decode())
    assert sent["code_verifier"] and sent["code_verifier"] not in url

    cookies = r.headers.get_list("set-cookie")
    session = next(h for h in cookies if h.startswith(f"{COOKIE}="))
    flags = {p.strip().lower() for p in session.split(";")[1:]}
    assert {"httponly", "secure", "samesite=lax", "path=/"} <= flags
    assert not any(f.startswith("domain") for f in flags)
    assert any(h.startswith("__Host-dtuca_login=") and "max-age=0" in h.lower() for h in cookies)

    [user] = users(factory)
    assert (user.idp_subject, user.display_name) == (SUB, "Ada")
    [row] = sessions(factory)
    token = client.cookies[COOKIE]
    assert row.token_hash == auth.hash_token(token) and token not in row.token_hash
    assert row.refresh_token_enc and b"opaque-refresh" not in row.refresh_token_enc
    assert Fernet(KEY).decrypt(row.refresh_token_enc) == b"opaque-refresh"

    assert me(client) == {"display_name": "Ada"}
    made = client.post("/api/v1/create_plan", json={"title": "Mine"}, headers=SAME)
    assert made.status_code == 200, made.text
    got = client.post("/api/v1/get_me", json={}, headers={"Sec-Fetch-Site": "same-origin"})
    assert [p["plan_id"] for p in got.json()["plans"]] == [made.json()["plan_id"]]
    with factory() as s:
        v = s.scalars(select(m.PlanVersion)).one()
        assert (v.actor_user_id, v.actor_kind, v.client_id) == (user.id, "web", None)


def test_the_user_is_created_once_and_a_new_sign_in_rotates_the_session(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    assert sign_in(client, issuer).status_code == 303
    first = client.cookies[COOKIE]
    assert sign_in(client, issuer, id_claims={"given_name": "Changed"}).status_code == 303
    second = client.cookies[COOKIE]
    assert first != second
    [user] = users(factory)
    assert user.display_name == "Ada"  # set at creation only (ACC-03 edits it)
    assert [s.token_hash for s in sessions(factory)] == [auth.hash_token(second)]
    client.cookies.clear()
    client.cookies.set(COOKIE, first)
    assert me(client) is None


def test_return_to_stays_on_the_site(client: TestClient, issuer: MockIssuer) -> None:
    for bad in (
        "https://evil.example/",
        "//evil.example",
        "/\\evil.example",
        "evil",
        "/plan\r\nSet-Cookie: x=1",
        "/plan\tx",
        "/" + "a" * web_auth.MAX_RETURN_TO,
    ):
        url, q = start(client, bad)
        r = client.get(
            "/api/auth/callback",
            params={"code": issuer.authorize(url), "state": q["state"], "iss": ISSUER},
        )
        assert r.headers["location"] == "/", bad


def test_a_cancelled_sign_in_goes_back_signed_out(
    client: TestClient, factory: sessionmaker[Session]
) -> None:
    _, q = start(client)
    r = client.get(
        "/api/auth/callback", params={"error": "access_denied", "state": q["state"], "iss": ISSUER}
    )
    assert r.status_code == 303 and r.headers["location"] == "/plan"
    assert users(factory) == [] and sessions(factory) == []


# --- refusals of the callback --------------------------------------------------------------------


@pytest.mark.parametrize(
    ("change", "restarted"),
    [
        ({"state": "not-the-state"}, True),
        ({"state": "ståte-é"}, True),  # non-ASCII: no 500
        ({"state": None}, True),
        ({"state": "not-the-state.retry"}, False),  # a restart that failed again
        ({"iss": None}, False),
        ({"iss": "https://id.example/realms/other"}, False),
    ],
)
def test_state_and_iss_must_match(
    client: TestClient,
    factory: sessionmaker[Session],
    issuer: MockIssuer,
    change: dict[str, Any],
    restarted: bool,
) -> None:
    url, q = start(client)
    params = {"code": issuer.authorize(url), "state": q["state"], "iss": ISSUER} | change
    r = client.get("/api/auth/callback", params={k: v for k, v in params.items() if v})
    if restarted:  # once, back to where the sign-in started
        assert r.status_code == 303
        assert r.headers["location"] == "/api/auth/login?return_to=%2Fplan&retry=1"
    else:
        assert failed(r)
    assert any(  # the state is spent whatever went wrong
        h.startswith("__Host-dtuca_login=") and "max-age=0" in h.lower()
        for h in r.headers.get_list("set-cookie")
    )
    assert not issuer.token_endpoint.called  # refused before the code is redeemed
    assert users(factory) == [] and sessions(factory) == []


@pytest.mark.parametrize(
    "grant",
    [
        {"id_claims": {"nonce": "another-nonce"}},
        {"id_claims": {"aud": "some-other-client"}},
        {"id_claims": {"azp": "claude-ai"}},  # an ID token issued to another client
        {"id_claims": {"typ": "Bearer"}},  # an access token passed off as the ID token
        {"id_claims": {"iss": "https://id.example/realms/other"}},
        {"id_claims": {"exp": 1}},
        {"access_claims": {"aud": "http://localhost/mcp"}},  # not for the api
        # an MCP client's token that also lists the api: right aud, wrong client
        {"access_claims": {"azp": "claude-ai"}},
        {"access_claims": {"sub": "someone-else"}},
    ],
)
def test_tokens_that_fail_a_check_create_nothing(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer, grant: dict[str, Any]
) -> None:
    r = sign_in(client, issuer, **grant)
    assert failed(r)
    assert COOKIE not in client.cookies
    assert users(factory) == [] and sessions(factory) == []


def test_an_id_token_that_also_lists_the_api_still_signs_in(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    """Production 02/12/2026: Keycloak's audience mapper added dtu-compass-api to the ID token.
    (An access token listing it stays refused at /mcp: test_signin_oauth_db, test_oauth_tokens.)"""
    r = sign_in(client, issuer, id_claims={"aud": [WEB_CLIENT, auth.WEB_AUDIENCE]})
    assert r.status_code == 303 and r.headers["location"] == "/plan"
    assert me(client) == {"display_name": "Ada"} and len(sessions(factory)) == 1


def test_a_replayed_callback_is_refused(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    url, q = start(client)
    login_cookie = client.cookies["__Host-dtuca_login"]
    params = {"code": issuer.authorize(url), "state": q["state"], "iss": ISSUER}
    assert client.get("/api/auth/callback", params=params).status_code == 303
    again = client.get("/api/auth/callback", params=params)  # the state cookie is gone
    assert again.status_code == 303 and again.headers["location"] == RESTART  # not redeemed
    client.cookies.set("__Host-dtuca_login", login_cookie)  # even with it: the code was used
    assert client.get("/api/auth/callback", params=params).status_code == 400
    assert len(sessions(factory)) == 1


def test_a_lost_login_cookie_restarts_the_sign_in_once(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    """Production 02/12/2026: registered, verified the email (in another browser, or after the
    cookie expired) and came back without the login cookie. Keycloak's session is already there,
    so a fresh sign-in finishes at once."""
    url, q = start(client)
    code = issuer.authorize(url)
    client.cookies.clear()  # another browser, or the cookie expired
    r = client.get("/api/auth/callback", params={"code": code, "state": q["state"], "iss": ISSUER})
    assert r.status_code == 303 and r.headers["location"] == RESTART
    assert r.headers["cache-control"] == "no-store"
    assert not issuer.token_endpoint.called  # a code whose state was not checked is never used

    again = client.get(r.headers["location"])
    assert again.status_code == 302 and query(again.headers["location"])["state"].endswith(".retry")
    url, q = again.headers["location"], query(again.headers["location"])
    params = {"code": issuer.authorize(url), "state": q["state"], "iss": ISSUER}
    done = client.get("/api/auth/callback", params=params)
    assert done.status_code == 303 and done.headers["location"] == "/"
    assert me(client) == {"display_name": "Ada"} and len(sessions(factory)) == 1


def test_a_restarted_sign_in_that_fails_again_stops_at_the_error_page(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    """Cookies blocked: the restart loses its cookie too, and the second failure must not loop."""
    url = client.get(RESTART).headers["location"]
    client.cookies.clear()
    params = {"code": issuer.authorize(url), "state": query(url)["state"], "iss": ISSUER}
    assert failed(client.get("/api/auth/callback", params=params))
    assert not issuer.token_endpoint.called and sessions(factory) == []


@pytest.mark.parametrize(("age", "ok"), [(1790, True), (1810, False)])
def test_the_login_cookie_lasts_30_minutes(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer, age: int, ok: bool
) -> None:
    r = client.get("/api/auth/login", params={"return_to": "/plan"})
    # registering includes verifying the email, which easily takes more than 10 minutes
    assert any("max-age=1800" in h.lower() for h in r.headers.get_list("set-cookie"))
    url, q = r.headers["location"], query(r.headers["location"])
    # the jar keeps the cookie quoted (it has "="); cryptography >= 51 rejects the quotes
    pending = Fernet(KEY).decrypt(client.cookies["__Host-dtuca_login"].strip('"'))
    old = Fernet(KEY).encrypt_at_time(pending, int(time.time()) - age)
    client.cookies.clear()  # else the jar keeps the fresh one too
    client.cookies.set("__Host-dtuca_login", old.decode())
    params = {"code": issuer.authorize(url), "state": q["state"], "iss": ISSUER}
    r = client.get("/api/auth/callback", params=params)
    assert r.status_code == 303
    assert r.headers["location"] == ("/plan" if ok else RESTART)
    assert len(sessions(factory)) == int(ok) and issuer.token_endpoint.called == ok


# --- CSRF, sign-out, expiry ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("headers", "ok"),
    [
        ({"Sec-Fetch-Site": "same-origin"}, True),
        ({"Origin": SITE}, True),
        ({}, False),
        ({"Origin": "https://study.turingcouncil.com"}, False),
        ({"Sec-Fetch-Site": "same-site", "Origin": "https://study.example"}, False),
        ({"Sec-Fetch-Site": "cross-site", "Origin": SITE}, False),
    ],
)
def test_writes_with_the_cookie_need_a_same_origin_request(
    client: TestClient,
    factory: sessionmaker[Session],
    issuer: MockIssuer,
    headers: dict[str, str],
    ok: bool,
) -> None:
    sign_in(client, issuer)
    r = client.post("/api/v1/create_plan", json={"title": "x"}, headers=headers)
    assert r.status_code == (200 if ok else 403), r.text
    if not ok:
        assert r.json()["code"] == "cross_site_request"
        with factory() as s:
            assert s.scalar(select(func.count()).select_from(m.Plan)) == 0
    logout = client.post("/api/auth/logout", headers=headers)
    assert logout.status_code == (200 if ok else 403)


@pytest.mark.parametrize(
    ("headers", "ok"),
    [
        ({"Sec-Fetch-Site": "same-origin"}, True),
        ({"Origin": SITE}, True),
        ({}, False),
        ({"Sec-Fetch-Site": "same-site", "Origin": "https://study.example"}, False),
        ({"Sec-Fetch-Site": "cross-site", "Origin": SITE}, False),
    ],
)
def test_the_assistant_takes_the_cookie_only_from_a_same_origin_request(
    client: TestClient,
    issuer: MockIssuer,
    monkeypatch: pytest.MonkeyPatch,
    headers: dict[str, str],
    ok: bool,
) -> None:
    """A cross-site page must not spend the student's quota or write through their assistant."""
    for k, v in {
        "LLM_BASE_URL": "http://llm.test/v1",
        "LLM_MODEL": "m",
        "LLM_PRICE_INPUT_EUR_PER_MTOK": "1",
        "LLM_PRICE_OUTPUT_EUR_PER_MTOK": "1",
    }.items():
        monkeypatch.setenv(k, v)
    sign_in(client, issuer)
    answer = 'data: {"choices": [{"index": 0, "delta": {"content": "Hi"}}]}\n\ndata: [DONE]\n\n'
    with respx.mock as llm:
        route = llm.post("http://llm.test/v1/chat/completions").respond(text=answer)
        r = client.post(f"/api/assistant/{uuid4()}/messages", json={"content": "hi"},
                        headers=headers)  # fmt: skip
        assert route.called == ok
    if ok:
        assert r.status_code == 200 and "event: done" in r.text
    else:
        assert r.status_code == 403 and r.json()["code"] == "cross_site_request"


def test_sign_out_ends_both_sessions_server_side_and_no_token_reaches_the_browser(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    sign_in(client, issuer)
    token = client.cookies[COOKIE]
    r = client.post("/api/auth/logout", headers=SAME)
    assert r.status_code == 200 and r.json() == {"redirect_to": f"{SITE}/"}
    assert issuer.logged_out == ["opaque-refresh"]  # Keycloak's session, ended by the api
    assert "eyJ" not in r.text  # no JWT in the answer
    assert any(
        h.startswith(f"{COOKIE}=") and "max-age=0" in h.lower()
        for h in r.headers.get_list("set-cookie")
    )
    assert sessions(factory) == []
    client.cookies.set(COOKIE, token)
    assert me(client) is None
    assert client.post("/api/v1/get_me", json={}, headers=SAME).status_code == 401
    # signed out already: just home, nothing sent to Keycloak
    assert client.post("/api/auth/logout", headers=SAME).json()["redirect_to"] == f"{SITE}/"
    assert issuer.logged_out == ["opaque-refresh"]


def test_sign_out_still_works_when_keycloak_is_down(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    sign_in(client, issuer)
    issuer.end_session.side_effect = httpx.ConnectError("down")
    r = client.post("/api/auth/logout", headers=SAME)
    assert r.status_code == 200 and r.json() == {"redirect_to": f"{SITE}/"}
    assert sessions(factory) == []


@pytest.mark.parametrize(
    "aged",
    [
        {"last_seen_at": func.now() - web_auth.IDLE - timedelta(seconds=1)},
        {"expires_at": func.now() - timedelta(seconds=1)},
    ],
)
def test_idle_and_absolute_expiry(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer, aged: dict[str, Any]
) -> None:
    sign_in(client, issuer)
    assert me(client) is not None
    with factory.begin() as s:
        s.execute(update(m.WebSession).values(**aged))
    assert me(client) is None
    assert sessions(factory) == []  # a stale cookie sweeps the dead rows
    r = client.post("/api/v1/get_me", json={}, headers=SAME)
    assert r.status_code == 401 and r.json()["code"] == "auth_required"


def seen(f: sessionmaker[Session]) -> Any:
    with f() as s:
        return s.scalar(select(m.WebSession.last_seen_at))


def age(f: sessionmaker[Session], minutes: int) -> None:
    with f.begin() as s:
        s.execute(update(m.WebSession).values(last_seen_at=func.now() - timedelta(minutes=minutes)))


def test_only_same_origin_requests_keep_a_session_alive(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    sign_in(client, issuer)
    age(factory, 10)
    before = seen(factory)
    for headers in ({"Sec-Fetch-Site": "same-site"}, {"Sec-Fetch-Site": "cross-site"}, {}):
        client.get("/api/auth/me", headers=headers)  # e.g. a sibling site's <img src>
    r = client.post("/api/v1/get_me", json={}, headers={"Sec-Fetch-Site": "same-site"})
    assert r.status_code == 403  # refused before the session is touched
    assert seen(factory) == before
    assert client.get("/api/auth/me", headers={"Sec-Fetch-Site": "same-origin"}).json()["user"]
    assert seen(factory) > before


def test_a_new_key_in_front_keeps_sign_ins_in_flight_working(
    client: TestClient,
    factory: sessionmaker[Session],
    issuer: MockIssuer,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    url, q = start(client)  # login cookie encrypted with KEY
    new = Fernet.generate_key().decode()
    monkeypatch.setenv("SESSION_ENCRYPTION_KEY", f"{new},{KEY}")
    r = client.get(
        "/api/auth/callback",
        params={"code": issuer.authorize(url), "state": q["state"], "iss": ISSUER},
    )
    assert r.status_code == 303
    [row] = sessions(factory)
    assert row.refresh_token_enc and Fernet(new).decrypt(row.refresh_token_enc) == b"opaque-refresh"


def test_a_token_endpoint_answer_that_is_not_json_is_a_refusal(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    issuer.token_endpoint.side_effect = None
    issuer.token_endpoint.return_value = httpx.Response(200, text="<html>proxy error</html>")
    r = sign_in(client, issuer)
    assert failed(r)
    assert users(factory) == []


def test_discovery_is_cached_and_a_failure_is_not_retried_at_once(
    client: TestClient, issuer: MockIssuer
) -> None:
    for _ in range(3):
        start(client)
    assert issuer.discovery.call_count == 1
    web_auth._discovered.clear()
    issuer.discovery.side_effect = httpx.ConnectError("down")
    for _ in range(3):
        r = client.get("/api/auth/login")
        assert r.status_code == 503 and r.headers["content-type"].startswith("text/html")
    assert issuer.discovery.call_count == 2  # one failed fetch, then 30 s of answering 503


def test_sign_in_routes_count_against_the_per_client_limit(
    factory: sessionmaker[Session], issuer: MockIssuer, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("API_RATE_LIMIT_PER_MINUTE", "2")
    app = create_app(FixedSnapshot(make_snapshot()), sessions=factory)
    with TestClient(app, base_url=SITE, follow_redirects=False, client=("203.0.113.7", 1)) as c:
        assert [c.get("/api/auth/login").status_code for _ in range(3)] == [302, 302, 429]
        r = c.get("/api/auth/callback", params={"state": "x", "iss": ISSUER})
        assert r.status_code == 429 and r.headers["retry-after"]


# --- the owner's own web session needs no approval (AGT-08) -------------------------------------


def test_closing_and_deleting_apply_directly_from_the_owners_web_session(
    client: TestClient, factory: sessionmaker[Session], issuer: MockIssuer
) -> None:
    sign_in(client, issuer)
    plan = client.post("/api/v1/create_plan", json={"title": "Mine"}, headers=SAME).json()
    pid = plan["plan_id"]
    with factory.begin() as s:  # as it could be opened before ADR-017
        row = s.get_one(m.Plan, UUID(pid))
        row.visibility, row.share_grades, row.slug = "public", True, "oldlink"
    for wider in ({"visibility": "unlisted"}, {"share_grades": True}):  # not even the owner
        r = client.post("/api/v1/set_sharing", json={"plan_id": pid, **wider}, headers=SAME)
        assert (r.status_code, r.json()["code"]) == (422, "invalid_input")
    closing = {"plan_id": pid, "visibility": "private", "share_grades": False}
    r = client.post("/api/v1/set_sharing", json=closing, headers=SAME).json()
    assert (r["status"], r["visibility"], r["share_grades"]) == ("applied", "private", False)
    with factory() as s:
        row = s.get_one(m.Plan, UUID(pid))
        assert row.slug is None and row.version == 2
        assert s.scalar(select(func.count()).select_from(m.PendingApproval)) == 0
        assert s.scalars(select(m.PlanVersion.actor_kind)).all() == ["web", "web"]
    r = client.post("/api/v1/delete_plan", json={"plan_id": pid}, headers=SAME).json()
    assert (r["status"], r["approval_id"], r["approve_url"]) == ("deleted", None, None)
    with factory() as s:
        assert s.get(m.Plan, UUID(pid)) is None
        assert s.scalar(select(func.count()).select_from(m.PendingApproval)) == 0


def test_mcp_never_takes_the_session_cookie(client: TestClient, issuer: MockIssuer) -> None:
    sign_in(client, issuer)
    r = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        headers={"accept": "application/json, text/event-stream", **SAME},
    )
    assert r.status_code == 401 and r.json()["code"] == "auth_required"


def test_over_plain_http_the_cookie_drops_the_host_prefix_and_secure(
    factory: sessionmaker[Session], issuer: MockIssuer, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SITE_URL", "http://localhost:3000")
    app = create_app(FixedSnapshot(make_snapshot()), sessions=factory)
    with TestClient(app, base_url="http://localhost:3000", follow_redirects=False) as c:
        r = sign_in(c, issuer)
        session = next(h for h in r.headers.get_list("set-cookie") if "dtuca_session=" in h)
        assert session.startswith("dtuca_session=") and "secure" not in session.lower()
        assert me(c) == {"display_name": "Ada"}
