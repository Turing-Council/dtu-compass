"""A mock council issuer (Keycloak-shaped): discovery + JWKS served through respx, and access
tokens signed with an RSA key generated per test. For the web sign-in it also plays the
authorisation endpoint (``authorize``: what the browser would get back), the token endpoint
(single-use codes, PKCE S256, client secret) and the server-side logout of a confidential client
(refresh token + client secret to the end-session endpoint)."""

import base64
import hashlib
import secrets
import time
from typing import Any
from urllib.parse import parse_qs, urlsplit

import jwt
import respx
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import Request, Response
from jwt.algorithms import RSAAlgorithm

ISSUER = "https://id.example/realms/turing-council"
JWKS_URI = f"{ISSUER}/protocol/openid-connect/certs"
MCP_AUDIENCE = "http://localhost/mcp"  # PUBLIC_API_URL of the sign-in tests + /mcp
SUB = "0b5c3f0e-1111-4222-8333-444455556666"
AUTHORIZE = f"{ISSUER}/protocol/openid-connect/auth"
TOKEN = f"{ISSUER}/protocol/openid-connect/token"
END_SESSION = f"{ISSUER}/protocol/openid-connect/logout"
WEB_CLIENT = "dtu-compass-web"
WEB_SECRET = "web-client-test-secret"  # noqa: S105


def new_key() -> rsa.RSAPrivateKey:
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


class MockIssuer:
    def __init__(self, router: respx.Router) -> None:
        self.keys = {"k1": new_key()}  # kid -> key published in the JWKS
        self.extra: list[Any] = []  # more JWKS entries, as a test needs them
        self.discovery = router.get(f"{ISSUER}/.well-known/openid-configuration").respond(
            json={
                "issuer": ISSUER,
                "jwks_uri": JWKS_URI,
                "authorization_endpoint": AUTHORIZE,
                "token_endpoint": TOKEN,
                "end_session_endpoint": END_SESSION,
                "authorization_response_iss_parameter_supported": True,
            }
        )
        self.jwks = router.get(JWKS_URI).mock(side_effect=self._jwks)
        self.codes: dict[str, dict[str, Any]] = {}  # code -> grant, removed when redeemed
        self.token_endpoint = router.post(TOKEN).mock(side_effect=self._token)
        self.end_session = router.post(END_SESSION).mock(side_effect=self._logout)
        self.logged_out: list[str] = []  # refresh tokens whose Keycloak session was ended

    def authorize(self, url: str, sub: str = SUB, **claims: dict[str, Any]) -> str:
        """The code for the authorisation request ``url``, as after a successful sign-in.
        ``id_claims`` / ``access_claims`` change the tokens the code is redeemed for."""
        q = {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}
        assert url.startswith(AUTHORIZE + "?")
        assert (q["response_type"], q["client_id"]) == ("code", WEB_CLIENT)
        assert q["code_challenge_method"] == "S256" and q["state"] and q["nonce"]
        code = secrets.token_urlsafe(16)
        self.codes[code] = {"q": q, "sub": sub, **claims}
        return code

    @staticmethod
    def _client_ok(req: Request) -> bool:
        basic = base64.b64encode(f"{WEB_CLIENT}:{WEB_SECRET}".encode()).decode()
        return bool(req.headers.get("authorization") == f"Basic {basic}")

    def _logout(self, req: Request) -> Response:
        form = {k: v[0] for k, v in parse_qs(req.content.decode()).items()}
        if not self._client_ok(req):
            return Response(401, json={"error": "invalid_client"})
        self.logged_out.append(form.get("refresh_token", ""))
        return Response(204)

    def _token(self, req: Request) -> Response:
        form = {k: v[0] for k, v in parse_qs(req.content.decode()).items()}
        if not self._client_ok(req):
            return Response(401, json={"error": "invalid_client"})
        grant = self.codes.pop(form.get("code", ""), None)  # single use
        if grant is None or form.get("grant_type") != "authorization_code":
            return Response(400, json={"error": "invalid_grant"})
        q = grant["q"]
        digest = hashlib.sha256(form.get("code_verifier", "").encode()).digest()
        if base64.urlsafe_b64encode(digest).rstrip(b"=").decode() != q["code_challenge"]:
            return Response(400, json={"error": "invalid_grant", "error_description": "PKCE"})
        if form.get("redirect_uri") != q["redirect_uri"]:
            return Response(400, json={"error": "invalid_grant"})
        web = {"sub": grant["sub"], "azp": WEB_CLIENT}
        id_token = self.token(
            **(web | {"aud": WEB_CLIENT, "typ": "ID", "nonce": q["nonce"], "scope": None})
            | {"given_name": "Ada", "auth_time": int(time.time())}
            | grant.get("id_claims", {})
        )
        access = self.token(
            **(web | {"aud": ["dtu-compass-api", "account"], "scope": "openid"})
            | grant.get("access_claims", {})
        )
        return Response(
            200,
            json={"id_token": id_token, "access_token": access, "refresh_token": "opaque-refresh"},
        )

    def _jwks(self, _: Request) -> Response:
        enc = {"kty": "RSA", "use": "enc", "alg": "RSA-OAEP", "kid": "enc", "n": "AQAB"}
        sig = [
            {**RSAAlgorithm.to_jwk(k.public_key(), as_dict=True), "kid": kid, "use": "sig"}
            for kid, k in self.keys.items()
        ]
        return Response(200, json={"keys": [enc | {"e": "AQAB"}, *self.extra, *sig]})

    def token(
        self,
        key: rsa.RSAPrivateKey | None = None,
        kid: str = "k1",
        **claims: Any,
    ) -> str:
        """An access token as Keycloak issues it for /mcp; a claim set to None is left out."""
        now = int(time.time())
        body = {
            "iss": ISSUER,
            "sub": SUB,
            "aud": MCP_AUDIENCE,
            "azp": "claude-ai",
            "typ": "Bearer",
            "iat": now,
            "exp": now + 300,
            "scope": "openid compass.plans.read compass.plans.write",
        } | claims
        body = {k: v for k, v in body.items() if v is not None}
        return jwt.encode(body, key or self.keys["k1"], algorithm="RS256", headers={"kid": kid})
