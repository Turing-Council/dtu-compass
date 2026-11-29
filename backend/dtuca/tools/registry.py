"""The tool registry: every capability is defined once here (AGT-05, 02-architecture §5).

REST (``dtuca.api.rest``), MCP (``dtuca.api.mcp``) and ``GET /v1/tools`` are generated from
``REGISTRY``; there are no per-tool routes anywhere else.

A tool is a handler ``(ctx: ToolCtx, inp: InModel) -> OutModel``. The two models are read from the
handler's annotations and their JSON Schemas are what every entry point publishes. Missing values
are ``null`` (CAT-11); a section the caller did not ask for is declared with ``section()`` and is
left out of the JSON instead.

Rate limits (SEC-03, §7) are not enforced yet; ``cost`` is the weight a limiter will use:
``search_courses`` 1, or 3 when its input lets it run the embedding model (``cost_of``),
``recommend_courses`` 3, ``get_courses`` 1 per 10 codes (summary) or per code (full), so the static
weight is the minimum. A limiter calls ``ToolDef.cost_for(input)`` before running the handler.
SEC-03's "a call with ``codes[]`` is never treated as a cached read" is
about that cost accounting, which is not implemented yet. It does not change the §5 REST rule:
``GET /api/v1/get_courses`` stays CDN-cacheable like every course-only read.
"""

import inspect
import typing
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Literal

from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import DataAsOf, Snapshot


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
    auth: Literal["public", "user"]
    annotations: Annotations
    cost: int
    http: Literal["GET", "POST"]
    input_model: type[BaseModel]
    output_model: type[BaseModel]
    handler: Handler
    cost_of: Callable[[Any], int] | None = None  # input -> weight, when it depends on the call

    def cost_for(self, inp: BaseModel) -> int:
        """The rate-limit weight of this call (SEC-03): ``cost``, or what ``cost_of`` says."""
        return self.cost_of(inp) if self.cost_of else self.cost

    def input_schema(self) -> dict[str, Any]:
        return self.input_model.model_json_schema()

    def output_schema(self) -> dict[str, Any]:
        return self.output_model.model_json_schema(mode="serialization")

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
        auth: Literal["public", "user"] = "public",
        annotations: Annotations | None = None,
        cost: int = 1,
        cost_of: Callable[[Any], int] | None = None,
        http: Literal["GET", "POST"] = "GET",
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
                input_model=inp,
                output_model=out,
                handler=fn,
                cost_of=cost_of,
            )
            return fn

        return register

    def public(self) -> list[ToolDef]:
        return [t for t in self.tools.values() if t.auth == "public"]


REGISTRY = Registry()
tool = REGISTRY.tool


async def invoke(defn: ToolDef, ctx: ToolCtx, inp: BaseModel) -> dict[str, Any]:
    """Run a handler on an already validated input; returns the JSON-ready output."""
    if defn.auth == "user" and ctx.caller is CallerKind.ANONYMOUS:
        raise ToolError(
            "auth_required",
            f"{defn.name} needs a signed-in user.",
            "Sign in, or use a tool marked public.",
            status=401,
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


def openai_tools(registry: Registry = REGISTRY) -> list[dict[str, Any]]:
    """``GET /v1/tools``: OpenAI definitions of the public tools (as on ``/mcp/public``).

    Calls go to ``/api/v1/{name}``.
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
        for t in registry.public()
    ]
