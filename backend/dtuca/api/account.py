"""Export my data and delete my account (ACC-04, PRIV-01, PRIV-02, SEC-05; architecture §5.3, §7).

Web-only by design (§5.3: "irreversible, or exposes all of a user's data"): plain routes on the
allow-listed ``/api/account/`` prefix behind ``web_auth.current_web_user`` (the session cookie, the
CSRF check on the POST). They are not registry tools, so no ``/mcp`` client, agent or the
assistant can list or call them.

- ``GET /api/account/export`` (only with ``Sec-Fetch-Site`` ``same-origin`` or ``none``): a JSON
  download of everything Compass keeps about the caller: profile, plans with their items (grades
  included: they are the owner's), every plan version, open and decided approvals, personal tokens
  and web sessions (metadata only: never a hash or a refresh token), and assistant usage rows.
- ``POST /api/account/delete``: needs a recent sign-in, the rule approving uses
  (``approvals.RECENT_SIGN_IN``, ``CLOCK_SKEW``; the session's ``auth_time``); otherwise a 403
  ``reauth_required``: sign in again through ``/api/auth/login?reauth=1``. Public or link-only plans
  listed in ``anonymise_plan_ids`` stay online without an owner (``owner_id`` NULL first, grades
  removed from the plan and its history, version messages cleared, open approvals dropped); every
  other plan is deleted. Then the ``app_user`` row is deleted: its web sessions, personal tokens,
  stars and reports cascade, while ``plan_version.actor_user_id`` and ``llm_usage_daily.user_id``
  become NULL, so the audit trail (actor kind, client, when) and the month's spend stay without a
  person behind them (SEC-05). After the commit every Keycloak session Compass holds a refresh
  token for is ended, as sign-out does. No row keeps the council ``sub``, so a later deliberate
  web sign-in starts a fresh, empty account; ``/mcp`` never makes one (ADR-010).
- **Race-safe, idempotent.** One transaction: the plans are row-locked first, then the user (the
  order the plan tools take them, so an agent's edit mid-deletion finishes first or answers 404).
  A call authenticated just before answers 401 afterwards, not a foreign-key 500
  (``plan_store.lock_user``, ``registry._count_write``, the assistant's ``_reserve``). A second,
  concurrent request finds no user and answers like the first.
- **Not here:** the council account and the consents given to agents live in Keycloak; Compass has
  no admin rights there. The web page links to the Keycloak account console for both.
"""

import logging
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select, text, update

from dtuca.api.web_auth import (
    NO_STORE,
    _clear_cookie,
    _sessions,
    current_web_user,
    end_keycloak_session,
)
from dtuca.db import models as m
from dtuca.tools.approvals import CLOCK_SKEW, RECENT_SIGN_IN
from dtuca.tools.plans import site_url
from dtuca.tools.registry import ErrorBody, ToolError

log = logging.getLogger(__name__)

_SECRET_COLUMNS = {"hash", "token_hash", "refresh_token_enc"}

router = APIRouter(prefix="/api/account", tags=["account"])


def _rows(objs: Iterable[Any]) -> list[dict[str, Any]]:
    """Every column of each row, except the secrets (token hashes, the encrypted refresh token)."""
    return [
        {c.key: getattr(o, c.key) for c in o.__table__.columns if c.key not in _SECRET_COLUMNS}
        for o in objs
    ]


@router.get(
    "/export",
    operation_id="export_my_data",
    responses={
        200: {"content": {"application/json": {}}, "description": "All your data, as a download"},
        401: {"model": ErrorBody, "description": "Not signed in"},
        403: {"model": ErrorBody, "description": "Not started from this site (Sec-Fetch-Site)"},
    },
)
def export_my_data(
    request: Request, user_id: Annotated[UUID, Depends(current_web_user)]
) -> JSONResponse:
    """Everything DTU Compass keeps about you, as one JSON file (ACC-04)."""
    # A GET is not CSRF-checked: only this site's own link or a typed URL may start the download.
    # shortcut: browsers without Fetch Metadata (Safari < 16.4) cannot export; add a fallback then.
    if request.headers.get("sec-fetch-site") not in ("same-origin", "none"):
        raise ToolError(
            "cross_site_request",
            "This download did not come from a DTU Compass page.",
            "Use the Download my data button on the privacy page.",
            status=403,
        )
    with _sessions(request)() as s:
        user = s.get(m.AppUser, user_id)
        if user is None:  # deleted since the session was checked
            raise ToolError("auth_required", "The account no longer exists.", "Sign in.", 401)
        plans = s.scalars(
            select(m.Plan).where(m.Plan.owner_id == user_id).order_by(m.Plan.created_at)
        ).all()
        ids = [p.id for p in plans]
        data = {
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
    return JSONResponse(
        jsonable_encoder(data),
        headers={**NO_STORE, "Content-Disposition": 'attachment; filename="dtu-compass-data.json"'},
    )


class DeleteAccountIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    anonymise_plan_ids: list[UUID] = Field(
        default_factory=list,
        max_length=100,
        description="Your public or link-only plans to keep online without your name; every "
        "other plan is deleted.",
    )


class DeleteAccountOut(BaseModel):
    deleted_plans: int
    anonymised_plans: int
    redirect_to: str


@router.post(
    "/delete",
    operation_id="delete_my_account",
    responses={
        401: {"model": ErrorBody, "description": "Not signed in"},
        403: {"model": ErrorBody, "description": "Sign-in too old (reauth_required), or CSRF"},
    },
)
def delete_my_account(
    request: Request,
    response: Response,
    user_id: Annotated[UUID, Depends(current_web_user)],
    inp: DeleteAccountIn,
) -> DeleteAccountOut:
    """Delete your DTU Compass account and its data (ACC-04); your council account stays."""
    at: datetime | None = request.state.auth_time  # set by current_web_user
    age = datetime.now(UTC) - at if at else None
    deleted = anonymised = 0
    refresh: Sequence[bytes | None] = ()
    with _sessions(request)() as s, s.begin():
        # Plans first, then the user: the order the plan tools lock them in (no deadlock).
        s.execute(select(m.Plan.id).where(m.Plan.owner_id == user_id).with_for_update())
        if s.scalar(select(m.AppUser.id).where(m.AppUser.id == user_id).with_for_update()):
            if age is None or not -CLOCK_SKEW <= age <= RECENT_SIGN_IN:  # as decide_approval
                raise ToolError(
                    "reauth_required",
                    "Deleting your account needs a sign-in from the last 10 minutes.",
                    f"Sign in again at {site_url()}/api/auth/login?reauth=1, then delete.",
                    status=403,
                )
            anon = s.scalars(
                update(m.Plan)
                .where(
                    m.Plan.id.in_(inp.anonymise_plan_ids),
                    m.Plan.owner_id == user_id,
                    m.Plan.visibility != "private",
                )
                .values(owner_id=None, share_grades=False)
                .returning(m.Plan.id)
            ).all()
            if anon:  # grades are private (PRIV-02); the history stays as the audit trail
                s.execute(delete(m.PendingApproval).where(m.PendingApproval.plan_id.in_(anon)))
                s.execute(update(m.PlanItem).where(m.PlanItem.plan_id.in_(anon)).values(grade=None))
                s.execute(
                    text(
                        "UPDATE plan_version SET items_json = (SELECT coalesce(jsonb_agg("
                        "e || '{\"grade\": null}'::jsonb ORDER BY n), '[]'::jsonb) "
                        "FROM jsonb_array_elements(items_json) WITH ORDINALITY AS t(e, n)), "
                        "message = NULL WHERE plan_id = ANY(:ids)"  # free text: may name them
                    ),
                    {"ids": list(anon)},
                )
            deleted = len(
                s.scalars(
                    delete(m.Plan).where(m.Plan.owner_id == user_id).returning(m.Plan.id)
                ).all()
            )
            anonymised = len(anon)
            refresh = s.scalars(
                select(m.WebSession.refresh_token_enc).where(
                    m.WebSession.user_id == user_id, m.WebSession.refresh_token_enc.is_not(None)
                )
            ).all()
            s.execute(delete(m.AppUser).where(m.AppUser.id == user_id))
            log.info("account deleted: %d plans deleted, %d anonymised", deleted, anonymised)
    # After the commit, like sign-out: on a shared computer the next "Sign in" must ask for the
    # credentials instead of silently creating a fresh account for the person who just left.
    for enc in refresh:
        if enc:
            end_keycloak_session(enc)
    _clear_cookie(response, "session")
    response.headers.update(NO_STORE)
    return DeleteAccountOut(
        deleted_plans=deleted, anonymised_plans=anonymised, redirect_to=f"{site_url()}/"
    )
