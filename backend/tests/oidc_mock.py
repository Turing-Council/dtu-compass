"""A mock council issuer (Keycloak-shaped): discovery + JWKS served through respx, and access
tokens signed with an RSA key generated per test."""

import time
from typing import Any

import jwt
import respx
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import Request, Response
from jwt.algorithms import RSAAlgorithm

ISSUER = "https://id.example/realms/turing-council"
JWKS_URI = f"{ISSUER}/protocol/openid-connect/certs"
MCP_AUDIENCE = "http://localhost/mcp"  # PUBLIC_API_URL of the sign-in tests + /mcp
SUB = "0b5c3f0e-1111-4222-8333-444455556666"


def new_key() -> rsa.RSAPrivateKey:
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


class MockIssuer:
    def __init__(self, router: respx.Router) -> None:
        self.keys = {"k1": new_key()}  # kid -> key published in the JWKS
        self.extra: list[Any] = []  # more JWKS entries, as a test needs them
        self.discovery = router.get(f"{ISSUER}/.well-known/openid-configuration").respond(
            json={"issuer": ISSUER, "jwks_uri": JWKS_URI}
        )
        self.jwks = router.get(JWKS_URI).mock(side_effect=self._jwks)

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
