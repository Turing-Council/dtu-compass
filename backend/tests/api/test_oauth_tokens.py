"""Council access tokens (AGT-07, SEC-05, ADR-010): the verifier against a mock issuer, and the
metadata document and challenge with and without ``OIDC_ISSUER``. No database: the end-to-end
``/mcp`` flow is in ``db/test_signin_oauth_db.py``."""

import base64
import json
import time
from typing import Any

import jwt
import pytest
from catalogue.course_fixtures import FixedSnapshot
from catalogue.factories import snapshot
from fastapi.testclient import TestClient
from httpx import Response
from oidc_mock import ISSUER, JWKS_URI, MCP_AUDIENCE, MockIssuer, new_key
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
    v.verify(issuer.token(exp=NOW - 30), MCP_AUDIENCE)  # inside the 60 s leeway
    assert (issuer.discovery.call_count, issuer.jwks.call_count) == (1, 1)  # cached


@pytest.mark.parametrize(
    ("claims", "reason"),
    [
        ({"iss": "https://id.example/realms/other"}, "InvalidIssuerError"),
        ({"iss": ISSUER + "/"}, "InvalidIssuerError"),  # exact, not a prefix
        ({"exp": NOW - 120}, "ExpiredSignatureError"),
        ({"nbf": NOW + 120}, "ImmatureSignatureError"),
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
    assert issuer.discovery.call_count == 1  # a down issuer is not hammered either
    issuer.discovery.respond(json={"issuer": "https://evil.example", "jwks_uri": "x"})
    clock[0] += 31
    with pytest.raises(ToolError):
        v.verify(issuer.token(), MCP_AUDIENCE)
    issuer.discovery.respond(json={"issuer": ISSUER, "jwks_uri": JWKS_URI})
    issuer.jwks.side_effect = None
    issuer.jwks.return_value = Response(200, text="<html>")
    clock[0] += 31
    with pytest.raises(ToolError):
        v.verify(issuer.token(), MCP_AUDIENCE)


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
    rm = 'resource_metadata="https://compass.example/.well-known/oauth-protected-resource"'
    if configured:
        assert meta["authorization_servers"] == [ISSUER]
        assert meta["scopes_supported"] == ["compass.plans.read", "compass.plans.write"]
        assert r.headers["www-authenticate"] == (
            f'Bearer {rm}, scope="compass.plans.read compass.plans.write"'
        )
        assert "sign-in" in r.json()["message"]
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
