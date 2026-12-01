"""Owner approvals (AGT-08; 02-architecture §5.3, §6): ``list_approvals`` and ``decide_approval``.

Web-only tools (``auth="web"``): approving is the human check itself, so ``invoke`` runs them only
for the signed-in browser (``CallerKind.WEB_SESSION``); ``/mcp`` and the assistant never see them,
and no agent or token can approve a request, its own or another's.

- **Exactly the stored change.** Approving applies ``change_json`` as filed: ``set_sharing``'s
  fields, ``delete``, or an ``edit``'s ops with its ``expect_version``. The new ``plan_version`` is
  the owner's (``actor_kind=web``) and its message names the request (``approved <id>: ...``).
- **Once.** The decision is claimed with one conditional ``UPDATE`` (still open, not expired)
  while the plan's row lock is held, so two clicks, two tabs or two replicas decide it once; the
  second gets ``approval_closed``. The plan is locked first, the same order as every other
  write, so this never deadlocks with ``delete_plan``.
- **Stale.** An ``edit`` that no longer applies (the plan moved past ``expect_version``, or an op
  no longer fits) is marked ``stale`` and nothing changes.
- **Expiry.** 24 hours (``plan_store.APPROVAL_TTL``, §6): what the agent told the student, short
  enough that an old request is not approved out of context.
- **Recent sign-in.** Approving needs the council to have authenticated the user within
  ``RECENT_SIGN_IN`` (10 minutes, ASVS 3.7.1 re-authentication before a sensitive change): a
  browser left signed in (12 h sessions) cannot be used to publish or delete. Rejecting only
  keeps things as they are, so it needs no fresh sign-in.
"""

from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from pydantic import Field
from sqlalchemy import delete, select, update

from dtuca.db import models as m
from dtuca.tools import plan_store as store
from dtuca.tools.my_plans import (
    EditPlanIn,
    SetSharingIn,
    _Model,
    _requested,
    apply_sharing,
    edit_locked,
)
from dtuca.tools.registry import ToolCtx, ToolError, tool

RECENT_SIGN_IN = timedelta(minutes=10)


class ApprovalOut(_Model):
    approval_id: str
    plan_id: str
    plan_title_untrusted: str
    action: Literal["publish", "unlist", "share_grades", "delete", "edit"]
    requested_untrusted: list[str] = Field(
        description="What approving would change, one line each (an edit's text is the agent's)."
    )
    requested_by: Literal["assistant", "mcp"]
    client_id_untrusted: str | None = Field(
        description="The agent: `oauth:<client>` or `pat:<id>`."
    )
    created_at: datetime
    expires_at: datetime


class ListApprovalsIn(_Model):
    pass


class ListApprovalsOut(_Model):
    approvals: list[ApprovalOut] = Field(description="Open requests on your plans, oldest first.")


class DecideApprovalIn(_Model):
    approval_id: str = Field(max_length=36, description="From list_approvals.")
    decision: Literal["approve", "reject"] = Field(description="Apply it, or drop it.")


class DecideApprovalOut(_Model):
    status: Literal["applied", "deleted", "rejected", "stale"] = Field(
        description="stale: the plan changed since the request; nothing was applied."
    )
    approval_id: str
    plan_id: str
    plan_version: int | None = Field(description="The plan's version now (null once deleted).")


def _not_found(approval_id: str) -> ToolError:
    return ToolError(
        "approval_not_found",
        "There is no such request on your plans.",
        "Open the approvals page to see the open ones.",
        status=404,
    )


@tool(
    "list_approvals",
    """
    Web app only. The open requests (sharing, delete, or an assistant's edit of a shared plan's
    text) that agents filed on your plans, waiting for you to approve or reject.
    """,
    auth="web",
    scopes=("plans:read",),
    http="POST",
)
def list_approvals(ctx: ToolCtx, inp: ListApprovalsIn) -> ListApprovalsOut:
    with ctx.db() as s:
        rows = s.execute(
            select(m.PendingApproval, m.Plan.title)
            .join(m.Plan, m.Plan.id == m.PendingApproval.plan_id)
            .where(
                m.Plan.owner_id == ctx.user_id,
                m.PendingApproval.decided_at.is_(None),
                m.PendingApproval.expires_at > datetime.now(UTC),
            )
            .order_by(m.PendingApproval.created_at)
        ).all()
    return ListApprovalsOut(
        approvals=[
            ApprovalOut(
                approval_id=str(a.id),
                plan_id=str(a.plan_id),
                plan_title_untrusted=title,
                action=a.action,
                requested_untrusted=_requested(a.change_json),
                requested_by=a.requested_by_kind,
                client_id_untrusted=a.client_id,
                created_at=a.created_at,
                expires_at=a.expires_at,
            )
            for a, title in rows
        ]
    )


@tool(
    "decide_approval",
    """
    Web app only. Approve or reject one open request. Approving applies exactly the requested
    change as you, and needs a sign-in within the last 10 minutes.
    """,
    auth="web",
    scopes=("plans:write",),
    annotations={
        "readOnlyHint": False,
        "destructiveHint": True,
        "idempotentHint": False,
        "openWorldHint": False,
    },
    http="POST",
)
def decide_approval(ctx: ToolCtx, inp: DecideApprovalIn) -> DecideApprovalOut:
    approve = inp.decision == "approve"
    if approve and (ctx.auth_time is None or datetime.now(UTC) - ctx.auth_time > RECENT_SIGN_IN):
        raise ToolError(
            "recent_sign_in_required",
            "Approving needs a sign-in within the last 10 minutes.",
            "Sign in again, then approve.",
            status=403,
        )
    try:
        aid = UUID(inp.approval_id)
    except ValueError:
        raise _not_found(inp.approval_id) from None
    with ctx.db() as s, s.begin():
        row = s.get(m.PendingApproval, aid)
        if row is None:
            raise _not_found(inp.approval_id)
        try:  # the owner's plan, locked first (a 404 for anyone else's request)
            plan = store.load_owned(s, ctx, str(row.plan_id), lock=True)
        except ToolError:
            raise _not_found(inp.approval_id) from None
        claimed = s.scalar(
            update(m.PendingApproval)
            .where(
                m.PendingApproval.id == aid,
                m.PendingApproval.decided_at.is_(None),
                m.PendingApproval.expires_at > datetime.now(UTC),
            )
            .values(decided_at=datetime.now(UTC), decision="approved" if approve else "rejected")
            .returning(m.PendingApproval.id)
        )
        if claimed is None:
            s.refresh(row)
            expired = row.decided_at is None
            raise ToolError(
                "approval_expired" if expired else "approval_closed",
                "This request expired." if expired else f"This request was already {row.decision}.",
                "Ask the agent to make the request again if you still want it."
                if expired
                else "Nothing to do.",
                status=410 if expired else 409,
            )
        out = DecideApprovalOut(
            status="rejected", approval_id=str(aid), plan_id=str(plan.id), plan_version=None
        )
        if not approve:
            return out.model_copy(update={"plan_version": plan.version})
        change, note = row.change_json, f"approved {aid}: "
        if row.action == "delete":  # items, versions and every approval of it cascade
            s.execute(delete(m.Plan).where(m.Plan.id == plan.id))
            return out.model_copy(update={"status": "deleted"})
        if row.action == "edit":
            edit = EditPlanIn.model_validate(
                {
                    "plan_id": str(plan.id),
                    "ops": change["ops"],
                    "expect_version": change.get("expect_version"),
                }
            )
            msg = (note + (change.get("message") or "edit")).strip()
            try:
                edit_locked(ctx, s, plan, edit.model_copy(update={"message": msg}))
            except ToolError as e:
                if e.code not in ("version_conflict", "invalid_ops"):
                    raise
                row.decision = "stale"  # nothing was written before the error
                return out.model_copy(update={"status": "stale", "plan_version": plan.version})
        else:
            apply_sharing(
                s, ctx, plan, SetSharingIn.model_validate({"plan_id": str(plan.id), **change}), note
            )
        return out.model_copy(update={"status": "applied", "plan_version": plan.version})
