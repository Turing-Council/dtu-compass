"""Authentication of the signed-in tools: personal access tokens (AGT-07, SEC-05, ACC-05).

This is the only place that decides who a caller is. Everything else receives a ``Principal`` in
``ToolCtx`` and checks only scopes and ownership. Kept small on purpose; there is no OAuth server
here (the broker is a separate decision, #79).

- A token is ``dtuca_pat_<43 url-safe characters>``: 256 random bits (``secrets``). Only its SHA-256
  is stored and the plain value is shown once, when it is created. Tokens are scoped
  (``plans:read``, ``plans:write``), revocable, and record ``last_used_at`` (written at most once
  a minute per token).
- Presented as ``Authorization: Bearer <token>`` only, and only on ``/mcp`` (AGT-03, AGT-07: the
  sign-in tools are MCP-only, and a PAT is not a web credential, so the REST routes of those
  tools answer 401 until web sign-in, #79). Cookies are never looked at. A web-session token or an
  OAuth token for the broker would be recognised here later (another prefix); today an unknown
  prefix is simply invalid.
- A token is found by the hash of what the caller sent (an indexed unique lookup, so timing says
  nothing an attacker can use: it depends on a SHA-256 they cannot steer), and the stored and
  computed digests are then compared with ``hmac.compare_digest``.
- Nothing here logs a token, a digest or a header. Failures log a reason keyword only.

``/mcp`` answers a missing or bad token with 401 and ``WWW-Authenticate: Bearer
resource_metadata="<origin>/.well-known/oauth-protected-resource"`` (RFC 9728, MCP authorisation).
The origin is ``PUBLIC_API_URL`` only (never the Host header, never ``SITE_URL``, which is the web
app); outside development (``APP_ENV`` set to anything but ``development``) the api refuses to
start without it (``check_env``). Scope failures are tool results (HTTP 200) not the 403 +
``WWW-Authenticate: error="insufficient_scope"`` of the MCP authorisation spec: the body is read by
the transport after this wrapper, ``tools/list`` already hides what a token may not call, and
scopes of a PAT never change. Revisit when OAuth step-up exists (#79).
``resource_metadata()`` is that document. It names no authorisation server yet (the field is
optional): clients that cannot run an OAuth flow use a personal token. When the broker decision
(#79) lands, ``authorization_servers`` gets filled in from configuration and OAuth access tokens
are validated next to PATs in ``authenticate``.
"""

import hashlib
import hmac
import logging
import os
import secrets
from collections.abc import Callable, Mapping
from dataclasses import dataclass, replace
from datetime import timedelta
from typing import Any
from uuid import UUID

from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from dtuca.api.clientip import ConfigError
from dtuca.db.models import AppUser, PersonalToken
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError

log = logging.getLogger(__name__)

PREFIX = "dtuca_pat_"
SCOPES = ("plans:read", "plans:write")
MAX_TOKEN_CHARS = 128  # anything longer is not ours; refuse it before hashing
METADATA_PATH = "/.well-known/oauth-protected-resource"
_LAST_USED_EVERY = timedelta(minutes=1)


@dataclass(frozen=True, slots=True)
class Principal:
    user_id: UUID
    token_id: UUID
    scopes: frozenset[str]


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


def challenge(origin: str, error: str | None = None) -> str:
    named = f'error="{error}", ' if error else ""  # RFC 6750: no error when no token was sent
    return f'Bearer {named}resource_metadata="{origin}{METADATA_PATH}"'


def resource_metadata(origin: str) -> dict[str, Any]:
    """RFC 9728 protected resource metadata. ``authorization_servers`` is left out until #79."""
    return {
        "resource": f"{origin}/mcp",
        "resource_name": "DTU Compass",
        "scopes_supported": list(SCOPES),
        "bearer_methods_supported": ["header"],
    }


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def authenticate(
    sessions: Callable[[], Session] | None, authorization: str | None, origin: str
) -> Principal:
    """The caller behind an ``Authorization`` header, or ``AuthError`` (401)."""
    if not authorization:
        raise AuthError(
            "auth_required",
            "This needs a personal access token.",
            "Send `Authorization: Bearer dtuca_pat_...`; create a token in the web app or with "
            "the admin CLI.",
            401,
            challenge(origin),
        )
    scheme, _, token = authorization.partition(" ")
    token = token.strip()

    def invalid(reason: str) -> AuthError:
        log.info("token rejected: %s", reason)
        return AuthError(
            "invalid_token",
            "The token is not valid.",
            "Create a new personal access token; it may have been revoked or mistyped.",
            401,
            challenge(origin, "invalid_token"),
        )

    if scheme.lower() != "bearer" or not token.startswith(PREFIX) or len(token) > MAX_TOKEN_CHARS:
        raise invalid("format")
    if sessions is None:
        raise ToolError(
            "db_unavailable",
            "Accounts need the database, which this server is not connected to.",
            "Retry later.",
            status=503,
        )
    digest = hash_token(token)
    with sessions() as s, s.begin():
        row = s.execute(
            select(PersonalToken, AppUser.deleted_at)
            .join(AppUser, AppUser.id == PersonalToken.user_id)
            .where(PersonalToken.hash == digest)
        ).first()
        if row is None or not hmac.compare_digest(row[0].hash, digest):
            raise invalid("unknown")
        pat, deleted_at = row
        if pat.revoked_at is not None or deleted_at is not None:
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
    """``ctx`` for a call made with a personal token: its user, scopes and audit identity."""
    return replace(
        ctx,
        caller=CallerKind.PERSONAL_TOKEN,
        scopes=p.scopes,
        user_id=p.user_id,
        client_id=f"pat:{p.token_id}",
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


def revoke_token(session: Session, token_id: UUID) -> bool:
    """True when this call revoked it (False: unknown, or already revoked)."""
    return bool(
        session.execute(
            update(PersonalToken)
            .where(PersonalToken.id == token_id, PersonalToken.revoked_at.is_(None))
            .values(revoked_at=func.now())
        ).rowcount  # type: ignore[attr-defined]
    )
