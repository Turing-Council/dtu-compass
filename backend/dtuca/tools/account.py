"""The account page's tools (ACC-03, ACC-04, ACC-05, AGT-07, SEC-05; 02-architecture §5.3, §7,
ADR-013): the display name, the data export, and personal access tokens.

``update_display_name`` (``plans:write``) and ``export_my_data`` (``plans:read``) are sign-in tools
like ``update_me``: the web app, ``/mcp`` and the assistant all call them (ADR-013). The token
tools are ``auth="web"``: ``invoke`` runs them only for the signed-in browser
(``CallerKind.WEB_SESSION``); ``/mcp``, personal and OAuth tokens and the assistant never see them,
so a token can never mint, list or revoke tokens (§5.3: credentials).

- **Shown once.** ``create_personal_token`` returns the plain ``dtuca_pat_...`` in its answer and
  nowhere else (``Cache-Control: no-store``); only its SHA-256 is stored (``dtuca.auth``). Listing
  never returns a hash.
- **Recent sign-in.** Creating one needs a council sign-in within ``approvals.RECENT_SIGN_IN``, as
  approving does: a browser left signed in cannot be used to mint a lasting credential. Listing and
  revoking (which only takes access away) do not.
- **Caps.** ``MAX_TOKENS`` live (unrevoked) tokens per user, checked under the user's row lock
  (``plan_store.lock_user``), so two creates at once cannot both pass it. 10: one per agent client
  or device with room to spare, while bounding how many lasting credentials one account can have
  out at a time. Revoked tokens do not count; their rows stay so ``plan_version.client_id``
  (``pat:<id>``) still names a token, and ``MAX_CREATED_PER_DAY`` creations in any 24 hours keep
  a create-revoke loop from piling them up.
- **Export.** ``my_data``: every row Compass keeps about the caller, secrets left out; the web's
  download (``GET /api/account/export``) is all of it. ``export_my_data`` leaves out token and
  web-session metadata (credentials stay web-only, ADR-013) and each version's item snapshots
  (bounded output over MCP).
- **Plain names.** The display name and a token name are shown to people: control and format
  characters (newlines, bidi overrides, zero-width) are refused, so neither can disguise itself.
"""

import unicodedata
from collections.abc import Iterable
from datetime import datetime, timedelta
from typing import Annotated, Any, Literal, cast
from uuid import UUID

from pydantic import AfterValidator, Field
from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.orm import Session

from dtuca import auth
from dtuca.db import models as m
from dtuca.tools import plan_store as store
from dtuca.tools.approvals import signed_in_recently
from dtuca.tools.my_plans import ProfileOut, _Model, _profile, _user
from dtuca.tools.registry import ToolCtx, ToolError, tool

MAX_TOKENS = 10
MAX_CREATED_PER_DAY = 20
_HIDDEN = {"Cc", "Cf", "Zl", "Zp"}  # controls, format (bidi, zero-width), line/paragraph separators


def _plain(v: str) -> str:
    if any(unicodedata.category(c) in _HIDDEN for c in v):
        raise ValueError("must not contain control, format or line-break characters")
    return v


PlainText = Annotated[str, AfterValidator(_plain)]


class UpdateDisplayNameIn(_Model):
    display_name: PlainText = Field(
        max_length=80, description="Shown on your shared plans; empty means anonymous."
    )


@tool(
    "update_display_name",
    """
    The name shown on the student's shared plans; empty means "anonymous". Needs `plans:write`.
    Returns the profile.
    """,
    auth="user",
    scopes=("plans:write",),
    annotations={
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": False,
    },
    http="POST",
)
def update_display_name(ctx: ToolCtx, inp: UpdateDisplayNameIn) -> ProfileOut:
    with ctx.db() as s, s.begin():
        store.lock_user(s, ctx)
        user = _user(s, ctx)
        user.display_name = inp.display_name.strip() or "anonymous"
        return ProfileOut(**_profile(user))


_SECRET_COLUMNS = {"hash", "token_hash", "refresh_token_enc"}


def _rows(objs: Iterable[Any]) -> list[dict[str, Any]]:
    """Every column of each row, except the secrets (token hashes, the encrypted refresh token)."""
    return [
        {c.key: getattr(o, c.key) for c in o.__table__.columns if c.key not in _SECRET_COLUMNS}
        for o in objs
    ]


def my_data(s: Session, user_id: UUID) -> dict[str, Any]:
    """Everything Compass keeps about ``user_id`` (ACC-04): profile, plans with items and every
    version, approvals, token and web-session metadata (never a hash or a refresh token), and
    assistant usage."""
    user = s.get(m.AppUser, user_id)
    if user is None:  # deleted since the caller was authenticated
        raise ToolError("auth_required", "The account no longer exists.", "Sign in.", 401)
    plans = s.scalars(
        select(m.Plan).where(m.Plan.owner_id == user_id).order_by(m.Plan.created_at)
    ).all()
    ids = [p.id for p in plans]
    return {
        "profile": _rows([user])[0],
        "plans": _rows(plans),
        "plan_items": _rows(
            s.scalars(
                select(m.PlanItem)
                .where(m.PlanItem.plan_id.in_(ids))
                .order_by(m.PlanItem.plan_id, m.PlanItem.position)
            )
        ),
        "plan_versions": _rows(
            s.scalars(
                select(m.PlanVersion)
                .where(m.PlanVersion.plan_id.in_(ids))
                .order_by(m.PlanVersion.plan_id, m.PlanVersion.version)
            )
        ),
        "approvals": _rows(
            s.scalars(
                select(m.PendingApproval)
                .where(m.PendingApproval.plan_id.in_(ids))
                .order_by(m.PendingApproval.created_at)
            )
        ),
        "personal_tokens": _rows(
            s.scalars(select(m.PersonalToken).where(m.PersonalToken.user_id == user_id))
        ),
        "web_sessions": _rows(
            s.scalars(select(m.WebSession).where(m.WebSession.user_id == user_id))
        ),
        "assistant_usage": _rows(
            s.scalars(
                select(m.LlmUsageDaily)
                .where(m.LlmUsageDaily.user_id == user_id)
                .order_by(m.LlmUsageDaily.day)
            )
        ),
    }


class ExportMyDataIn(_Model):
    pass


class ExportMyDataOut(_Model):
    data_untrusted: dict[str, Any] = Field(
        description="profile, plans, plan_items, plan_versions (who changed what and when, "
        "without each version's items: get_plan(diff_against_version) or the web download has "
        "them), approvals, assistant_usage: one object per stored row."
    )


@tool(
    "export_my_data",
    """
    The student's data in DTU Compass (GDPR export): profile, every plan with its items, the
    version history (who, when, message; not each version's items), approvals and assistant
    usage. Needs `plans:read`. For one plan's past contents use get_plan(diff_against_version);
    the complete export, with sign-in and token metadata, is the web app's Download my data.
    """,
    auth="user",
    scopes=("plans:read",),
    cost=5,
    http="POST",
)
def export_my_data(ctx: ToolCtx, inp: ExportMyDataIn) -> ExportMyDataOut:
    with ctx.db() as s:
        data = my_data(s, cast(UUID, ctx.user_id))
    # ADR-013: credentials stay web-only, metadata included; snapshots would make it unbounded
    del data["personal_tokens"], data["web_sessions"]
    for v in data["plan_versions"]:
        del v["items_json"], v["meta_json"]
    return ExportMyDataOut(data_untrusted=data)


Scope = Literal["plans:read", "plans:write"]


class TokenOut(_Model):
    token_id: str
    name_untrusted: str
    scopes: list[Scope]
    created_at: datetime
    last_used_at: datetime | None = Field(description="Updated at most once a minute.")


class ListPersonalTokensIn(_Model):
    pass


class ListPersonalTokensOut(_Model):
    tokens: list[TokenOut] = Field(description="Your live (unrevoked) tokens, newest first.")
    max_tokens: int
    signed_in_recently: bool = Field(
        description="Whether create_personal_token would accept your last sign-in right now."
    )


class CreatePersonalTokenIn(_Model):
    name: PlainText = Field(
        min_length=1, max_length=80, description="What it is for, e.g. the client."
    )
    scopes: list[Scope] = Field(
        min_length=1, max_length=2, description="What it may do: plans:read, plans:write or both."
    )


class CreatePersonalTokenOut(TokenOut):
    token: str = Field(description="The token itself. Shown only now: it is stored hashed.")


class RevokePersonalTokenIn(_Model):
    token_id: str = Field(max_length=36, description="From list_personal_tokens.")


class RevokePersonalTokenOut(_Model):
    token_id: str
    revoked: Literal[True]


def _out(t: m.PersonalToken) -> TokenOut:
    return TokenOut(
        token_id=str(t.id),
        name_untrusted=t.name,
        scopes=t.scopes,
        created_at=t.created_at,
        last_used_at=t.last_used_at,
    )


def _live(user_id: UUID | None) -> ColumnElement[bool]:
    return and_(m.PersonalToken.user_id == user_id, m.PersonalToken.revoked_at.is_(None))


@tool(
    "list_personal_tokens",
    """
    Web app only. Your personal access tokens for agents without OAuth: name, scopes, when made
    and last used. Never the token itself.
    """,
    auth="web",
    http="POST",
)
def list_personal_tokens(ctx: ToolCtx, inp: ListPersonalTokensIn) -> ListPersonalTokensOut:
    with ctx.db() as s:
        rows = s.scalars(
            select(m.PersonalToken)
            .where(_live(ctx.user_id))
            .order_by(m.PersonalToken.created_at.desc())
        )
        return ListPersonalTokensOut(
            tokens=[_out(t) for t in rows],
            max_tokens=MAX_TOKENS,
            signed_in_recently=signed_in_recently(ctx.auth_time),
        )


@tool(
    "create_personal_token",
    """
    Web app only. A new personal access token for an agent (`Authorization: Bearer dtuca_pat_...`
    on /mcp). The token is in this answer only. Needs a sign-in within the last 10 minutes.
    """,
    auth="web",
    annotations={
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": False,
        "openWorldHint": False,
    },
    http="POST",
)
def create_personal_token(ctx: ToolCtx, inp: CreatePersonalTokenIn) -> CreatePersonalTokenOut:
    if not signed_in_recently(ctx.auth_time):
        raise ToolError(
            "recent_sign_in_required",
            "Creating a token needs a sign-in within the last 10 minutes.",
            "Sign in again, then create the token.",
            status=403,
        )
    user_id = cast(UUID, ctx.user_id)  # invoke: a web tool always has a user
    with ctx.db() as s, s.begin():
        store.lock_user(s, ctx)  # serialises this user's creates: the cap holds under races
        live = s.scalar(select(func.count()).where(_live(ctx.user_id)))
        if (live or 0) >= MAX_TOKENS:
            raise ToolError(
                "too_many_tokens",
                f"You already have {MAX_TOKENS} tokens.",
                "Revoke one you no longer use, then create a new one.",
                status=409,
            )
        recent = select(func.count()).where(
            m.PersonalToken.user_id == user_id,
            m.PersonalToken.created_at > func.now() - timedelta(days=1),
        )
        if (s.scalar(recent) or 0) >= MAX_CREATED_PER_DAY:
            raise ToolError(
                "token_rate_limited",
                f"You created {MAX_CREATED_PER_DAY} tokens in the last 24 hours.",
                "Reuse a token you have, or try again tomorrow.",
                status=429,
            )
        row, token = auth.create_token(s, user_id, inp.name, sorted(set(inp.scopes)))
        s.refresh(row)  # created_at is the server's
        return CreatePersonalTokenOut(**_out(row).model_dump(), token=token)


@tool(
    "revoke_personal_token",
    """
    Web app only. Revoke one of your personal access tokens: agents using it lose access at
    once.
    """,
    auth="web",
    annotations={
        "readOnlyHint": False,
        "destructiveHint": True,
        "idempotentHint": False,  # a second revoke is a 404
        "openWorldHint": False,
    },
    http="POST",
)
def revoke_personal_token(ctx: ToolCtx, inp: RevokePersonalTokenIn) -> RevokePersonalTokenOut:
    not_found = ToolError(
        "token_not_found",
        "You have no such token, or it is already revoked.",
        "Reload the account page to see your tokens.",
        status=404,
    )
    try:
        tid = UUID(inp.token_id)
    except ValueError:
        raise not_found from None
    user_id = cast(UUID, ctx.user_id)  # invoke: a web tool always has a user
    with ctx.db() as s, s.begin():
        if not auth.revoke_token(s, tid, user_id):
            raise not_found
    return RevokePersonalTokenOut(token_id=str(tid), revoked=True)
