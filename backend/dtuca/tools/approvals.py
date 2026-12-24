"""Owner approvals (AGT-08; 02-architecture §5.3, §6; ADR-013): ``list_approvals`` and
``decide_approval``.

Sign-in tools (``plans:read`` / ``plans:write``) for the web app, ``/mcp`` and the assistant alike
(ADR-013): an agent may approve a request, its own included. So for agent callers the approval is
an explicit confirm step, not a guard: the request row says which client asked, the applied
``plan_version`` says which client approved (``oauth:<client>`` / ``pat:<id>``), and every decision
is logged with its caller (a delete leaves no plan row to carry it).

- **Exactly the stored change.** Approving applies ``change_json`` as filed: ``delete``, or an
  ``edit``'s ops with its ``expect_version``. The new ``plan_version`` is
  the owner's (``actor_kind=web``) and its message names the request (``approved <id>: ...``).
- **No sharing.** A plan is shared by its link alone (ADR-017), so nothing files ``publish``,
  ``unlist`` or ``share_grades`` any more. One filed before that is refused when approved; it stays
  open until it is rejected or expires.
- **Once.** The decision is claimed with one conditional ``UPDATE`` (still open, not expired)
  while the plan's row lock is held, so two clicks, two tabs or two replicas decide it once; the
  second gets ``approval_closed``. The plan is locked first, the same order as every other
  write, so this never deadlocks with ``delete_plan``.
- **Stale.** A request that no longer applies (the plan moved past an ``edit``'s
  ``expect_version``, an op no longer fits, a stored change this version no longer reads) is
  marked ``stale`` and nothing changes: the change runs in a savepoint that is rolled back.
- **Expiry.** 24 hours (``plan_store.APPROVAL_TTL``, §6): what the agent told the student, short
  enough that an old request is not approved out of context.
- **Recent sign-in.** Approving from a browser (the web app, or the assistant inside it) needs the
  council to have authenticated the user within ``RECENT_SIGN_IN`` (10 minutes, ASVS 3.7.1
  re-authentication before a sensitive change): a browser left signed in (12 h sessions) cannot
  be used to delete. A token caller has no browser session to go stale: the token is
  the grant the student gave that agent. An ``auth_time``
  more than ``CLOCK_SKEW`` in the future is not trusted as recent. Rejecting only keeps things as
  they are, so it needs no fresh sign-in.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from pydantic import Field, ValidationError
from sqlalchemy import delete, select, update

from dtuca.db import models as m
from dtuca.tools import plan_store as store
from dtuca.tools.my_plans import EditPlanIn, _Model, _requested, edit_locked
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError, section, tool

log = logging.getLogger(__name__)
RECENT_SIGN_IN = timedelta(minutes=10)
RETIRED = ("publish", "unlist", "share_grades")  # filed before ADR-017
CLOCK_SKEW = timedelta(seconds=60)  # the leeway the token checks allow (ADR-010)


def signed_in_recently(auth_time: datetime | None) -> bool:
    """The council authenticated the user within ``RECENT_SIGN_IN`` (and not in the future)."""
    return auth_time is not None and -CLOCK_SKEW <= datetime.now(UTC) - auth_time <= RECENT_SIGN_IN


class ApprovalOut(_Model):
    approval_id: str
    plan_id: str
    plan_title_untrusted: str
    action: Literal["publish", "unlist", "share_grades", "delete", "edit"] = Field(
        description="publish, unlist and share_grades are old requests: they can only be rejected."
    )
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
    message: str | None = section("stale only: why it no longer applies.")


def _not_found(approval_id: str) -> ToolError:
    return ToolError(
        "approval_not_found",
        "There is no such request on your plans.",
        "Call list_approvals (or open the approvals page) to see the open ones.",
        status=404,
    )


@tool(
    "list_approvals",
    """
    The open requests (delete, or an assistant's edit of a shared plan's text) filed on the
    student's plans, waiting to be approved or rejected with decide_approval. Needs
    `plans:read`.
    """,
    auth="user",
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
    Approve or reject one open request (from delete_plan, edit_plan or list_approvals). Approving
    applies exactly the requested change: it can delete a plan, so first ask the student in this
    conversation and approve only on their clear yes. Needs `plans:write`; from the web app,
    approving also needs a sign-in within the last 10 minutes.
    Typical sequence: delete_plan -> ask the student -> decide_approval(approval_id, "approve").
    """,
    auth="user",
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
    token = ctx.caller in (CallerKind.PERSONAL_TOKEN, CallerKind.MCP_OAUTH)
    if approve and not token and not signed_in_recently(ctx.auth_time):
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
        if approve and row.action in RETIRED:  # raising undoes the claim: it can be rejected
            raise ToolError(
                "shared_by_link_only",
                "A plan is shared only by its link now, so this old request cannot be approved.",
                "Reject it. To give someone the plan, use make_plan_link.",
                status=409,
            )
        log.info(
            "approval %s (%s) %s by %s",
            aid,
            row.action,
            inp.decision,
            ctx.client_id or ctx.actor_kind,
        )
        out = DecideApprovalOut(
            status="rejected", approval_id=str(aid), plan_id=str(plan.id), plan_version=None
        )
        if not approve:
            return out.model_copy(update={"plan_version": plan.version})
        change = row.change_json
        if row.action == "delete":  # items, versions and every approval of it cascade
            s.execute(delete(m.Plan).where(m.Plan.id == plan.id))
            return out.model_copy(update={"status": "deleted"})
        try:
            with s.begin_nested():  # a request that no longer applies leaves no trace
                edit = EditPlanIn.model_validate(
                    {
                        "plan_id": str(plan.id),
                        "ops": change.get("ops"),
                        "expect_version": change.get("expect_version"),
                        "message": None,
                    }
                )
                msg = f"approved {aid}: " + (change.get("message") or "edit")
                edit_locked(ctx, s, plan, edit.model_copy(update={"message": msg}))
        except (ToolError, ValidationError) as e:
            row.decision = "stale"
            why = e.message if isinstance(e, ToolError) else "The stored request is not valid now."
            return out.model_copy(
                update={"status": "stale", "plan_version": plan.version, "message": why}
            )
        return out.model_copy(update={"status": "applied", "plan_version": plan.version})
