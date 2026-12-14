"""REST and OpenAI entry points generated from the tool registry (AGT-05, §5).

Read tools that take only course parameters become ``GET /api/v1/{name}``: query parameters,
arrays as repeated parameters, the fields of a nested model (``filter``) flattened to the top
level. They are CDN-cacheable (§4.6). Everything else is ``POST /api/v1/{name}`` with the input
model as JSON body. The sign-in tools (``auth="user"``) run here for a signed-in browser only
(``web_auth.current_web_user``: the session cookie, CSRF-checked, ``CallerKind.WEB_SESSION``);
personal and OAuth tokens are ``/mcp`` only (AGT-07), so without a session they answer 401. The
web-only tools (``auth="web"``: personal tokens) are served here and nowhere else.
``GET /v1/tools`` lists the public tools as OpenAI function definitions.
"""

import hashlib
import inspect
from importlib.metadata import version
from typing import Annotated, Any
from uuid import UUID

from fastapi import Body, Depends, FastAPI, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, create_model

from dtuca.api.clientip import client_ip
from dtuca.api.web_auth import current_web_user, with_web_user
from dtuca.catalogue.curricula import fingerprint
from dtuca.tools.registry import (
    REGISTRY,
    CallerKind,
    ErrorBody,
    Registry,
    ToolCtx,
    ToolDef,
    invoke,
    openai_tools,
    require_snapshot,
    validate_input,
)

CACHE_CONTROL = "public, s-maxage=300, stale-while-revalidate=86400"
NO_STORE = {"Cache-Control": "no-store"}


def flatten(
    model: type[BaseModel], skip: tuple[str, ...] = ()
) -> tuple[type[BaseModel], dict[str, list[str]]]:
    """Query-parameter model of ``model``: fields of nested models are inlined; ``skip`` fields
    are left out.

    Returns it with ``{nested field name: [inlined field names]}`` so ``nest`` can undo it.
    """
    fields: dict[str, Any] = {}
    groups: dict[str, list[str]] = {}
    for name, f in model.model_fields.items():
        if name in skip:
            continue
        inner = f.annotation
        if isinstance(inner, type) and issubclass(inner, BaseModel):
            groups[name] = list(inner.model_fields)
            for sub, sf in inner.model_fields.items():
                if sub in fields or sub in model.model_fields:
                    raise ValueError(f"{model.__name__}: {sub!r} exists at two levels")
                fields[sub] = (sf.annotation, sf)
        else:
            fields[name] = (f.annotation, f)
    flat = create_model(f"{model.__name__}Query", __config__=ConfigDict(extra="forbid"), **fields)
    return flat, groups


def nest(flat: dict[str, Any], groups: dict[str, list[str]]) -> dict[str, Any]:
    out = {k: v for k, v in flat.items() if not any(k in g for g in groups.values())}
    for name, members in groups.items():
        if given := {k: flat[k] for k in members if k in flat}:
            out[name] = given
    return out


def _etag_matches(header: str | None, etag: str) -> bool:
    if not header:
        return False
    wanted = etag.removeprefix("W/")
    return any(t.strip().removeprefix("W/") in ("*", wanted) for t in header.split(","))


def _context(request: Request) -> ToolCtx:
    holder = request.app.state.snapshots
    snap = require_snapshot(holder.snapshot if holder else None)
    return ToolCtx(
        CallerKind.ANONYMOUS,
        frozenset(),
        snap,
        sessions=request.app.state.sessions,
        client_ip=client_ip(request),
        source="web",
    )


def _signature(**params: Any) -> inspect.Signature:
    return inspect.Signature(
        [
            inspect.Parameter(n, inspect.Parameter.POSITIONAL_OR_KEYWORD, annotation=a)
            for n, a in params.items()
        ]
    )


def _get_route(defn: ToolDef) -> Any:
    flat, groups = flatten(defn.input_model, defn.post_fields)

    # A response changes with the release or with the tool's published shape (or, for
    # get_curriculum, the rule files, which change on deploy); the path and query are in the tag
    # too so it stays correct where a tag is shared across URLs.
    shape = (
        f"{version('dtuca')}|{fingerprint()}|{defn.input_schema()}|{defn.output_schema()}|"
        f"{defn.description}"
    )

    async def endpoint(request: Request, params: BaseModel) -> Response:
        ctx = _context(request)
        query = sorted(request.query_params.multi_items())
        digest = hashlib.blake2s(f"{shape}|{request.url.path}|{query}".encode(), digest_size=8)
        etag = f'W/"{ctx.snapshot.release_id}-{digest.hexdigest()}"'
        headers = {"Cache-Control": CACHE_CONTROL, "ETag": etag, "Cache-Tag": "release"}
        if _etag_matches(request.headers.get("if-none-match"), etag):
            return Response(status_code=304, headers=headers)  # the handler is not run
        inp = validate_input(defn, nest(params.model_dump(exclude_unset=True), groups))
        return JSONResponse(await invoke(defn, ctx, inp), headers=headers)

    endpoint.__signature__ = _signature(  # type: ignore[attr-defined]
        request=Request, params=Annotated[flat, Query()]
    )
    return endpoint


def _post_route(defn: ToolDef) -> Any:
    if defn.auth != "public":
        # The session dependency comes before the body, so a 401 comes before validation.
        async def signed_in(request: Request, user_id: UUID, body: BaseModel) -> Response:
            auth_time = getattr(request.state, "auth_time", None)
            ctx = with_web_user(_context(request), user_id, auth_time)
            return JSONResponse(await invoke(defn, ctx, body), headers=NO_STORE)

        signed_in.__signature__ = _signature(  # type: ignore[attr-defined]
            request=Request,
            user_id=Annotated[UUID, Depends(current_web_user)],
            body=Annotated[defn.input_model, Body()],
        )
        return signed_in

    async def endpoint(request: Request, body: BaseModel) -> Response:
        return JSONResponse(await invoke(defn, _context(request), body), headers=NO_STORE)

    endpoint.__signature__ = _signature(  # type: ignore[attr-defined]
        request=Request, body=Annotated[defn.input_model, Body()]
    )
    return endpoint


def mount_rest(app: FastAPI, registry: Registry = REGISTRY) -> None:
    errors: dict[int | str, dict[str, Any]] = {
        s: {"model": ErrorBody, "description": d}
        for s, d in {
            404: "Not found",
            422: "Invalid input",
            429: "Too many calls from this address (see Retry-After)",
            503: "Catalogue not loaded yet",
        }.items()
    }
    for defn in registry.tools.values():
        extra: dict[int | str, dict[str, Any]] = (
            {
                401: {"model": ErrorBody, "description": "Not signed in on the web (or /mcp)"},
                403: {"model": ErrorBody, "description": "Cross-site request refused (CSRF)"},
            }
            if defn.auth != "public"
            else {}
        )
        app.add_api_route(
            f"/api/v1/{defn.name}",
            _get_route(defn) if defn.http == "GET" else _post_route(defn),
            methods=[defn.http],
            operation_id=defn.name,
            summary=defn.name,
            description=defn.description,
            tags=["tools"],
            response_model=None,
            responses={
                200: {"model": defn.output_model, "description": "Tool output"},
                **errors,
                **extra,
            },
        )
        if defn.post_fields:  # same path: a call with a plan cannot be a GET
            app.add_api_route(
                f"/api/v1/{defn.name}",
                _post_route(defn),
                methods=["POST"],
                operation_id=f"{defn.name}_post",
                summary=f"{defn.name} (with a plan)",
                description=f"{defn.description}\n\nThis POST also takes "
                f"{', '.join(defn.post_fields)}.",
                tags=["tools"],
                response_model=None,
                responses={
                    200: {"model": defn.output_model, "description": "Tool output"},
                    **errors,
                    401: {
                        "model": ErrorBody,
                        "description": "plan_id needs a signed-in caller (/mcp only)",
                    },
                },
            )

    @app.get("/v1/tools", include_in_schema=False)
    async def list_tools(response: Response) -> list[dict[str, Any]]:
        response.headers["X-Calls-To"] = "/api/v1/{name}"  # a bare list stays a drop-in `tools=`
        return openai_tools(registry)
