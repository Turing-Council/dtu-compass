"""Authentication of the signed-in tools: personal access tokens and council access tokens
(AGT-07, SEC-05, ACC-05; ADR-010).

This is the only place that decides who a caller is. Everything else receives a ``Principal`` in
``ToolCtx`` and checks only scopes and ownership. Kept small on purpose; the authorisation server
is the shared Turing Council Keycloak (realm ``turing-council``), never code here.

- A token is ``dtuca_pat_<43 url-safe characters>``: 256 random bits (``secrets``). Only its SHA-256
  is stored and the plain value is shown once, when it is created. Tokens are scoped
  (``plans:read``, ``plans:write``), revocable, and record ``last_used_at`` (written at most once
  a minute per token).
- Presented as ``Authorization: Bearer <token>`` only, and only on ``/mcp`` (AGT-03, AGT-07: the
  sign-in tools' REST routes take the web session instead, ``dtuca.api.web_auth``). Cookies are
  never looked at here, so the session cookie never authenticates ``/mcp``.
- A token is found by the hash of what the caller sent (an indexed unique lookup, so timing says
  nothing an attacker can use: it depends on a SHA-256 they cannot steer), and the stored and
  computed digests are then compared with ``hmac.compare_digest``.
- Nothing here logs a token, a digest or a header. Failures log a reason keyword only.

**Council access tokens** (``OIDC_ISSUER`` set, e.g.
``https://id.turingcouncil.com/realms/turing-council``). A bearer without the ``dtuca_pat_``
prefix is a Keycloak access token, checked by ``OidcVerifier``: signature with a key from the
issuer's JWKS (found through its discovery document, cached, refetched on an unknown ``kid`` at
most once per 30 s and at least hourly, by one thread at a time with a 5 s overall deadline while
the others use the cache; RS256/ES256 only), ``iss`` exactly the issuer, ``exp`` and ``nbf`` with
60 s leeway, ``typ == "Bearer"`` (not an ID or refresh token) and ``aud`` = the canonical
``{PUBLIC_API_URL}/mcp`` (RFC 8707). A token whose ``aud`` names ``dtu-compass-api`` (the web's)
is refused at ``/mcp`` even if its ``aud`` list also names ``/mcp``, so the split does not rest on
Keycloak's configuration alone; an ``/mcp`` token is refused by the web side. An unreachable or
broken issuer is a 503 with ``Retry-After``, never an accept.
The token's ``sub`` must be the ``idp_subject`` of an ``app_user``; an unknown one (never signed
in on the web, or the account was deleted: its row is gone) is a 401 telling the student to sign in
on the web first: users are created only by the web sign-in callback, so an agent's refresh chain
can never create or bring back an account.
OAuth scopes ``compass.plans.read`` / ``compass.plans.write`` map to ``plans:read`` /
``plans:write``; calls run as ``CallerKind.MCP_OAUTH`` and are audited as ``oauth:<azp>``. REST
takes no bearer: the web sign-in (``dtuca.api.web_auth``) checks the web client's tokens with
``OidcVerifier.verify`` (access token: ``WEB_AUDIENCE``) once, at its callback, and REST then runs
on the server-side session. ``OIDC_ISSUER`` unset is exactly the PAT-only behaviour (the rollback
switch).

``/mcp`` answers a missing or bad token with 401 and ``WWW-Authenticate: Bearer
resource_metadata="<origin>/.well-known/oauth-protected-resource"`` (RFC 9728, MCP authorisation),
plus ``scope="compass.plans.read compass.plans.write"`` when ``OIDC_ISSUER`` is set.
The origin is ``PUBLIC_API_URL`` only (never the Host header, never ``SITE_URL``, which is the web
app); outside development (``APP_ENV`` set to anything but ``development``) the api refuses to
start without it (``check_env``). Scope failures are tool results (HTTP 200) not the 403 +
``WWW-Authenticate: error="insufficient_scope"`` of the MCP authorisation spec: the body is read by
the transport after this wrapper, and ``tools/list`` already hides what a token may not call.
Revisit if clients need step-up.
``resource_metadata()`` is that document. Without ``OIDC_ISSUER`` it names no authorisation server
(the field is optional) and lists the PAT scopes; with it, ``authorization_servers`` is the
issuer and ``scopes_supported`` the OAuth scope names a client asks Keycloak for.
"""

import functools
import hashlib
import hmac
import json
import logging
import math
import os
import secrets
import threading
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, replace
from datetime import timedelta
from typing import Any
from uuid import UUID

import httpx
import jwt
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from dtuca.api.clientip import ConfigError
from dtuca.db.models import AppUser, PersonalToken
from dtuca.tools.plans import site_url
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError

log = logging.getLogger(__name__)

PREFIX = "dtuca_pat_"
SCOPES = ("plans:read", "plans:write")
MAX_TOKEN_CHARS = 128  # anything longer is not ours; refuse it before hashing
METADATA_PATH = "/.well-known/oauth-protected-resource"
_LAST_USED_EVERY = timedelta(minutes=1)

# Council access tokens (OIDC_ISSUER set).
OAUTH_SCOPES = {"compass.plans.read": "plans:read", "compass.plans.write": "plans:write"}
WEB_AUDIENCE = "dtu-compass-api"  # aud of the web app's tokens; never accepted at /mcp
ALGORITHMS = ("RS256", "ES256")  # asymmetric only: never "none" or HS*
LEEWAY_SECONDS = 60
MAX_JWT_CHARS = 8192
_JWKS_REFETCH_EVERY = 30.0  # seconds: forged kids cannot cause more fetches than this
_JWKS_MAX_AGE = 3600.0  # keys removed at the issuer stop working within the hour
_FETCH_DEADLINE = 5.0  # seconds for discovery + JWKS together, however slowly the issuer answers
_MAX_DOC_BYTES = 1 << 20
_RETRY_AFTER = str(int(_JWKS_REFETCH_EVERY))


@dataclass(frozen=True, slots=True)
class Principal:
    user_id: UUID
    token_id: UUID | None  # personal tokens only
    scopes: frozenset[str]
    oauth_client: str | None = None  # ``azp`` of a council access token


class AuthError(ToolError):
    """401 (or 403) with the ``WWW-Authenticate`` header the response must carry."""

    def __init__(self, code: str, message: str, fix: str, status: int, challenge: str) -> None:
        super().__init__(code, message, fix, status)
        self.headers = {"WWW-Authenticate": challenge}


DEV_ORIGIN = "http://localhost:8000"


def configured_origin() -> str | None:
    """``PUBLIC_API_URL`` without a trailing slash, or None when it is not set."""
    return os.environ.get("PUBLIC_API_URL", "").strip().rstrip("/") or None


def public_origin() -> str:
    """The api's public origin as MCP clients reach it. Never taken from the request."""
    return configured_origin() or DEV_ORIGIN


def check_env(env: Mapping[str, str] = os.environ) -> None:
    """Startup check: ``PUBLIC_API_URL`` must be a http(s) origin, and is required unless
    ``APP_ENV`` is unset or ``development``."""
    url = env.get("PUBLIC_API_URL", "").strip()
    if not url and env.get("APP_ENV", "development") != "development":
        raise ConfigError(
            "PUBLIC_API_URL is required when APP_ENV is not 'development': the origin MCP "
            "clients reach the api at, e.g. https://compass.example"
        )
    if url and not url.startswith(("https://", "http://")):
        raise ConfigError("PUBLIC_API_URL must start with https:// (or http:// in development)")
    if not url:
        log.warning("PUBLIC_API_URL is not set: /mcp advertises %s (development only)", DEV_ORIGIN)
    issuer = env.get("OIDC_ISSUER", "").strip()
    dev = env.get("APP_ENV", "development") == "development"
    if issuer and not issuer.startswith(("https://", "http://") if dev else "https://"):
        raise ConfigError(
            "OIDC_ISSUER must be the issuer's https:// URL, e.g. "
            "https://id.turingcouncil.com/realms/turing-council (http:// only in development)"
        )
    if issuer:
        log.info("OIDC_ISSUER is set: /mcp accepts its access tokens next to personal tokens")


def oidc_issuer() -> str | None:
    """``OIDC_ISSUER`` without a trailing slash; None (unset) means personal tokens only."""
    return os.environ.get("OIDC_ISSUER", "").strip().rstrip("/") or None


def challenge(origin: str, error: str | None = None, description: str | None = None) -> str:
    """``description`` (RFC 6750 ``error_description``) must not contain ``"`` or ``\\``."""
    named = f'error="{error}", ' if error else ""  # RFC 6750: no error when no token was sent
    if description:
        named += f'error_description="{description}", '
    scope = f', scope="{" ".join(OAUTH_SCOPES)}"' if oidc_issuer() else ""
    return f'Bearer {named}resource_metadata="{origin}{METADATA_PATH}"{scope}'


def resource_metadata(origin: str) -> dict[str, Any]:
    """RFC 9728 protected resource metadata. Names the council issuer when ``OIDC_ISSUER`` is set;
    ``scopes_supported`` is then what a client asks that issuer for (PATs keep ``plans:*``)."""
    issuer = oidc_issuer()
    meta: dict[str, Any] = {
        "resource": f"{origin}/mcp",
        "resource_name": "DTU Compass",
        "scopes_supported": list(OAUTH_SCOPES if issuer else SCOPES),
        "bearer_methods_supported": ["header"],
    }
    if issuer:
        meta["authorization_servers"] = [issuer]
    return meta


class InvalidToken(Exception):
    """A council access token failed a check; ``reason`` is a log keyword, never token data."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def _unavailable() -> ToolError:
    err = ToolError(
        "auth_unavailable",
        "The sign-in service could not be reached to check this token.",
        "Retry in a minute; personal access tokens keep working.",
        status=503,
    )
    err.headers = {"Retry-After": _RETRY_AFTER}
    return err


def _get_json(url: str, deadline: float) -> dict[str, Any]:
    """GET a JSON object, giving up at ``deadline`` (monotonic): httpx timeouts are per phase,
    so a slowly dripping issuer is cut off here (within one more read timeout at most)."""
    if (left := deadline - time.monotonic()) <= 0:
        raise httpx.TimeoutException("deadline")
    body = bytearray()
    with httpx.stream("GET", url, timeout=left, follow_redirects=False) as r:
        r.raise_for_status()  # a redirect is an error too: the issuer's URLs are exact
        for chunk in r.iter_bytes():
            body += chunk
            if time.monotonic() > deadline or len(body) > _MAX_DOC_BYTES:
                raise httpx.TimeoutException("deadline or size")
    doc = json.loads(body)
    if not isinstance(doc, dict):
        raise ValueError("not a JSON object")
    return doc


class OidcVerifier:
    """Access tokens of one OIDC issuer: signature from its JWKS, then the claims. Thread-safe
    (``authenticate`` runs in the threadpool). One thread at a time fetches, outside the lock;
    meanwhile the others answer from the cached keys (an unknown ``kid`` is refused, no keys yet
    is a 503), so a slow issuer never holds up other requests' threads."""

    def __init__(self, issuer: str, clock: Callable[[], float] = time.monotonic) -> None:
        self.issuer, self._clock = issuer, clock
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched = self._tried = -math.inf
        self._fetching = False
        self._lock = threading.Lock()

    def _fetch(self) -> dict[str, jwt.PyJWK]:
        deadline = time.monotonic() + _FETCH_DEADLINE
        try:
            meta = _get_json(f"{self.issuer}/.well-known/openid-configuration", deadline)
            uri = meta.get("jwks_uri")
            if meta.get("issuer") != self.issuer or not isinstance(uri, str):
                raise ValueError("discovery document does not match OIDC_ISSUER")
            if not uri.startswith("https://") and not self.issuer.startswith("http://"):
                raise ValueError("jwks_uri is not https")  # http only for a development issuer
            listed = _get_json(uri, deadline).get("keys")
            if not isinstance(listed, list):
                raise ValueError("JWKS has no key list")
        except (httpx.HTTPError, ValueError) as e:  # JSONDecodeError is a ValueError
            log.warning("OIDC issuer discovery/JWKS failed: %s", type(e).__name__)
            raise _unavailable() from None
        keys = {}
        for k in listed:
            try:
                if k.get("use", "sig") != "sig" or not isinstance(kid := k.get("kid"), str):
                    continue
                jwk = jwt.PyJWK(k)
            except jwt.PyJWTError, ValueError, TypeError, AttributeError, KeyError:
                continue  # one malformed or unusable key does not spoil the set
            if jwk.algorithm_name in ALGORITHMS:
                keys[kid] = jwk
        return keys

    def _key(self, kid: str) -> jwt.PyJWK | None:
        with self._lock:
            now = self._clock()
            stale = now - self._fetched > _JWKS_MAX_AGE
            if not stale and kid in self._keys:
                return self._keys[kid]
            if self._fetching or now - self._tried < _JWKS_REFETCH_EVERY:
                # Someone else is fetching, or one was tried < 30 s ago: answer from the cache.
                # Stale keys are only used while a refresh is in flight.
                if self._fetched == -math.inf or (stale and not self._fetching):
                    raise _unavailable()
                return self._keys.get(kid)
            self._fetching, self._tried = True, now
        keys = None
        try:
            keys = self._fetch()
        finally:
            with self._lock:
                self._fetching = False
                if keys is not None:
                    self._keys, self._fetched = keys, self._clock()
        return keys.get(kid)

    def verify(self, token: str, audience: str, typ: str = "Bearer") -> dict[str, Any]:
        """The claims of a valid access token for ``audience``, else ``InvalidToken``
        (``ToolError`` 503 when the issuer cannot be reached). ``typ="ID"``: an ID token instead
        (the web sign-in callback; it checks the nonce itself)."""
        try:
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            if header.get("alg") not in ALGORITHMS or not isinstance(kid, str):
                raise InvalidToken("alg")
            if (key := self._key(kid)) is None:
                raise InvalidToken("kid")
            claims: dict[str, Any] = jwt.decode(
                token,
                key,
                algorithms=list(ALGORITHMS),
                audience=audience,
                issuer=self.issuer,
                leeway=LEEWAY_SECONDS,
                options={"require": ["exp", "iss", "aud", "sub", "azp"]},
            )
        except jwt.PyJWTError as e:
            raise InvalidToken(type(e).__name__) from None
        if claims.get("typ") != typ:  # Keycloak: "Bearer" (access), "ID", "Refresh"
            raise InvalidToken("typ")
        aud = claims["aud"]
        # Access tokens only: an ID token is never a bearer credential (only the web callback
        # verifies one, for its own client), and Keycloak's audience mapper may list the api in it.
        web = WEB_AUDIENCE in ([aud] if isinstance(aud, str) else aud)
        if typ == "Bearer" and audience != WEB_AUDIENCE and web:
            raise InvalidToken("web_audience")  # a web token never works elsewhere, whatever else
        return claims


@functools.cache
def _verifier(issuer: str) -> OidcVerifier:
    return OidcVerifier(issuer)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def authenticate(
    sessions: Callable[[], Session] | None, authorization: str | None, origin: str
) -> Principal:
    """The caller behind an ``Authorization`` header, or ``AuthError`` (401)."""
    issuer = oidc_issuer()
    if not authorization:
        raise AuthError(
            "auth_required",
            "This needs a DTU Compass sign-in or a personal access token."
            if issuer
            else "This needs a personal access token.",
            ("Connect your agent with DTU Compass sign-in (OAuth), or send " if issuer else "Send ")
            + "`Authorization: Bearer dtuca_pat_...`; create a token in the web app or with "
            "the admin CLI.",
            401,
            challenge(origin),
        )
    scheme, _, token = authorization.partition(" ")
    token = token.strip()

    def invalid(
        reason: str,
        fix: str = "Create a new personal access token; it may have been revoked or mistyped.",
    ) -> AuthError:
        log.info("token rejected: %s", reason)
        return AuthError(
            "invalid_token",
            "The token is not valid.",
            fix,
            401,
            challenge(origin, "invalid_token"),
        )

    is_pat = token.startswith(PREFIX)
    if (
        scheme.lower() != "bearer"
        or not token
        or not (is_pat or issuer)  # without OIDC_ISSUER only personal tokens exist
        or len(token) > (MAX_TOKEN_CHARS if is_pat else MAX_JWT_CHARS)
    ):
        raise invalid("format")
    if sessions is None:
        raise ToolError(
            "db_unavailable",
            "Accounts need the database, which this server is not connected to.",
            "Retry later.",
            status=503,
        )
    if issuer and not is_pat:
        try:
            claims = _verifier(issuer).verify(token, f"{origin}/mcp")
        except InvalidToken as e:
            raise invalid(e.reason, "Sign in again in your agent to get a new token.") from None
        with sessions() as s:
            user_id = s.scalar(select(AppUser.id).where(AppUser.idp_subject == claims["sub"]))
        if user_id is None:  # created only by the web sign-in callback, never from here
            log.info("token rejected: unknown subject")
            raise AuthError(
                "account_not_found",
                "There is no DTU Compass account for this sign-in (or it was deleted).",
                f"Sign in on the web at {site_url()} first, then connect your agent again.",
                401,
                challenge(
                    origin,
                    "invalid_token",
                    "No DTU Compass account for this sign-in: sign in on the web first",
                ),
            )
        granted = str(claims.get("scope", "")).split()
        return Principal(
            user_id,
            None,
            frozenset(OAUTH_SCOPES[g] for g in granted if g in OAUTH_SCOPES),
            oauth_client=str(claims["azp"]),
        )
    digest = hash_token(token)
    with sessions() as s, s.begin():
        pat = s.scalar(select(PersonalToken).where(PersonalToken.hash == digest))
        if pat is None or not hmac.compare_digest(pat.hash, digest):
            raise invalid("unknown")  # also every token of a deleted account (the rows cascade)
        if pat.revoked_at is not None:
            raise invalid("revoked")
        s.execute(
            update(PersonalToken)
            .where(
                PersonalToken.id == pat.id,
                or_(
                    PersonalToken.last_used_at.is_(None),
                    PersonalToken.last_used_at < func.now() - _LAST_USED_EVERY,
                ),
            )
            .values(last_used_at=func.now())
        )
        return Principal(pat.user_id, pat.id, frozenset(pat.scopes))


def with_principal(ctx: ToolCtx, p: Principal) -> ToolCtx:
    """``ctx`` for a call made with a personal or council access token: its user, scopes and
    audit identity (``pat:<token id>`` or ``oauth:<azp>``)."""
    oauth = p.oauth_client is not None
    return replace(
        ctx,
        caller=CallerKind.MCP_OAUTH if oauth else CallerKind.PERSONAL_TOKEN,
        scopes=p.scopes,
        user_id=p.user_id,
        client_id=f"oauth:{p.oauth_client}" if oauth else f"pat:{p.token_id}",
        actor_kind="mcp",
    )


class BearerAuth:
    """ASGI wrapper for ``/mcp``: authenticates before the MCP transport sees the request and
    leaves the ``Principal`` in ``scope["dtuca_principal"]``."""

    def __init__(self, app: ASGIApp, get_sessions: Callable[[], Callable[[], Session] | None]):
        self.app, self.get_sessions = app, get_sessions

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        h = Headers(scope=scope)
        try:
            scope["dtuca_principal"] = await run_in_threadpool(
                authenticate, self.get_sessions(), h.get("authorization"), public_origin()
            )
        except ToolError as e:
            headers = {"Cache-Control": "no-store", **getattr(e, "headers", {})}
            await JSONResponse(e.body(), e.status, headers)(scope, receive, send)
            return
        await self.app(scope, receive, send)


# --- admin: users and tokens (``python -m dtuca.pipeline users|tokens``) --------------------


def create_user(session: Session, display_name: str, programme_code: str | None = None) -> AppUser:
    """A user without a sign-in identity (``idp_subject`` NULL), for tokens until web sign-in."""
    user = AppUser(
        display_name=display_name.strip()[:80] or "anonymous", programme_code=programme_code
    )
    session.add(user)
    session.flush()
    return user


def create_token(
    session: Session, user_id: UUID, name: str, scopes: list[str]
) -> tuple[PersonalToken, str]:
    """The stored row and the plain token, which exists nowhere else: show it once."""
    if not scopes or not set(scopes) <= set(SCOPES):
        raise ValueError(f"scopes must be a non-empty subset of {', '.join(SCOPES)}")
    token = PREFIX + secrets.token_urlsafe(32)  # 256 bits
    row = PersonalToken(
        user_id=user_id, name=name.strip()[:80] or "token", hash=hash_token(token), scopes=scopes
    )
    session.add(row)
    session.flush()
    return row, token


def revoke_token(session: Session, token_id: UUID, user_id: UUID | None = None) -> bool:
    """True when this call revoked it (False: unknown, already revoked, or not ``user_id``'s)."""
    q = update(PersonalToken).where(
        PersonalToken.id == token_id, PersonalToken.revoked_at.is_(None)
    )
    if user_id is not None:
        q = q.where(PersonalToken.user_id == user_id)
    return bool(session.execute(q.values(revoked_at=func.now())).rowcount)  # type: ignore[attr-defined]
