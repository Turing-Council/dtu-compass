"""Stored plans (``plan``, ``plan_item``, ``plan_version``, ``pending_approval``) for the sign-in
tools in ``dtuca.tools.my_plans`` (02-architecture §3.2, §5.2, §6).

Rules kept here, in one place:

- **Owner only.** ``load_owned`` answers 404 for a plan that does not exist, is somebody else's, is
  a template, or whose id is malformed: the same body for all, so nothing leaks about existence.
- **Every write is a version.** ``commit`` replaces the items, bumps ``plan.version`` and stores a
  full snapshot with who made it (``actor_kind``, ``client_id``): undo, diff and audit (SEC-05).
  Callers hold the row lock (``load_owned(..., lock=True)``) so versions never skip or collide.
- **Approvals are requests.** ``request_approval`` only inserts a row. Nothing in this module (or in
  any tool) applies it: that is the signed-in owner's click in the web app (AGT-08).
"""

import secrets
import string
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from dtuca.db import models as m
from dtuca.domain.plan import Plan, PlanItem, Status, extras_from_json, extras_json
from dtuca.domain.planedit import Doc, Meta
from dtuca.domain.terms import parse_term
from dtuca.tools.plans import PlanSource, decode_plan_link, normalise_plan, site_url
from dtuca.tools.registry import ToolCtx, ToolError

MAX_PLANS = 20  # per user (PLAN-09, SEC-03)
APPROVAL_TTL = timedelta(hours=24)
_BASE62 = string.digits + string.ascii_letters


def not_found(plan_id: str) -> ToolError:
    return ToolError(
        "plan_not_found",
        f"You have no plan with id {plan_id!r}.",
        "Take a plan_id from get_me.",
        status=404,
    )


def load_owned(session: Session, ctx: ToolCtx, plan_id: str, *, lock: bool = False) -> m.Plan:
    try:
        pid = UUID(plan_id)
    except ValueError:
        raise not_found(plan_id) from None
    query = select(m.Plan).where(
        m.Plan.id == pid, m.Plan.owner_id == ctx.user_id, m.Plan.template_kind.is_(None)
    )
    plan = session.scalar(query.with_for_update() if lock else query)
    if plan is None:
        raise not_found(plan_id)
    return plan


def resolve_plan(ctx: ToolCtx, src: PlanSource) -> Plan | None:
    """The plan a public tool was given (``plan_json``, ``plan_link``, or the owner's ``plan_id``
    on /mcp); None when it was given none."""
    if src.plan_id is not None:
        if ctx.user_id is None or "plans:read" not in ctx.scopes:
            raise ToolError(
                "auth_required",
                "plan_id needs a signed-in caller with plans:read.",
                "Call /mcp signed in (OAuth or personal access token) with plans:read, or send "
                "plan_json or plan_link instead.",
                status=401,
            )
        with ctx.db() as s:
            doc = read_doc(s, load_owned(s, ctx, src.plan_id))
        return Plan(doc.items, float(doc.meta.ects_target), doc.extras)
    raw = src.plan_json or (decode_plan_link(src.plan_link) if src.plan_link else None)
    return normalise_plan(ctx.snapshot, raw) if raw else None


def meta_of(plan: m.Plan) -> Meta:
    return Meta(
        plan.title,
        plan.description,
        plan.programme_code,
        plan.start_term,
        tuple(plan.tags),
        plan.ects_target,
    )


def read_doc(session: Session, plan: m.Plan) -> Doc:
    rows = session.scalars(
        select(m.PlanItem).where(m.PlanItem.plan_id == plan.id).order_by(m.PlanItem.position)
    )
    return Doc(
        meta_of(plan),
        tuple(item_from_json(_row_json(r)) for r in rows),
        extras_from_json(plan.extras_json),
    )


def _row_json(r: m.PlanItem) -> dict[str, Any]:
    return {
        "item_id": r.item_id,
        "code": r.course_code,
        "start_term": r.start_term,
        "span_periods": r.span_periods,
        "status": r.status,
        "grade": r.grade,
        "suggested": r.suggested,
    }


def item_json(i: PlanItem) -> dict[str, Any]:
    return {
        "item_id": i.item_id,
        "code": i.code,
        "start_term": str(i.start_term),
        "span_periods": i.span_periods,
        "status": i.status.value,
        "grade": i.grade,
        "suggested": i.suggested,
    }


def item_from_json(j: dict[str, Any]) -> PlanItem:
    term = parse_term(j["start_term"])
    if term is None:  # only our own writes get stored, so this is corruption, not input
        raise ValueError(f"stored term {j['start_term']!r} is malformed")
    return PlanItem(
        j["item_id"],
        j["code"],
        term,
        j["span_periods"],
        Status(j["status"]),
        j["grade"],
        j["suggested"],
    )


def meta_json(doc: Doc) -> dict[str, Any]:
    """Everything of a version but its items. ``extras`` only when the plan has any: versions from
    before it existed have no such key either."""
    meta, extras = doc.meta, extras_json(doc.extras)
    return {
        "title": meta.title,
        "description": meta.description,
        "programme": meta.programme,
        "start_term": meta.start_term,
        "tags": list(meta.tags),
        "ects_target": meta.ects_target,
        **({"extras": extras} if extras else {}),
    }


def doc_from_json(items: list[dict[str, Any]], meta: dict[str, Any]) -> Doc:
    return Doc(
        Meta(
            meta["title"],
            meta["description"],
            meta["programme"],
            meta["start_term"],
            tuple(meta["tags"]),
            meta["ects_target"],
        ),
        tuple(item_from_json(i) for i in items),
        extras_from_json(meta.get("extras")),
    )


def commit(
    session: Session, plan: m.Plan, doc: Doc, ctx: ToolCtx, message: str | None = None
) -> int:
    """Store ``doc`` as the plan's next version; returns it. ``plan`` must be row-locked."""
    meta = doc.meta
    plan.title, plan.description, plan.programme_code = meta.title, meta.description, meta.programme
    plan.start_term, plan.tags, plan.ects_target = (
        meta.start_term,
        list(meta.tags),
        meta.ects_target,
    )
    plan.extras_json = extras_json(doc.extras) or None
    plan.version += 1
    plan.updated_at = datetime.now(UTC)
    session.execute(delete(m.PlanItem).where(m.PlanItem.plan_id == plan.id))
    session.add_all(
        m.PlanItem(
            plan_id=plan.id,
            item_id=i.item_id,
            course_code=i.code,
            start_term=str(i.start_term),
            span_periods=i.span_periods,
            status=i.status.value,
            grade=i.grade,
            suggested=i.suggested,
            position=n,
        )
        for n, i in enumerate(doc.items)
    )
    snapshot(session, plan, doc, ctx, message)
    return plan.version


def snapshot(
    session: Session, plan: m.Plan, doc: Doc, ctx: ToolCtx, message: str | None = None
) -> None:
    session.add(
        m.PlanVersion(
            plan_id=plan.id,
            version=plan.version,
            items_json=[item_json(i) for i in doc.items],
            meta_json=meta_json(doc),
            actor_user_id=ctx.user_id,
            actor_kind=ctx.actor_kind,
            client_id=ctx.client_id,
            message=message,
        )
    )


def create(session: Session, ctx: ToolCtx, doc: Doc, *, forked_from: UUID | None = None) -> m.Plan:
    """A new private plan at version 1. The caller holds the user's row lock (the 20-plan cap)."""
    owned = session.scalar(
        select(func.count()).select_from(m.Plan).where(m.Plan.owner_id == ctx.user_id)
    )
    if (owned or 0) >= MAX_PLANS:
        raise ToolError(
            "plan_limit",
            f"You already have {MAX_PLANS} plans, the most one account can hold.",
            "Reuse one with edit_plan, or ask the student to delete one in the web app.",
            status=409,
        )
    plan = m.Plan(
        owner_id=ctx.user_id,
        title=doc.meta.title,
        visibility="private",
        share_grades=False,
        forked_from_id=forked_from,
        version=0,
    )
    session.add(plan)
    session.flush()
    commit(session, plan, doc, ctx, "created")
    return plan


def lock_user(session: Session, ctx: ToolCtx) -> None:
    """Serialises one user's creates, so two at once cannot both pass the 20-plan cap. 401 when the
    account was deleted after the caller was authenticated (ACC-04: it waits for the deletion)."""
    query = select(m.AppUser.id).where(m.AppUser.id == ctx.user_id).with_for_update()
    if session.scalar(query) is None:
        raise ToolError("auth_required", "The account no longer exists.", "Sign in.", status=401)


def new_slug() -> str:
    """Link-only share id: 17 base62 characters, about 101 random bits (§3.2: at least 96)."""
    return "".join(secrets.choice(_BASE62) for _ in range(17))


# --- approvals -----------------------------------------------------------------------------


def request_approval(
    session: Session, ctx: ToolCtx, plan: m.Plan, action: str, change: dict[str, Any]
) -> m.PendingApproval:
    """Ask the owner to approve ``change``. An identical open request is reused, so an agent that
    asks again does not pile up rows."""
    now = datetime.now(UTC)
    existing = session.scalar(
        select(m.PendingApproval).where(
            m.PendingApproval.plan_id == plan.id,
            m.PendingApproval.action == action,
            m.PendingApproval.change_json == change,
            m.PendingApproval.decided_at.is_(None),
            m.PendingApproval.expires_at > now,
        )
    )
    if existing:
        return existing
    row = m.PendingApproval(
        plan_id=plan.id,
        action=action,
        change_json=change,
        requested_by_kind="assistant" if ctx.actor_kind == "assistant" else "mcp",
        client_id=ctx.client_id,
        expires_at=now + APPROVAL_TTL,
    )
    session.add(row)
    session.flush()
    return row


def open_approvals(session: Session, plan: m.Plan) -> list[m.PendingApproval]:
    return list(
        session.scalars(
            select(m.PendingApproval)
            .where(
                m.PendingApproval.plan_id == plan.id,
                m.PendingApproval.decided_at.is_(None),
                m.PendingApproval.expires_at > datetime.now(UTC),
            )
            .order_by(m.PendingApproval.created_at)
        )
    )


def approve_url(approval_id: UUID) -> str:
    # The page behind it comes with web sign-in; the owner must be signed in there to approve.
    return f"{site_url()}/approvals/{approval_id}"


def bump_fork_count(session: Session, plan_id: UUID) -> None:
    session.execute(
        update(m.Plan).where(m.Plan.id == plan_id).values(fork_count=m.Plan.fork_count + 1)
    )
