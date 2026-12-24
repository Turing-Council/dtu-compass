"""The tool registry: every capability is defined once here (AGT-05, 02-architecture §5).

REST (``dtuca.api.rest``), MCP (``dtuca.api.mcp``) and ``GET /v1/tools`` are generated from
``REGISTRY``; there are no per-tool routes anywhere else.

A tool is a handler ``(ctx: ToolCtx, inp: InModel) -> OutModel``. The two models are read from the
handler's annotations and their JSON Schemas are what every entry point publishes. Missing values
are ``null`` (CAT-11); a section the caller did not ask for is declared with ``section()`` and is
left out of the JSON instead.

Signed-in tools (``auth="user"``) declare ``scopes``; ``invoke`` refuses a caller without a user
or without them and counts every write against a per-user limit kept in Postgres
(``WRITES_PER_SECOND``). Web-only tools (``auth="web"``, 02-architecture §5.3, ADR-013: the
personal-token tools, as a token must never mint tokens) run only for a signed-in browser
(``CallerKind.WEB_SESSION``): ``invoke`` refuses every other caller, and neither ``/mcp`` nor the
assistant's tool list (``openai_tools``) offers them.
Every call is also charged ``ToolDef.cost_for(input)`` against a per-client limit
(``dtuca.tools.ratelimit``, SEC-03), off unless ``API_RATE_LIMIT_PER_MINUTE`` is set. ``cost`` is
the weight: ``search_courses`` 1, or 3 when its input lets it run the embedding model
(``cost_of``), ``recommend_courses`` 3, ``get_courses`` 1 per 10 codes (summary) or per code
(full), so the static weight is the minimum. That is what SEC-03's "a call with ``codes[]`` is never
treated as a cached read" means here; it does not change the §5 REST rule:
``GET /api/v1/get_courses`` stays CDN-cacheable like every course-only read.
"""

import inspect
import typing
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from typing import Any, Literal
from uuid import UUID

from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import text
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import DataAsOf, Snapshot
from dtuca.tools import ratelimit


class CallerKind(StrEnum):
    ANONYMOUS = "anonymous"
    WEB_SESSION = "web_session"
    PERSONAL_TOKEN = "personal_token"  # noqa: S105
    MCP_OAUTH = "mcp_oauth"
    ASSISTANT = "assistant"


@dataclass(frozen=True, slots=True)
class ToolCtx:
    """What a handler may know about the call.

    Catalogue reads use ``snapshot`` only. ``sessions`` is for the tools that keep their own data
    (templates, feedback): open one per call with ``with ctx.db() as s`` (a 503 ``ToolError`` when
    the app runs without a database).
    """

    caller: CallerKind
    scopes: frozenset[str]
    snapshot: Snapshot
    sessions: Callable[[], Session] | None = None
    client_ip: str | None = None  # SEC-03: CDN header, only from CDN ranges; else the peer
    source: Literal["web", "mcp"] = "mcp"  # which entry point (feedback.source)
    # Signed-in calls (``dtuca.auth.with_principal``): who, and what is recorded in plan_version.
    user_id: UUID | None = None
    client_id: str | None = None  # ``pat:<token id>`` or ``oauth:<azp>``
    actor_kind: Literal["web", "assistant", "mcp"] = "mcp"
    auth_time: datetime | None = None  # web session: when the user last authenticated (AGT-08)

    def db(self) -> Session:
        if self.sessions is None:
            raise ToolError(
                "db_unavailable",
                "This tool needs the database, which this server is not connected to.",
                "Retry later; read-only catalogue tools still work.",
                status=503,
            )
        return self.sessions()

    @property
    def data_as_of(self) -> DataAsOf:
        return self.snapshot.data_as_of


class ToolError(Exception):
    """An anticipated failure. Becomes ``{code, message, fix}`` (+ ``extra``) with ``status``."""

    def __init__(
        self,
        code: str,
        message: str,
        fix: str,
        status: int = 400,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code, self.message, self.fix, self.status = code, message, fix, status
        self.extra = extra or {}
        self.headers: dict[str, str] = {}  # extra HTTP response headers (REST only)

    def body(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "fix": self.fix, **self.extra}


def require_snapshot(snapshot: Snapshot | None) -> Snapshot:
    if snapshot is None:
        raise ToolError(
            "not_ready",
            "The catalogue is still loading.",
            "Retry in a few seconds.",
            status=503,
        )
    return snapshot


def section(description: str | None = None) -> Any:
    """Field of an optional part of an output: ``None`` leaves it out of the JSON."""
    return Field(default=None, exclude_if=lambda v: v is None, description=description)


class Suggestion(BaseModel):
    code: str
    title_en: str | None


class NotFound(BaseModel):
    code: str
    reason: Literal["unknown_code", "not_offered_in_year"]
    suggestions: list[Suggestion] = Field(description="Similar codes that exist.")
    available_years: list[str] = Field(
        description="Years the code was offered (not_offered_in_year)."
    )


class ErrorBody(BaseModel):
    """Error JSON of every entry point (AGT-09)."""

    code: str
    message: str
    fix: str
    not_found: list[NotFound] | None = section(
        "get_courses 404 course_not_found: the codes that were unknown."
    )


class Annotations(typing.TypedDict, total=False):
    readOnlyHint: bool
    destructiveHint: bool
    idempotentHint: bool
    openWorldHint: bool


Handler = Callable[[ToolCtx, Any], BaseModel]


@dataclass(frozen=True, slots=True)
class ToolDef:
    name: str
    description: str
    auth: Literal["public", "user", "web"]
    annotations: Annotations
    cost: int
    http: Literal["GET", "POST"]
    scopes: tuple[str, ...]
    input_model: type[BaseModel]
    output_model: type[BaseModel]
    handler: Handler
    cost_of: Callable[[Any], int] | None = None  # input -> weight, when it depends on the call
    # Fields a query string cannot carry (a plan, §5): a GET tool lists them, and REST then adds a
    # POST on the same path (`operation_id` `<name>_post`) that takes the whole input. MCP and
    # /v1/tools publish the whole input as one tool.
    post_fields: tuple[str, ...] = ()

    def cost_for(self, inp: BaseModel) -> int:
        """The rate-limit weight of this call (SEC-03): ``cost``, or what ``cost_of`` says."""
        return self.cost_of(inp) if self.cost_of else self.cost

    def input_schema(self) -> dict[str, Any]:
        return self.input_model.model_json_schema()

    def output_schema(self) -> dict[str, Any]:
        """The published shape of an answer, open for new fields (``open_objects``); the model
        itself stays closed, so the server cannot send an unknown field by accident."""
        schema = self.output_model.model_json_schema(mode="serialization")
        return open_objects(schema)  # type: ignore[no-any-return]

    def strict_input_schema(self) -> dict[str, Any]:
        return strictify(self.input_schema())


@dataclass(slots=True)
class Registry:
    tools: dict[str, ToolDef] = field(default_factory=dict)

    def tool(
        self,
        name: str,
        description: str,
        *,
        auth: Literal["public", "user", "web"] = "public",
        annotations: Annotations | None = None,
        cost: int = 1,
        cost_of: Callable[[Any], int] | None = None,
        http: Literal["GET", "POST"] = "GET",
        scopes: tuple[str, ...] = (),
        post_fields: tuple[str, ...] = (),
    ) -> Callable[[Handler], Handler]:
        def register(fn: Handler) -> Handler:
            if name in self.tools:
                raise ValueError(f"tool {name!r} is registered twice")
            hints = typing.get_type_hints(fn)
            params = [p for p in inspect.signature(fn).parameters if p != "ctx"]
            inp, out = hints[params[0]], hints["return"]
            if not (issubclass(inp, BaseModel) and issubclass(out, BaseModel)):
                raise TypeError(f"{name}: handler needs Pydantic input and output models")
            self.tools[name] = ToolDef(
                name=name,
                description=inspect.cleandoc(description),
                auth=auth,
                annotations=annotations or {"readOnlyHint": True, "openWorldHint": False},
                cost=cost,
                http=http,
                scopes=scopes,
                input_model=inp,
                output_model=out,
                handler=fn,
                cost_of=cost_of,
                post_fields=post_fields,
            )
            return fn

        return register

    def public(self) -> list[ToolDef]:
        return [t for t in self.tools.values() if t.auth == "public"]


REGISTRY = Registry()
tool = REGISTRY.tool


WRITES_PER_SECOND = 5  # SEC-03, per user; a batch of 100 ops is one call


def _count_write(ctx: ToolCtx) -> int:
    """Calls by this user in the current second (this one included), counted in Postgres so
    replicas agree. shortcut: fixed one-second windows, so up to 2x the limit across a boundary.
    An account deleted since the caller was authenticated is a 401 (the KEY SHARE lock waits for
    the deletion, then finds no row, instead of failing the foreign key)."""
    with ctx.db() as s, s.begin():
        bucket = "floor(extract(epoch FROM clock_timestamp()))::bigint"
        n = s.execute(
            text(
                f"INSERT INTO write_rate (user_id, bucket, n) SELECT id, {bucket}, 1 "  # noqa: S608
                "FROM app_user WHERE id = :u FOR KEY SHARE "
                "ON CONFLICT (user_id, bucket) DO UPDATE SET n = write_rate.n + 1 RETURNING n"
            ),
            {"u": ctx.user_id},
        ).scalar()
        if n is None:
            raise ToolError(
                "auth_required", "The account no longer exists.", "Sign in.", status=401
            )
        s.execute(text(f"DELETE FROM write_rate WHERE bucket < {bucket} - 60"))  # noqa: S608
    return int(n)


def missing_scope_fix(caller: CallerKind, missing: list[str]) -> str:
    """How the caller gets ``missing`` (``plans:*``): an OAuth sign-in grants ``compass.plans.*``
    on the consent screen; a personal token is created with the scope."""
    if caller != CallerKind.MCP_OAUTH:
        return f"Create a token with {' and '.join(missing)}."
    oauth = " and ".join(f"compass.{s.replace(':', '.')}" for s in missing)
    return (
        f"Disconnect and reconnect Compass in your agent and grant {oauth} when asked. If the "
        "consent screen does not offer it, tell the DTU Compass team: the sign-in service did not "
        "give your agent that scope."
    )


async def invoke(defn: ToolDef, ctx: ToolCtx, inp: BaseModel) -> dict[str, Any]:
    """Run a handler on an already validated input; returns the JSON-ready output."""
    if wait := ratelimit.retry_after(ctx.client_ip, defn.cost_for(inp)):
        err = ToolError(
            "rate_limited",
            "Too many calls from this address.",
            f"Wait {wait} seconds and retry; fewer free-text searches and smaller batches go "
            "further.",
            status=429,
            extra={"retry_after_seconds": wait},
        )
        err.headers = {"Retry-After": str(wait)}
        raise err
    if defn.auth == "web" and ctx.caller != CallerKind.WEB_SESSION:
        raise ToolError(
            "web_only",
            f"{defn.name} can only be used by the signed-in student in the DTU Compass web app.",
            "Ask the student to open the web app; an agent or token can never do this.",
            status=403,
        )
    if defn.auth != "public":
        if ctx.user_id is None:
            raise ToolError(
                "auth_required",
                f"{defn.name} needs a signed-in user.",
                "Connect to /mcp with DTU Compass sign-in (OAuth) or a personal access token "
                "(`Authorization: Bearer dtuca_pat_...`).",
                status=401,
            )
        if missing := sorted(set(defn.scopes) - ctx.scopes):
            raise ToolError(
                "insufficient_scope",
                f"{defn.name} needs the scope {', '.join(missing)}, which this token lacks.",
                missing_scope_fix(ctx.caller, missing),
                status=403,
            )
        if not defn.annotations.get("readOnlyHint", True):
            if await run_in_threadpool(_count_write, ctx) > WRITES_PER_SECOND:
                raise ToolError(
                    "rate_limited",
                    f"More than {WRITES_PER_SECOND} writes a second.",
                    "Batch your changes into one edit_plan call (up to 100 ops) and retry in a "
                    "second.",
                    status=429,
                    extra={"retry_after_seconds": 1},
                )
    out = await run_in_threadpool(defn.handler, ctx, inp)
    return out.model_dump(mode="json")


def validate_input(defn: ToolDef, raw: dict[str, Any]) -> BaseModel:
    """Validate raw arguments (MCP, tests); a failure is a 422 ``ToolError``."""
    try:
        return defn.input_model.model_validate(raw)
    except ValidationError as e:
        raise validation_error(e) from e


def validation_error(e: ValidationError) -> ToolError:
    problems = "; ".join(
        f"{'.'.join(str(p) for p in err['loc']) or 'input'}: {err['msg']}" for err in e.errors()
    )
    return ToolError(
        "invalid_input",
        problems,
        "Correct the named fields and call again; GET /v1/tools lists every tool's schema.",
        status=422,
    )


# --- schemas -------------------------------------------------------------------------------

# Keywords OpenAI strict mode rejects or ignores; the rest of the schema is kept as is.
_STRICT_DROP = {"default", "title", "minLength", "maxLength", "examples"}


def open_objects(node: Any) -> Any:
    """``node`` without ``additionalProperties: false`` at any depth; a map keeps its value schema.

    MCP clients read the tool list once and check every answer against it, so a closed object
    would make them refuse a field that a later release adds."""
    if isinstance(node, dict):
        return {
            k: open_objects(v)
            for k, v in node.items()
            if not (k == "additionalProperties" and v is False)
        }
    return [open_objects(v) for v in node] if isinstance(node, list) else node


def strictify(schema: dict[str, Any]) -> dict[str, Any]:
    """OpenAI strict-mode variant: every property required (optional ones are nullable
    already), ``additionalProperties: false`` on every object, unsupported keywords dropped,
    and every ``$ref`` inlined (strict mode refuses a ``$ref`` that has sibling keywords)."""
    defs = schema.get("$defs", {})

    def node(n: dict[str, Any]) -> dict[str, Any]:
        n = dict(n)
        if ref := n.pop("$ref", None):
            n = {**node(defs[ref.rsplit("/", 1)[1]]), **n}  # siblings (description) win
        for k in _STRICT_DROP:
            n.pop(k, None)
        if "properties" in n or n.get("type") == "object":
            props = {k: node(v) for k, v in n.get("properties", {}).items()}
            n |= {"properties": props, "additionalProperties": False, "required": list(props)}
        if isinstance(n.get("items"), dict):
            n["items"] = node(n["items"])
        for key in ("anyOf", "allOf"):
            if key in n:
                n[key] = [node(sub) for sub in n[key]]
        return n

    return node({k: v for k, v in schema.items() if k != "$defs"})


def openai_tools(
    registry: Registry = REGISTRY, scopes: frozenset[str] | None = None
) -> list[dict[str, Any]]:
    """``GET /v1/tools``: OpenAI definitions of the public tools (as on ``/mcp/public``).

    Calls go to ``/api/v1/{name}``. With ``scopes`` (the assistant, for a signed-in user), also the
    sign-in tools those scopes allow, as ``/mcp`` lists them.
    """
    return [
        {
            "type": "function",
            "function": {
                "name": t.name,
                "description": t.description,
                "parameters": t.strict_input_schema(),
                "strict": True,
            },
        }
        for t in registry.tools.values()
        if t.auth == "public"
        or (scopes is not None and t.auth == "user" and set(t.scopes) <= scopes)
    ]
