"""Helpers for the sign-in tests: users, tokens, a snapshot and tool calls as a token holder."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any
from uuid import UUID

import httpx2
from catalogue.course_fixtures import FixedSnapshot
from catalogue.factories import offering, snapshot
from mcp import Client
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy.orm import Session, sessionmaker

from dtuca import auth
from dtuca.api.app import create_app
from dtuca.catalogue.snapshot import PrereqRef, Snapshot, StudyLineRec
from dtuca.db import models as m
from dtuca.tools import registry as reg
from dtuca.tools.registry import CallerKind, ToolCtx

PROGRAMME = "bsc-software-technology"
ORIGIN = "http://localhost"
BOTH = ("plans:read", "plans:write")


def make_snapshot() -> Snapshot:
    return snapshot(
        offering("01001", ects=5.0, offered_periods=("autumn",), slots=("E1A",)),
        offering("01002", ects=5.0, offered_periods=("spring",), slots=("F1A",)),
        offering("02110", ects=5.0, offered_periods=("autumn", "spring"), slots=("E2A", "F2A")),
        offering("42620", ects=5.0, offered_periods=("jan",), duration_weeks=3),
        offering(
            "02105",
            ects=5.0,
            offered_periods=("spring",),
            slots=("F2A",),
            prereqs=(PrereqRef(from_code="01001", kind="mandatory", group_id=1),),
        ),
        study_lines=(StudyLineRec(code=PROGRAMME, name="Software Technology", level="BSc"),),
        release_id=3,
    )


def make_user(
    f: sessionmaker[Session], scopes: tuple[str, ...] = BOTH, name: str = "Test Student"
) -> tuple[UUID, str]:
    """A user and one personal token (the plain value is only ever here)."""
    with f.begin() as s:
        user = auth.create_user(s, name)
        _, token = auth.create_token(s, user.id, "test", list(scopes))
        return user.id, token


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def ctx_for(snap: Snapshot, f: sessionmaker[Session], token: str) -> ToolCtx:
    base = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap, sessions=f)
    return auth.with_principal(base, auth.authenticate(f, f"Bearer {token}", ORIGIN))


async def call(snap: Snapshot, f: sessionmaker[Session], token: str, name: str, **args: Any) -> Any:
    """A tool call as the holder of ``token``; ``ToolError`` is raised as it is."""
    d = reg.REGISTRY.tools[name]
    return await reg.invoke(d, ctx_for(snap, f, token), reg.validate_input(d, args))


def add_plan(
    f: sessionmaker[Session],
    owner: UUID | None,
    items: list[tuple[str, str]] | None = None,
    *,
    title: str = "A plan",
    visibility: str = "private",
    slug: str | None = None,
    description: str | None = None,
    template_kind: str | None = None,
    hidden: bool = False,
    grades: bool = False,
    share_grades: bool = False,
    reviewed: bool = False,
    programme: str = PROGRAMME,
    start_term: str = "2027-autumn",
) -> str:
    """A plan row written directly (as another user's, a shared one, or a template)."""
    from datetime import UTC, datetime

    with f.begin() as s:
        plan = m.Plan(
            owner_id=owner,
            title=title,
            description=description,
            programme_code=programme,
            start_term=start_term,
            visibility=visibility,
            slug=slug,
            template_kind=template_kind,
            reviewed=reviewed,
            tags=["injected tag"],
            hidden_at=datetime.now(UTC) if hidden else None,
            share_grades=share_grades,
        )
        s.add(plan)
        s.flush()
        s.add_all(
            m.PlanItem(
                plan_id=plan.id,
                item_id=f"i{n}",
                course_code=code,
                start_term=term,
                status="passed" if grades else "planned",
                grade=10 if grades else None,
                position=n,
            )
            for n, (code, term) in enumerate(items or [], start=1)
        )
        s.add(
            m.PlanVersion(plan_id=plan.id, version=1, items_json=[], meta_json={}, actor_kind="web")
        )
        return str(plan.id)


@asynccontextmanager
async def mcp_client(
    snap: Snapshot | None, f: sessionmaker[Session], token: str | None
) -> AsyncIterator[Client]:
    """The SDK's client on ``/mcp`` of the app in-process, sending ``token`` as a bearer."""
    app = create_app(FixedSnapshot(snap), sessions=f)
    async with app.router.lifespan_context(app):
        http = httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app), headers=bearer(token) if token else {}
        )
        async with http, Client(streamable_http_client(f"{ORIGIN}/mcp", http_client=http)) as c:
            yield c
