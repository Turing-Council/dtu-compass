"""``report_data_issue`` (FDB-01) and the feedback retention purge (FDB-04).

The only tool that writes so far. It stores one ``feedback`` row per report (anonymous: no IP, no
user agent), records the release the reporter saw, and best-effort pings a private Discord channel
(``FEEDBACK_DISCORD_WEBHOOK_URL``; nothing happens when it is unset and the URL is never logged).
Rate limit (SEC-03): campus NAT shares a few IPs, so DTU egress ranges
(``FEEDBACK_ALLOWLIST_CIDRS``) are exempt and every other IP gets a loose
``FEEDBACK_RATE_PER_HOUR`` (default 30), counted in memory per replica.
"""

import logging
import os
import threading
import time
from collections import deque
from datetime import timedelta
from typing import Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from dtuca.api.clientip import in_cidrs, parse_cidrs
from dtuca.catalogue.snapshot import DataAsOf
from dtuca.db.models import Feedback
from dtuca.domain.codes import normalise_code
from dtuca.tools.registry import ToolCtx, ToolError, tool

log = logging.getLogger(__name__)

MAX_NOTE_BYTES = 4 * 1024
RETENTION_DAYS = 90
_WINDOW_SECONDS = 3600.0
_MAX_TRACKED_IPS = 10_000
_TRIAGE_HINT_AT = 3  # reports on one (course, release) that make a triage hint (§3.2)


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ReportDataIssueIn(_Model):
    course_code: str = Field(max_length=10, description="The course the data is wrong for.")
    kind: Literal["schedule", "prereqs", "grades", "other"] = Field(
        description="What is wrong: the schedule (slots, periods), prerequisites, grades or "
        "evaluations, or anything else."
    )
    note: str | None = Field(
        default=None,
        max_length=MAX_NOTE_BYTES,
        description="What is wrong and what it should say, plain text, at most 4 KB. Do not "
        "include personal data.",
    )

    @field_validator("note")
    @classmethod
    def _note_bytes(cls, v: str | None) -> str | None:
        v = (v or "").strip() or None
        if v is not None and len(v.encode()) > MAX_NOTE_BYTES:
            raise ValueError("note is over 4 KB; shorten it")
        return v


class ReportDataIssueOut(_Model):
    report_id: str
    status: Literal["received"]
    course_code: str
    dataset_release_id: int
    data_as_of: DataAsOf
    next_steps: list[str]


# --- per-IP rate limit ---------------------------------------------------------------------

_hits: dict[str, deque[float]] = {}
_lock = threading.Lock()


def reset_rate_limit() -> None:
    with _lock:
        _hits.clear()


def retry_after(ip: str | None, now: float | None = None) -> int | None:
    """Seconds until ``ip`` may report again; ``None`` when this call is allowed (and counted)."""
    if ip and in_cidrs(ip, parse_cidrs(os.environ.get("FEEDBACK_ALLOWLIST_CIDRS", ""))):
        return None
    limit = int(os.environ.get("FEEDBACK_RATE_PER_HOUR", "30"))
    t = time.monotonic() if now is None else now
    with _lock:
        if len(_hits) > _MAX_TRACKED_IPS:  # shortcut: cleared when full, upgrade with real traffic
            _hits.clear()
        window = _hits.setdefault(ip or "unknown", deque())
        while window and window[0] <= t - _WINDOW_SECONDS:
            window.popleft()
        if len(window) >= limit:
            return int(window[0] + _WINDOW_SECONDS - t) + 1
        window.append(t)
    return None


# --- Discord -------------------------------------------------------------------------------


def _post_webhook(url: str, text: str) -> None:
    try:
        r = httpx.post(url, json={"content": text, "allowed_mentions": {"parse": []}}, timeout=5)
        if r.status_code >= 400:
            log.warning("feedback webhook answered %s", r.status_code)
    except Exception as e:  # best effort; the message of an httpx error contains the URL
        log.warning("feedback webhook failed: %s", type(e).__name__)


def notify(text: str) -> None:
    """Fire and forget: a daemon thread, so a slow Discord never delays the reporter."""
    if url := os.environ.get("FEEDBACK_DISCORD_WEBHOOK_URL"):
        threading.Thread(target=_post_webhook, args=(url, text[:1900]), daemon=True).start()


# --- the tool ------------------------------------------------------------------------------


@tool(
    "report_data_issue",
    """
    Report that the catalogue shows wrong or missing data for a course: `kind` schedule (slots,
    periods, exam), prereqs, grades (grades or evaluations) or other, with an optional `note` (what
    is wrong and what it should say, plain text, at most 4 KB, no personal data). Anonymous, no
    account; the report goes to the maintainers together with the data release you were looking
    at. Use it only when you are sure the catalogue differs from the source (kurser.dtu.dk,
    karakterer.dtu.dk), once per problem. Returns `report_id`.
    Limits: a loose per-IP limit; a 429 `rate_limited` says when to retry.
    Typical sequence: get_courses -> notice a mismatch -> report_data_issue.
    """,
    annotations={
        "readOnlyHint": False,
        "destructiveHint": False,
        "idempotentHint": False,
        "openWorldHint": False,
    },
    cost=3,
    http="POST",
)
def report_data_issue(ctx: ToolCtx, inp: ReportDataIssueIn) -> ReportDataIssueOut:
    code = normalise_code(inp.course_code)
    if code is None or code not in ctx.snapshot.all_codes:
        raise ToolError(
            "course_not_found",
            f"No course with code {inp.course_code!r} in release {ctx.snapshot.release_id}.",
            "Find the code with search_courses or get_courses, then report it.",
            status=404,
        )
    if wait := retry_after(ctx.client_ip):
        raise ToolError(
            "rate_limited",
            "Too many reports from this address.",
            f"Wait about {wait // 60 + 1} minutes, then report again; one report per problem is "
            "enough.",
            status=429,
            extra={"retry_after_seconds": wait},
        )
    release = ctx.snapshot.release_id
    with ctx.db() as session, session.begin():
        row = Feedback(
            source=ctx.source,
            category="data_issue",
            course_code=code,
            dataset_release_id=release,
            message=inp.note,
            context={"kind": inp.kind},
        )
        session.add(row)
        session.flush()
        report_id = str(row.id)
        count = _reports_for(session, code, release)
    hint = f" ({count} reports on this course in this release)" if count >= _TRIAGE_HINT_AT else ""
    note = f": {inp.note[:300]}" if inp.note else ""
    notify(f"Data issue {report_id}: {code} {inp.kind}, rel {release}, {ctx.source}{hint}{note}")
    return ReportDataIssueOut(
        report_id=report_id,
        status="received",
        course_code=code,
        dataset_release_id=release,
        data_as_of=ctx.data_as_of,
        next_steps=["Thanks. Nothing more to do; do not report the same problem again."],
    )


def _reports_for(session: Session, code: str, release: int) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(Feedback)
            .where(
                Feedback.course_code == code,
                Feedback.dataset_release_id == release,
                Feedback.category == "data_issue",
            )
        )
        or 0
    )


def purge_feedback(session: Session, days: int = RETENTION_DAYS) -> int:
    """FDB-04: delete whole rows older than ``days`` or closed (resolved, wontfix); the count."""
    result = session.execute(
        delete(Feedback).where(
            or_(
                Feedback.created_at < func.now() - timedelta(days=days),
                Feedback.status.in_(("resolved", "wontfix")),
            )
        )
    )
    session.commit()
    return result.rowcount  # type: ignore[attr-defined, no-any-return]
