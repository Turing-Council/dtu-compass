"""Web sign-in against the council Keycloak with server-side sessions (#87, ACC-02, SEC-05, SEC-07;
ADR-010; 02-architecture §7).

The api is the backend-for-frontend: ``/api/auth/*`` lives here because ``web_session`` is in the
api's database and Traefik already routes ``/api/`` on the site's host to the api (in development
``web/proxy.ts`` forwards ``/api/auth/`` to ``API_URL``), so the cookie is first-party on
``SITE_URL``. The browser never sees a council token.

- **Off by default.** ``AUTH_ENABLED`` unset (anything but ``true``/``1``/``yes``): none of these
  routes exist, and the REST routes of the sign-in tools answer 401 exactly as before.
- **Sign-in** (``GET /api/auth/login?return_to=/path[&reauth=1]``): authorization code +
  PKCE S256 with ``state`` and ``nonce`` for the confidential client ``OIDC_WEB_CLIENT_ID`` (default
  ``dtu-compass-web``), redirect URI ``{SITE_URL}/api/auth/callback``, endpoints from the
  issuer's discovery document (cached an hour; a failed fetch is retried after 30 s at the
  earliest). State, nonce, verifier and ``return_to`` (a local path of at most 512 characters)
  ride in a Fernet-encrypted, 30-minute ``login`` cookie bound to this browser (registering at
  Keycloak includes verifying the email, which takes a while). ``login`` and
  ``callback`` count against the per-client limit (``API_RATE_LIMIT_PER_MINUTE``, SEC-03).
  ``reauth=1`` adds ``prompt=login`` and ``max_age=0``: Keycloak asks for the credentials again
  even inside its own SSO session. The approvals page sends the user here when approving needs a
  recent sign-in (AGT-08, ``dtuca.tools.approvals``).
- **Callback**: ``state`` must match the cookie, ``iss`` must be the issuer (RFC 9207, against
  mix-up), and the cookie is cleared on every outcome, so a replayed callback has no state to
  match (and Keycloak refuses a used code). A missing, expired or foreign ``login`` cookie (the
  link took too long, or the email verification link opened in another browser) restarts the
  sign-in once instead (303 to ``/login?retry=1``; Keycloak's session usually finishes it at
  once), without redeeming the code. The restarted attempt's ``state`` ends in ``.retry``, so a
  second failure (cookies blocked) shows the error page instead of looping. A browser sees every
  failure of ``login`` and ``callback`` as a small HTML page (English and Danish, a "Try again"
  link), never JSON. The ID token is checked by ``auth.OidcVerifier``
  (signature, ``iss``, ``aud`` = the client, ``exp``, ``typ`` ``ID``) plus ``nonce`` and ``azp``;
  the access token must have ``aud`` ``dtu-compass-api``, ``azp`` this client and the same
  ``sub``. This is the only place an ``app_user`` is created (``idp_subject = sub``, display
  name the ``given_name`` or ``name`` claim, else "anonymous"). Of the tokens only the refresh
  token is kept, encrypted, to end the Keycloak session at sign-out (PRIV-02), and the ID token's
  ``auth_time`` (when Keycloak last authenticated the user) goes on the session. A deleted account
  has no row left (``dtuca.api.account``), so signing in again here makes a fresh, empty one;
  ``/mcp`` never does (ADR-010 and its 02/12/2026 amendment).
- **Session**: a new random id (256 bits) on every sign-in, any session the browser had is
  deleted (rotation). The cookie ``__Host-dtuca_session`` (``HttpOnly; Secure; SameSite=Lax;
  Path=/``) holds the id; ``web_session`` stores only its SHA-256, and the refresh token
  Fernet-encrypted with ``SESSION_ENCRYPTION_KEY`` (``cryptography``'s Fernet: AES-128-CBC with
  HMAC-SHA256, random IV, authenticated, so a tampered or foreign value fails to decrypt; no
  nonce handling to get wrong). A comma-separated list rotates keys (``MultiFernet``: the first
  encrypts, all decrypt). Idle timeout 30 minutes and absolute 12 hours (ASVS 4.0 3.3.2, level
  2, SEC-07); only same-origin requests count as activity, and expired rows are swept at sign-in,
  sign-out and whenever a stale cookie comes in. Over plain ``http://`` (development only) the
  cookie degrades to ``dtuca_session`` without ``Secure``, because browsers refuse ``__Host-``
  without it.
- **CSRF** on every state-changing request made with the cookie: ``Sec-Fetch-Site`` must be
  ``same-origin``, or, from browsers that do not send it, ``Origin`` must be ``SITE_URL``.
  Neither header: refused. ``SameSite=Lax`` alone is not enough: the other council apps on
  sibling ``*.turingcouncil.com`` hosts are same-site. No token plumbing in the web client.
- **Sign-out** (``POST /api/auth/logout``): deletes the session, then ends the Keycloak session
  server-side (the refresh token and the client's credentials to ``end_session_endpoint``, best
  effort: Keycloak down still signs out here) and answers ``{"redirect_to": "{SITE_URL}/"}``.
- ``GET /api/auth/me`` is the "who am I" of the header control, with ``account_url`` (Keycloak's
  account console, where the council account and agent consents are managed) and ``assistant``
  (whether the built-in assistant is configured: the web shows its panel to a signed-in user).
  ``current_web_user`` is the dependency of every REST route that needs a signed-in browser.
  ``/mcp`` never reads cookies.
- The refresh token is never used to refresh: a session lives by its own idle and absolute limits.
"""

import base64
import hashlib
import hmac
import json
import logging
import math
import os
import secrets
import time
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

import httpx
from cryptography.fernet import Fernet, MultiFernet
from cryptography.fernet import InvalidToken as BadCiphertext
from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from dtuca import auth
from dtuca.api.clientip import ConfigError, client_ip
from dtuca.db.models import AppUser, WebSession
from dtuca.tools import ratelimit
from dtuca.tools.plans import site_url
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError

log = logging.getLogger(__name__)

IDLE = timedelta(minutes=30)  # ASVS 4.0 3.3.2 level 2
ABSOLUTE = timedelta(hours=12)
_SEEN_EVERY = timedelta(minutes=1)  # last_seen_at is written at most once a minute
LOGIN_TTL = 1800  # seconds from /login to /callback: registration includes verifying the email
_RETRY = ".retry"  # state suffix of a restarted sign-in (token_urlsafe never contains a ".")
DEFAULT_CLIENT_ID = "dtu-compass-web"
MAX_RETURN_TO = 512
_DISCOVERY_TTL = 3600.0  # seconds; endpoints practically never move
_DISCOVERY_RETRY = 30.0  # after a failed fetch: unauthenticated /login must not hammer Keycloak
_discovered: dict[str, tuple[float, dict[str, Any] | None]] = {}  # issuer -> (when, doc or None)
_SAFE = frozenset({"GET", "HEAD", "OPTIONS"})
NO_STORE = {"Cache-Control": "no-store"}


def enabled(env: Mapping[str, str] = os.environ) -> bool:
    return env.get("AUTH_ENABLED", "").strip().lower() in {"1", "true", "yes"}


def check_env(env: Mapping[str, str] = os.environ) -> None:
    """Startup check: with ``AUTH_ENABLED`` the issuer, client secret and a valid key are
    required (no defaults, SEC-04), and ``SITE_URL`` is https outside development."""
    if not enabled(env):
        return
    needed = ("OIDC_ISSUER", "OIDC_WEB_CLIENT_SECRET", "SESSION_ENCRYPTION_KEY", "DATABASE_URL")
    if missing := [n for n in needed if not env.get(n, "").strip()]:
        raise ConfigError(f"AUTH_ENABLED needs {', '.join(missing)} (docs/runbook.md)")
    try:
        _fernet(env)
    except ValueError:
        raise ConfigError(
            "SESSION_ENCRYPTION_KEY must be Fernet keys, comma-separated, newest first: python -c "
            "'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'"
        ) from None
    dev = env.get("APP_ENV", "development") == "development"
    if not dev and not env.get("SITE_URL", "").startswith("https://"):
        raise ConfigError("AUTH_ENABLED needs an https:// SITE_URL outside development")
    log.info("AUTH_ENABLED: web sign-in is on")


def client_id() -> str:
    return os.environ.get("OIDC_WEB_CLIENT_ID", "").strip() or DEFAULT_CLIENT_ID


def _fernet(env: Mapping[str, str] = os.environ) -> MultiFernet:
    """The first key encrypts; every key decrypts, so rotation keeps sign-ins in flight working."""
    return MultiFernet([Fernet(k.strip()) for k in env["SESSION_ENCRYPTION_KEY"].split(",")])


def _redirect_uri() -> str:
    return f"{site_url()}/api/auth/callback"


def _secure() -> bool:
    return site_url().startswith("https://")


def cookie_name(kind: str) -> str:
    return f"__Host-dtuca_{kind}" if _secure() else f"dtuca_{kind}"


def _set_cookie(resp: Response, kind: str, value: str, max_age: int) -> None:
    resp.set_cookie(
        cookie_name(kind),
        value,
        max_age=max_age,
        path="/",
        secure=_secure(),
        httponly=True,
        samesite="lax",
    )


def _clear_cookie(resp: Response, kind: str) -> None:
    resp.delete_cookie(cookie_name(kind), path="/", secure=_secure(), httponly=True, samesite="lax")


def _local(path: str) -> str:
    """``path`` if it stays on this site, else ``/`` (no open redirect)."""
    ok = (
        len(path) <= MAX_RETURN_TO
        and path.startswith("/")
        and not path.startswith(("//", "/\\"))
        and path.isprintable()  # no CR/LF or other control characters into Location
    )
    return path if ok else "/"


def _discovery() -> dict[str, Any]:
    """The issuer's endpoints, cached; 503 while the issuer cannot be reached."""
    issuer = str(auth.oidc_issuer())
    now = time.monotonic()
    at, cached = _discovered.get(issuer, (-math.inf, None))
    if now - at < (_DISCOVERY_TTL if cached else _DISCOVERY_RETRY):
        if cached is None:
            raise auth._unavailable()
        return cached
    try:
        deadline = time.monotonic() + auth._FETCH_DEADLINE
        meta = auth._get_json(f"{issuer}/.well-known/openid-configuration", deadline)
        if meta.get("issuer") != issuer:
            raise ValueError("discovery document does not match OIDC_ISSUER")
        for k in ("authorization_endpoint", "token_endpoint", "end_session_endpoint"):
            if not isinstance(meta.get(k), str):
                raise ValueError(f"no {k}")
    except (httpx.HTTPError, ValueError) as e:
        log.warning("OIDC discovery for web sign-in failed: %s", type(e).__name__)
        _discovered[issuer] = (now, None)
        raise auth._unavailable() from None
    _discovered[issuer] = (now, meta)
    return meta


def _rate_limit(request: Request) -> None:
    """The per-client limit of the tools (SEC-03) on the unauthenticated sign-in routes."""
    if wait := ratelimit.retry_after(client_ip(request), 1):
        err = ToolError(
            "rate_limited",
            "Too many calls from this address.",
            f"Wait {wait} seconds and retry.",
            status=429,
            extra={"retry_after_seconds": wait},
        )
        err.headers = {"Retry-After": str(wait)}
        raise err


def _same(a: str, b: str) -> bool:
    """Constant-time equality of two strings, whatever characters they hold."""
    return hmac.compare_digest(a.encode(), b.encode())


def _failed(reason: str) -> ToolError:
    log.warning("web sign-in refused: %s", reason)  # a reason keyword, never a token
    return ToolError(
        "sign_in_failed",
        "The sign-in could not be completed.",
        "Start again from the Sign in link; it expires after 30 minutes.",
        status=400,
    )


_FAILED_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign-in failed - DTU Compass</title>
<style>body{background:#030F4F;color:#fff;font:1.05rem/1.5 system-ui,sans-serif;
max-width:34rem;margin:12vh auto;padding:0 1rem}a{color:#fff;font-weight:600}</style>
</head><body>
<h1>The sign-in could not be completed</h1>
<p>Please try again. If it keeps failing, check that your browser allows cookies for this site.</p>
<div lang="da"><h2>Log ind kunne ikke gennemføres</h2>
<p>Prøv igen. Hvis det bliver ved med at fejle, så tjek at din browser tillader cookies for
dette websted.</p></div>
<p><a href="/api/auth/login">Try again</a> · <a href="/api/auth/login" lang="da">Prøv igen</a></p>
</body></html>
"""
_PAGE_CSP = (
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; "
    "frame-ancestors 'none'"
)


def _failed_page(e: ToolError) -> HTMLResponse:
    """What a browser sees when sign-in fails: no codes or tokens, and a way to try again."""
    headers = {
        **NO_STORE,
        "Content-Security-Policy": _PAGE_CSP,
        "X-Content-Type-Options": "nosniff",
        **e.headers,
    }
    return HTMLResponse(_FAILED_PAGE, e.status, headers=headers)


def _sessions(request: Request) -> Callable[[], Session]:
    sessions: Callable[[], Session] | None = request.app.state.sessions
    if sessions is None:
        raise ToolError(
            "db_unavailable",
            "Sign-in needs the database, which this server is not connected to.",
            "Retry later.",
            status=503,
        )
    return sessions


# --- sessions ------------------------------------------------------------------------------


def _sweep(s: Session) -> None:
    """Delete expired sessions (no cron needed)."""
    s.execute(
        delete(WebSession).where(
            or_(WebSession.expires_at < func.now(), WebSession.last_seen_at < func.now() - IDLE)
        )
    )


def _lookup(request: Request, touch: bool) -> tuple[UUID, str, datetime | None] | None:
    """(user id, display name, auth time) of the request's live session, if any. ``touch``: count
    the request as activity (only same-origin ones: a sibling site's ``<img>`` must not keep a
    session alive)."""
    token = request.cookies.get(cookie_name("session"))
    if not token or len(token) > auth.MAX_TOKEN_CHARS:
        return None
    with _sessions(request)() as s, s.begin():
        row = s.execute(
            select(WebSession.id, AppUser.id, AppUser.display_name, WebSession.auth_time)
            .join(AppUser, AppUser.id == WebSession.user_id)
            .where(
                WebSession.token_hash == auth.hash_token(token),
                WebSession.expires_at > func.now(),
                WebSession.last_seen_at > func.now() - IDLE,
            )
        ).first()
        if row is None:
            _sweep(s)  # a stale cookie: its row (and any other dead one) goes now
            return None
        if touch:
            s.execute(
                update(WebSession)
                .where(WebSession.id == row[0], WebSession.last_seen_at < func.now() - _SEEN_EVERY)
                .values(last_seen_at=func.now())
            )
        return row[1], row[2], row[3]


def _same_origin(request: Request) -> bool:
    fetch_site = request.headers.get("sec-fetch-site")
    if fetch_site is not None:
        return fetch_site == "same-origin"
    return request.headers.get("origin") == site_url()  # browsers without Fetch Metadata


def check_same_origin(request: Request) -> None:
    """CSRF (SEC-07): a state-changing request must come from a page of this site."""
    if request.method not in _SAFE and not _same_origin(request):
        log.info("web request refused: cross-site")
        raise ToolError(
            "cross_site_request",
            "This request did not come from a DTU Compass page.",
            "Reload the page and try again.",
            status=403,
        )


def current_web_user(request: Request) -> UUID:
    """FastAPI dependency: the signed-in browser's user id, else 401 (403 for a cross-site
    write). Without ``AUTH_ENABLED`` nobody is signed in. Leaves the session's ``auth_time`` on
    ``request.state`` for ``with_web_user``."""
    if not enabled():
        raise auth.AuthError(
            "sign_in_tool_not_on_rest",
            "This needs a signed-in user: over REST that is web sign-in, which this server does "
            "not offer.",
            "Call it over MCP at /mcp with `Authorization: Bearer dtuca_pat_...`.",
            401,
            "Bearer",  # no resource_metadata: that document describes /mcp, not this API
        )
    check_same_origin(request)  # before the session is even looked at
    found = _lookup(request, touch=_same_origin(request))
    if found is None:
        raise auth.AuthError(
            "auth_required",
            "You are not signed in, or your session expired.",
            f"Sign in at {site_url()} and try again.",
            401,
            "Bearer",
        )
    request.state.auth_time = found[2]
    return found[0]


def with_web_user(ctx: ToolCtx, user_id: UUID, auth_time: datetime | None = None) -> ToolCtx:
    """``ctx`` for a call by a signed-in browser: all plan scopes, audited as ``web``."""
    return replace(
        ctx,
        caller=CallerKind.WEB_SESSION,
        scopes=frozenset(auth.SCOPES),
        user_id=user_id,
        client_id=None,
        actor_kind="web",
        auth_time=auth_time,
    )


# --- routes --------------------------------------------------------------------------------

router = APIRouter(prefix="/api/auth", include_in_schema=False)


@router.get("/login")
def login(
    request: Request, return_to: str = "/", reauth: bool = False, retry: bool = False
) -> Response:
    try:
        _rate_limit(request)
        meta = _discovery()
    except ToolError as e:
        return _failed_page(e)
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    if retry:  # Keycloak echoes the state: the callback knows this attempt was a restart
        state += _RETRY
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=")
    query = urlencode(
        {
            "response_type": "code",
            "client_id": client_id(),
            "redirect_uri": _redirect_uri(),
            "scope": "openid",
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge.decode(),
            "code_challenge_method": "S256",
        }
        # both: prompt=login asks again, max_age makes auth_time a required ID token claim
        | ({"prompt": "login", "max_age": "0"} if reauth else {})
    )
    resp = RedirectResponse(f"{meta['authorization_endpoint']}?{query}", 302, headers=NO_STORE)
    pending = {"s": state, "n": nonce, "v": verifier, "r": _local(return_to)}
    _set_cookie(resp, "login", _fernet().encrypt(json.dumps(pending).encode()).decode(), LOGIN_TTL)
    return resp


def _exchange(endpoint: str, code: str, verifier: str) -> dict[str, Any]:
    try:
        r = httpx.post(
            endpoint,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": _redirect_uri(),
                "code_verifier": verifier,
            },
            auth=(client_id(), os.environ["OIDC_WEB_CLIENT_SECRET"].strip()),
            timeout=5.0,
            follow_redirects=False,
        )
        if r.status_code >= 500:
            raise httpx.HTTPStatusError("issuer error", request=r.request, response=r)
    except httpx.HTTPError:
        raise auth._unavailable() from None
    try:
        body = r.json() if r.status_code == 200 else None
    except ValueError:  # a 200 that is not JSON
        body = None
    if not isinstance(body, dict):
        raise _failed(f"token endpoint {r.status_code}")
    return body


def _user_for(s: Session, claims: dict[str, Any]) -> UUID:
    """The user of ``sub``, created on first sign-in (or after the account was deleted)."""
    name = str(claims.get("given_name") or claims.get("name") or "").strip()[:80] or "anonymous"
    s.execute(
        insert(AppUser)
        .values(idp_subject=claims["sub"], display_name=name)
        .on_conflict_do_nothing(constraint="uq_app_user_idp_subject")
    )
    uid = s.scalar(select(AppUser.id).where(AppUser.idp_subject == claims["sub"]))
    return UUID(str(uid))


def _auth_time(claims: dict[str, Any]) -> datetime | None:
    """The ID token's ``auth_time``; None (never recent) when it is missing or not a number."""
    at = claims.get("auth_time")
    if isinstance(at, bool) or not isinstance(at, int | float):
        return None
    return datetime.fromtimestamp(at, UTC)


def _complete(request: Request, pending: dict[str, str], code: str) -> Response:
    tokens = _exchange(_discovery()["token_endpoint"], code, pending["v"])
    verifier = auth._verifier(str(auth.oidc_issuer()))
    try:
        id_token, access = str(tokens["id_token"]), str(tokens["access_token"])
        idc = verifier.verify(id_token, client_id(), typ="ID")
        acc = verifier.verify(access, auth.WEB_AUDIENCE)
    except KeyError:
        raise _failed("tokens missing") from None
    except auth.InvalidToken as e:
        raise _failed(f"token {e.reason}") from None
    if not _same(str(idc.get("nonce", "")), str(pending["n"])):
        raise _failed("nonce")
    # azp of both: an MCP client's token that also lists dtu-compass-api in aud is not ours.
    if client_id() != idc["azp"] or client_id() != acc["azp"] or acc["sub"] != idc["sub"]:
        raise _failed("azp/sub")
    refresh = tokens.get("refresh_token")
    token = secrets.token_urlsafe(32)
    f = _fernet()
    with _sessions(request)() as s, s.begin():
        user_id = _user_for(s, idc)
        _sweep(s)
        if old := request.cookies.get(cookie_name("session")):  # rotation
            s.execute(delete(WebSession).where(WebSession.token_hash == auth.hash_token(old)))
        s.add(
            WebSession(
                user_id=user_id,
                token_hash=auth.hash_token(token),
                refresh_token_enc=f.encrypt(refresh.encode()) if isinstance(refresh, str) else None,
                expires_at=func.now() + ABSOLUTE,
                auth_time=_auth_time(idc),
            )
        )
    resp = RedirectResponse(pending["r"], 303, headers=NO_STORE)
    _set_cookie(resp, "session", token, int(ABSOLUTE.total_seconds()))
    return resp


@router.get("/callback")
def callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    iss: str | None = None,
    error: str | None = None,
) -> Response:
    resp: Response
    try:
        _rate_limit(request)
        try:
            raw = request.cookies.get(cookie_name("login"), "")
            pending = json.loads(_fernet().decrypt(raw, ttl=LOGIN_TTL)) if raw else None
        except BadCiphertext, ValueError:
            pending = None
        if not pending or not state or not _same(state, str(pending["s"])):
            if (state or "").endswith(_RETRY):  # restarted once already: cookies blocked?
                raise _failed("state")
            why = "no cookie" if not raw else "expired" if not pending else "mismatch"
            log.warning("web sign-in restarted: %s", why)  # the code is never redeemed
            again = urlencode({"return_to": pending["r"] if pending else "/", "retry": 1})
            resp = RedirectResponse(f"/api/auth/login?{again}", 303, headers=NO_STORE)
        elif iss != auth.oidc_issuer():  # RFC 9207: the response came from our issuer
            raise _failed("iss")
        elif error or not code:  # e.g. cancelled at Keycloak: back where they were, signed out
            resp = RedirectResponse(pending["r"], 303, headers=NO_STORE)
        else:
            resp = _complete(request, pending, code)
    except ToolError as e:
        resp = _failed_page(e)
    _clear_cookie(resp, "login")  # every outcome: a replayed callback finds no state
    return resp


def end_keycloak_session(enc: bytes) -> None:
    """Keycloak's server-side logout of a confidential client, with a stored (encrypted) refresh
    token: no token goes to the browser. Best effort within the fetch deadline; a failure only
    leaves the Keycloak session to expire. Used by sign-out and by account deletion."""
    try:
        refresh_token = _fernet().decrypt(enc).decode()
    except BadCiphertext:  # its key was retired: the local sign-out still happened
        log.info("Keycloak logout skipped: refresh token undecryptable")
        return
    try:
        r = httpx.post(
            _discovery()["end_session_endpoint"],
            data={"refresh_token": refresh_token},
            auth=(client_id(), os.environ["OIDC_WEB_CLIENT_SECRET"].strip()),
            timeout=auth._FETCH_DEADLINE,
            follow_redirects=False,
        )
        if r.status_code >= 300:
            log.info("Keycloak logout answered %s", r.status_code)
    except (ToolError, httpx.HTTPError) as e:
        log.info("Keycloak logout failed: %s", type(e).__name__)


@router.post("/logout")
def logout(request: Request) -> Response:
    check_same_origin(request)
    token = request.cookies.get(cookie_name("session"))
    enc = None
    if token:
        with _sessions(request)() as s, s.begin():
            enc = s.scalar(
                delete(WebSession)
                .where(WebSession.token_hash == auth.hash_token(token))
                .returning(WebSession.refresh_token_enc)
            )
            _sweep(s)
    if enc:
        end_keycloak_session(enc)
    resp = JSONResponse({"redirect_to": f"{site_url()}/"}, headers=NO_STORE)
    _clear_cookie(resp, "session")
    return resp


@router.get("/me")
def me(request: Request) -> JSONResponse:
    found = _lookup(request, touch=_same_origin(request))
    user = {"display_name": found[1]} if found else None
    # Keycloak's account console: the council account and agent consents are managed there (ACC-04).
    console = f"{auth.oidc_issuer()}/account/"
    return JSONResponse(
        {"user": user, "account_url": console, "assistant": _assistant_on()}, headers=NO_STORE
    )


def _assistant_on() -> bool:
    """The assistant is configured (an env read, no I/O); misconfigured counts as off."""
    from dtuca.api import assistant  # here: assistant imports this module (current_web_user)

    try:
        return assistant.load_config() is not None
    except ConfigError:
        return False
