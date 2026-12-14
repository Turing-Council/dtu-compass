import logging
import os
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Protocol

from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.routing import Route

import dtuca.tools  # noqa: F401  (registers the tools)
from dtuca import auth
from dtuca.api import account, assistant, clientip, observability, web_auth
from dtuca.api.limits import BodyLimit
from dtuca.api.mcp import McpEndpoint, security_from_env
from dtuca.api.rest import NO_STORE, mount_rest
from dtuca.catalogue.curricula import load_curricula
from dtuca.catalogue.snapshot import Snapshot, SnapshotHolder
from dtuca.db.session import database_url
from dtuca.tools import feedback, ratelimit
from dtuca.tools.registry import REGISTRY, Registry, ToolError


class SnapshotSource(Protocol):
    """Anything with the current snapshot: ``SnapshotHolder``, or a fixed one in tests."""

    snapshot: Snapshot | None


def _error(
    status_code: int, code: str, message: str, fix: str, headers: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse(
        {"code": code, "message": message, "fix": fix},
        status_code=status_code,
        headers={**NO_STORE, **(headers or {})},
    )


def configure_logging() -> None:
    """Our own INFO lines (the approval audit, startup notes) to stderr. Only the ``dtuca`` logger
    gets a handler: uvicorn keeps its own loggers, so nothing is printed twice. httpx stays at
    WARNING: its INFO line per request would flood the log and carry URLs."""
    log = logging.getLogger("dtuca")
    log.setLevel(logging.INFO)
    if not any(getattr(h, "dtuca", False) for h in log.handlers):  # create_app runs per test
        h = logging.StreamHandler()
        h.dtuca = True  # type: ignore[attr-defined]
        h.setFormatter(logging.Formatter("%(levelname)s:%(name)s: %(message)s"))
        log.addHandler(h)
    logging.getLogger("httpx").setLevel(logging.WARNING)


def create_app(
    snapshots: SnapshotSource | None = None,
    registry: Registry = REGISTRY,
    mcp_security: TransportSecuritySettings | None = None,
    sessions: Callable[[], Session] | None = None,
) -> FastAPI:
    """``snapshots``: where the catalogue comes from; default is a ``SnapshotHolder`` on
    ``DATABASE_URL`` (none without it: the tools answer 503 and ``/readyz`` says not ready).
    ``sessions``: database sessions for the tools that keep data (templates, feedback); default
    is a pool on ``DATABASE_URL`` (none without it: those tools answer 503).
    ``mcp_security``: default from ``MCP_ALLOWED_HOSTS`` / ``MCP_ALLOWED_ORIGINS``."""
    configure_logging()
    security = mcp_security or security_from_env()

    def endpoint(*, signed_in: bool) -> McpEndpoint:
        return McpEndpoint(
            registry,
            lambda: s.snapshot if (s := app.state.snapshots) else None,
            security,
            lambda: app.state.sessions,
            signed_in=signed_in,
        )

    mcp, mcp_signed_in = endpoint(signed_in=False), endpoint(signed_in=True)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        clientip.check_env()  # a bad CIDR or limit stops the server here, not every request
        feedback.check_env()
        ratelimit.check_env()
        auth.check_env()
        web_auth.check_env()
        assistant.check_env()
        load_curricula()  # a malformed rule file stops the server here, not a request
        owned = None
        if snapshots is None and os.environ.get("DATABASE_URL"):
            owned = SnapshotHolder.from_env()
        app.state.snapshots = snapshots if owned is None else owned
        engine = None
        if sessions is None and os.environ.get("DATABASE_URL"):
            engine = create_engine(
                database_url(), pool_pre_ping=True, connect_args={"connect_timeout": 5}
            )
            app.state.sessions = sessionmaker(engine, expire_on_commit=False)
        if owned:
            await owned.start()  # loads in the background; /readyz is 503 until it has
        # The mounted MCP app has no lifespan of its own; its session manager runs here.
        async with mcp.manager.run(), mcp_signed_in.manager.run():
            yield
        if owned:
            await owned.stop()
        if engine:
            engine.dispose()

    app = FastAPI(title="DTU Compass", lifespan=lifespan)
    app.add_middleware(BodyLimit)
    app.state.snapshots = snapshots
    app.state.sessions = sessions

    @app.exception_handler(ToolError)
    async def tool_error(request: Request, e: ToolError) -> JSONResponse:
        return JSONResponse(e.body(), status_code=e.status, headers={**NO_STORE, **e.headers})

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, e: RequestValidationError) -> JSONResponse:
        problems = "; ".join(
            f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}" for err in e.errors()
        )
        return _error(
            422,
            "invalid_input",
            problems,
            "Correct the named fields and call again; GET /v1/tools lists every tool's schema.",
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, e: StarletteHTTPException) -> JSONResponse:
        return _error(
            e.status_code,
            "not_found" if e.status_code == 404 else "http_error",
            str(e.detail),
            "See /openapi.json for the endpoints, or GET /v1/tools for the tool list.",
            dict(e.headers or {}),
        )

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/readyz")
    async def readyz(request: Request, response: Response) -> dict[str, object]:
        holder: SnapshotSource | None = request.app.state.snapshots
        snap = holder.snapshot if holder else None
        if snap is None:
            response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
            return {"ready": False, "release_id": None}
        return {
            "ready": True,
            "release_id": snap.release_id,
            "data_as_of": snap.data_as_of.model_dump(mode="json"),
        }

    @app.get("/.well-known/oauth-protected-resource", include_in_schema=False)
    @app.get("/.well-known/oauth-protected-resource/mcp", include_in_schema=False)
    async def protected_resource() -> JSONResponse:
        """RFC 9728 metadata for ``/mcp``; names the council issuer when ``OIDC_ISSUER`` is set
        (dtuca.auth). Cached only when ``PUBLIC_API_URL`` is configured: the development fallback
        is not canonical."""
        cache = {"Cache-Control": "public, max-age=300"} if auth.configured_origin() else NO_STORE
        return JSONResponse(auth.resource_metadata(auth.public_origin()), headers=cache)

    mount_rest(app, registry)
    if web_auth.enabled():  # off: none of /api/auth/* exists
        app.include_router(web_auth.router)
    app.include_router(assistant.router)
    app.include_router(account.router)
    # POST only: stateless JSON mode never streams, so GET gets 405 instead of an open SSE stream.
    app.router.routes.append(Route("/mcp/public", mcp.asgi, methods=["POST"]))
    app.router.routes.append(Route("/mcp", mcp_signed_in.asgi, methods=["POST"]))
    return app


observability.init()  # before create_app(): the FastAPI integration must exist first
app = create_app()
