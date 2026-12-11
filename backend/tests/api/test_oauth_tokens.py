"""Council access tokens (AGT-07, SEC-05, ADR-010): the verifier against a mock issuer, and the
metadata document and challenge with and without ``OIDC_ISSUER``. No database: the end-to-end
``/mcp`` flow is in ``db/test_signin_oauth_db.py``."""

import base64
import json
import threading
import time
from collections.abc import Iterator
from typing import Any

import jwt
import pytest
import respx
from catalogue.course_fixtures import FixedSnapshot
from catalogue.factories import snapshot
from fastapi.testclient import TestClient
from httpx import Request, Response
from jwt.algorithms import RSAAlgorithm
from oidc_mock import ISSUER, JWKS_URI, MCP_AUDIENCE, WEB_CLIENT, MockIssuer, new_key
from sqlalchemy.orm import Session

from dtuca import auth
from dtuca.api.app import create_app
from dtuca.api.clientip import ConfigError
from dtuca.tools.registry import ToolError

NOW = int(time.time())


def verifier() -> tuple[auth.OidcVerifier, list[float]]:
    clock = [1000.0]
    return auth.OidcVerifier(ISSUER, clock=lambda: clock[0]), clock


def b64(part: dict[str, Any]) -> str:
    return base64.urlsafe_b64encode(json.dumps(part).encode()).rstrip(b"=").decode()


def rejected(v: auth.OidcVerifier, token: str, audience: str = MCP_AUDIENCE) -> str:
    with pytest.raises(auth.InvalidToken) as e:
        v.verify(token, audience)
    return e.value.reason


def test_a_valid_access_token_is_accepted(issuer: MockIssuer) -> None:
    v, _ = verifier()
    claims = v.verify(issuer.token(), MCP_AUDIENCE)
    assert claims["azp"] == "claude-ai" and claims["typ"] == "Bearer"
    v.verify(issuer.token(aud=["account", MCP_AUDIENCE]), MCP_AUDIENCE)  # Keycloak's list form
    v.verify(issuer.token(exp=int(time.time()) - 30), MCP_AUDIENCE)  # inside the 60 s leeway
    assert (issuer.discovery.call_count, issuer.jwks.call_count) == (1, 1)  # cached


@pytest.mark.parametrize(
    ("claims", "reason"),
    [
        ({"iss": "https://id.example/realms/other"}, "InvalidIssuerError"),
        ({"iss": ISSUER + "/"}, "InvalidIssuerError"),  # exact, not a prefix
        ({"exp": NOW - 120}, "ExpiredSignatureError"),
        ({"nbf": NOW + 3600}, "ImmatureSignatureError"),  # NOW is collection time: far ahead
        ({"aud": auth.WEB_AUDIENCE}, "InvalidAudienceError"),  # a web token at /mcp
        ({"aud": None}, "MissingRequiredClaimError"),
        ({"sub": None}, "MissingRequiredClaimError"),
        ({"azp": None}, "MissingRequiredClaimError"),
        ({"typ": "ID"}, "typ"),  # an ID token
        ({"typ": "Refresh"}, "typ"),
        ({"typ": None}, "typ"),
    ],
)
def test_claim_checks(issuer: MockIssuer, claims: dict[str, Any], reason: str) -> None:
    v, _ = verifier()
    assert rejected(v, issuer.token(**claims)) == reason


def test_audiences_are_split_between_mcp_and_the_web_api(issuer: MockIssuer) -> None:
    v, _ = verifier()
    v.verify(issuer.token(aud=auth.WEB_AUDIENCE), auth.WEB_AUDIENCE)
    assert rejected(v, issuer.token(), auth.WEB_AUDIENCE) == "InvalidAudienceError"
    both = issuer.token(aud=[MCP_AUDIENCE, auth.WEB_AUDIENCE])  # a realm misconfiguration
    assert rejected(v, both) == "web_audience"  # never accepted at /mcp
    v.verify(both, auth.WEB_AUDIENCE)  # the web side checks azp on top (web sign-in)
    # Production 02/12/2026: Keycloak's audience mapper also put the api into the ID token
    id_token = issuer.token(aud=[WEB_CLIENT, auth.WEB_AUDIENCE], typ="ID")
    assert v.verify(id_token, WEB_CLIENT, typ="ID")["typ"] == "ID"


def test_only_asymmetric_algorithms_with_a_published_key(issuer: MockIssuer) -> None:
    v, _ = verifier()
    body = {"iss": ISSUER, "sub": "s", "aud": MCP_AUDIENCE, "azp": "x", "typ": "Bearer",
            "exp": NOW + 300}  # fmt: skip
    assert rejected(v, f"{b64({'alg': 'none', 'kid': 'k1'})}.{b64(body)}.") == "alg"
    signature = issuer.token().rsplit(".", 1)[1]  # a real RS256 signature, header swapped
    es = f"{b64({'alg': 'ES256', 'kid': 'k1'})}.{b64(body)}.{signature}"
    assert rejected(v, es) == "InvalidAlgorithmError"  # the key's algorithm, not the header's
    hs = jwt.encode(body, "s" * 64, algorithm="HS256", headers={"kid": "k1"})
    assert rejected(v, hs) == "alg"
    assert rejected(v, issuer.token(key=new_key())) == "InvalidSignatureError"  # right kid
    assert rejected(v, "not.a.jwt") == "DecodeError"
    assert rejected(v, jwt.encode(body, issuer.keys["k1"], algorithm="RS256")) == "alg"  # no kid
    assert rejected(v, issuer.token(kid="enc")) == "kid"  # an encryption key is never used


def test_unknown_kid_refetches_at_most_once_per_interval(issuer: MockIssuer) -> None:
    v, clock = verifier()
    v.verify(issuer.token(), MCP_AUDIENCE)
    clock[0] += 31
    forged = issuer.token(key=new_key(), kid="forged")
    for _ in range(20):
        assert rejected(v, forged) == "kid"
    assert issuer.jwks.call_count == 2  # the first load and one refetch, not 21
    clock[0] += 31
    assert rejected(v, forged) == "kid" and issuer.jwks.call_count == 3
    v.verify(issuer.token(), MCP_AUDIENCE)  # known keys still work without a fetch
    assert issuer.jwks.call_count == 3


def test_a_rotated_key_is_picked_up_and_keys_expire_hourly(issuer: MockIssuer) -> None:
    v, clock = verifier()
    v.verify(issuer.token(), MCP_AUDIENCE)
    clock[0] += 31
    issuer.keys = {"k2": new_key()}  # the issuer rotated and removed k1
    v.verify(issuer.token(key=issuer.keys["k2"], kid="k2"), MCP_AUDIENCE)
    old = issuer.token(key=new_key(), kid="k1")
    assert rejected(v, old) == "kid"  # k1 is gone after the refetch
    assert issuer.jwks.call_count == 2
    clock[0] += 3601  # no unknown kid for an hour: the JWKS is reloaded anyway
    v.verify(issuer.token(key=issuer.keys["k2"], kid="k2"), MCP_AUDIENCE)
    assert issuer.jwks.call_count == 3


def test_issuer_failures_are_503_never_an_accept(issuer: MockIssuer) -> None:
    v, clock = verifier()
    issuer.discovery.respond(500)
    for _ in range(3):
        with pytest.raises(ToolError) as e:
            v.verify(issuer.token(), MCP_AUDIENCE)
        assert e.value.status == 503 and e.value.code == "auth_unavailable"
        assert e.value.headers == {"Retry-After": "30"}
    assert issuer.discovery.call_count == 1  # a down issuer is not hammered either

    def fails_without_jwks(discovery: dict[str, str]) -> None:
        clock[0] += 31
        issuer.discovery.respond(json=discovery)
        issuer.jwks.reset()
        with pytest.raises(ToolError) as e:
            v.verify(issuer.token(), MCP_AUDIENCE)
        assert e.value.status == 503 and issuer.jwks.call_count == 0

    fails_without_jwks({"issuer": "https://evil.example/realms/x", "jwks_uri": JWKS_URI})
    fails_without_jwks({"issuer": ISSUER, "jwks_uri": JWKS_URI.replace("https:", "http:")})
    fails_without_jwks({"issuer": ISSUER})

    issuer.discovery.respond(json={"issuer": ISSUER, "jwks_uri": JWKS_URI})
    issuer.jwks.side_effect = None
    for bad in (Response(200, text="<html>"), Response(200, json={"keys": "k1"})):
        issuer.jwks.return_value = bad
        clock[0] += 31
        with pytest.raises(ToolError):
            v.verify(issuer.token(), MCP_AUDIENCE)


def test_redirects_are_not_followed(issuer: MockIssuer) -> None:
    v, _ = verifier()
    moved = "https://elsewhere.example/openid-configuration"
    target = respx.get(moved).respond(json={"issuer": ISSUER, "jwks_uri": JWKS_URI})
    issuer.discovery.respond(302, headers={"Location": moved})
    with pytest.raises(ToolError) as e:
        v.verify(issuer.token(), MCP_AUDIENCE)
    assert e.value.status == 503 and target.call_count == 0


def test_only_signing_keys_and_one_bad_key_does_not_spoil_the_set(issuer: MockIssuer) -> None:
    v, _ = verifier()
    enc_key = new_key()
    enc = RSAAlgorithm.to_jwk(enc_key.public_key(), as_dict=True)
    issuer.extra = [
        {**enc, "kid": "enc2", "alg": "RS256", "use": "enc"},  # usable as RS256, but for "enc"
        {"kty": "RSA", "kid": "broken", "n": "!!", "e": "AQAB"},
        {"kty": "oct", "kid": "hmac", "k": "c2VjcmV0", "alg": "HS256"},
        "not a key",
        {"kid": 7},
    ]
    v.verify(issuer.token(), MCP_AUDIENCE)  # k1 still loads
    assert rejected(v, issuer.token(key=enc_key, kid="enc2")) == "kid"
    assert rejected(v, issuer.token(kid="hmac")) == "kid"


def test_a_slow_fetch_does_not_block_requests_with_cached_keys(issuer: MockIssuer) -> None:
    v, clock = verifier()
    v.verify(issuer.token(), MCP_AUDIENCE)
    release, started = threading.Event(), threading.Event()
    slow_calls: list[Request] = []

    def slow(request: Request) -> Response:
        slow_calls.append(request)
        started.set()
        release.wait(10)
        return Response(200, json={"keys": []})

    issuer.jwks.side_effect = slow
    clock[0] += 31
    forged = issuer.token(key=new_key(), kid="forged")
    fetcher = threading.Thread(target=lambda: rejected(v, forged))
    fetcher.start()
    try:
        assert started.wait(5)
        t0 = time.monotonic()
        v.verify(issuer.token(), MCP_AUDIENCE)  # cached kid: answered while the fetch hangs
        assert rejected(v, forged) == "kid"  # unknown kid: refused at once, no second fetch
        assert time.monotonic() - t0 < 1 and len(slow_calls) == 1

        cold, _ = verifier()  # no keys at all yet: 503 at once, not a wait for the fetch
        cold._fetching = True
        with pytest.raises(ToolError) as e:
            cold.verify(issuer.token(), MCP_AUDIENCE)
        assert e.value.status == 503
    finally:
        release.set()
        fetcher.join(5)
    assert not fetcher.is_alive() and len(slow_calls) == 1


def test_the_fetch_has_an_overall_deadline(
    issuer: MockIssuer, monkeypatch: pytest.MonkeyPatch
) -> None:
    v, _ = verifier()
    monkeypatch.setattr(auth, "_FETCH_DEADLINE", 0.2)

    def drip(request: Request) -> Response:
        def chunks() -> Iterator[bytes]:
            yield b'{"keys": ['
            for _ in range(50):
                time.sleep(0.02)  # each read is quick, so no per-phase timeout fires
                yield b" "
            yield b"]}"

        return Response(200, content=chunks())

    issuer.jwks.side_effect = drip
    t0 = time.monotonic()
    with pytest.raises(ToolError) as e:
        v.verify(issuer.token(), MCP_AUDIENCE)
    assert e.value.status == 503 and time.monotonic() - t0 < 0.6


def _no_db() -> Session:
    raise AssertionError("no database lookup before the token is verified")


def test_authenticate_sends_non_pat_bearers_to_the_verifier_only_when_configured(
    issuer: MockIssuer, monkeypatch: pytest.MonkeyPatch
) -> None:
    token = issuer.token(aud=auth.WEB_AUDIENCE)
    with pytest.raises(auth.AuthError) as e:
        auth.authenticate(_no_db, f"Bearer {token}", "http://localhost")
    assert e.value.code == "invalid_token" and "Sign in again" in e.value.fix
    assert issuer.jwks.call_count == 1
    assert token not in str(e.value.body())

    monkeypatch.delenv("OIDC_ISSUER")  # the rollback switch: PATs only, nothing fetched
    auth._verifier.cache_clear()
    issuer.jwks.reset()
    with pytest.raises(auth.AuthError) as e:
        auth.authenticate(_no_db, f"Bearer {issuer.token()}", "http://localhost")
    assert e.value.code == "invalid_token" and "personal access token" in e.value.fix
    assert issuer.jwks.call_count == 0


def test_authenticate_is_503_when_the_issuer_is_down(issuer: MockIssuer) -> None:
    issuer.discovery.respond(503)
    with pytest.raises(ToolError) as e:
        auth.authenticate(_no_db, f"Bearer {issuer.token()}", "http://localhost")
    assert e.value.status == 503 and not isinstance(e.value, auth.AuthError)


# --- metadata and challenge -------------------------------------------------------------------


@pytest.mark.parametrize("configured", [False, True])
def test_metadata_and_challenge_follow_oidc_issuer(
    configured: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PUBLIC_API_URL", "https://compass.example")
    if configured:
        monkeypatch.setenv("OIDC_ISSUER", ISSUER + "/")  # a trailing slash is tolerated
    else:
        monkeypatch.delenv("OIDC_ISSUER", raising=False)
    client = TestClient(create_app(FixedSnapshot(snapshot())))
    meta = client.get("/.well-known/oauth-protected-resource").json()
    r = client.post("/mcp", json={})
    assert r.status_code == 401
    assert meta["resource_name"] == "Compass"
    rm = 'resource_metadata="https://compass.example/.well-known/oauth-protected-resource"'
    if configured:
        assert meta["authorization_servers"] == [ISSUER]
        assert meta["scopes_supported"] == ["compass.plans.read", "compass.plans.write"]
        assert r.headers["www-authenticate"] == (
            f'Bearer {rm}, scope="compass.plans.read compass.plans.write"'
        )
        assert "sign-in" in r.json()["message"] and "OAuth" in r.json()["fix"]
    else:
        assert "authorization_servers" not in meta
        assert meta["scopes_supported"] == ["plans:read", "plans:write"]
        assert r.headers["www-authenticate"] == f"Bearer {rm}"
    assert meta["resource"] == "https://compass.example/mcp"


@pytest.mark.parametrize(
    ("env", "ok"),
    [
        ({"OIDC_ISSUER": ISSUER}, True),
        ({"OIDC_ISSUER": "http://localhost:8080/realms/dev"}, True),  # development
        (
            {
                "OIDC_ISSUER": "http://id.example/realms/x",
                "APP_ENV": "production",
                "PUBLIC_API_URL": "https://compass.example",
            },
            False,
        ),
        ({"OIDC_ISSUER": "id.example/realms/x"}, False),
    ],
)
def test_oidc_issuer_must_be_an_https_url(env: dict[str, str], ok: bool) -> None:
    if ok:
        auth.check_env(env)
    else:
        with pytest.raises(ConfigError, match="OIDC_ISSUER"):
            auth.check_env(env)
