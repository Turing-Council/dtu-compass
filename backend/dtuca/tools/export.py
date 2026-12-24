"""``export_plan``: iCal of a plan's weekly slots (PLAN-08, AGT-02, 02-architecture §5).

Stateless and ``POST`` like ``validate_plan`` (a plan never appears in a URL). The calendar logic is
``dtuca.domain.ical``; this module decodes the plan, reads the checked-in teaching dates
(``dtuca/catalogue/academic_calendar.json``) and supplies the clock.
"""

import json
from dataclasses import asdict
from datetime import UTC, date, datetime
from functools import cache
from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from dtuca.catalogue.fit import course_info
from dtuca.catalogue.snapshot import DataAsOf
from dtuca.domain.ical import TeachingTerm, build_ics
from dtuca.domain.plan import extras_json
from dtuca.domain.slots import Weekday
from dtuca.tools.plan_codec import MAX_LINK_CHARS
from dtuca.tools.plans import (
    _UNTRUSTED,
    PlanExtras,
    PlanJsonIn,
    decode_plan_link,
    normalise_plan,
)
from dtuca.tools.registry import ToolCtx, tool

CALENDAR_FILE = Path(__file__).parent.parent / "catalogue" / "academic_calendar.json"


@cache
def teaching_terms() -> dict[str, TeachingTerm]:
    """Teaching periods by term (`2027-autumn`) from the checked-in calendar file."""
    raw = json.loads(CALENDAR_FILE.read_text(encoding="utf-8"))["terms"]
    return {
        term: TeachingTerm(
            date.fromisoformat(v["start"]),
            date.fromisoformat(v["end"]),
            tuple((date.fromisoformat(a), date.fromisoformat(b)) for a, b in v["breaks"]),
            tuple(
                (date.fromisoformat(m["date"]), Weekday(m["schedule_of"]))
                for m in v.get("moves", [])
            ),
        )
        for term, v in raw.items()
    }


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ExportPlanIn(_Model):
    plan_json: PlanJsonIn | None = Field(
        default=None, description="The plan as JSON. Give exactly one of plan_json and plan_link."
    )
    plan_link: str | None = Field(
        default=None,
        max_length=MAX_LINK_CHARS,
        description="A plan link (`.../plan/import#v1.<payload>`) or just the `v1.<payload>` part.",
    )
    format: Literal["ics"] = Field(
        default="ics", description="Only ics (iCalendar, RFC 5545) is offered."
    )

    @model_validator(mode="after")
    def _exactly_one(self) -> Self:
        if (self.plan_json is None) == (self.plan_link is None):
            raise ValueError("give exactly one of plan_json and plan_link")
        return self


class SkippedTermOut(_Model):
    item_id: str
    code: str
    term: str
    reason: Literal["unknown_term_dates", "no_weekly_slots", "schedule_unknown", "unknown_course"]


class ExportPlanOut(PlanExtras):
    """``thesis`` is the plan's, for the caller to mention: it is not in ``ics``."""

    release_id: int
    data_as_of: DataAsOf
    format: Literal["ics"]
    ics: str = Field(
        description="The calendar, RFC 5545 text with CRLF line ends. Save it as a .ics file."
    )
    event_count: int = Field(description="Recurring events in `ics` (one per weekly slot).")
    skipped_terms: list[SkippedTermOut] = Field(
        description="Item terms left out, with the reason: unknown_term_dates (no official dates "
        "for that term), no_weekly_slots (a 3-week period), schedule_unknown (the course lists "
        "no slots), unknown_course."
    )
    next_steps: list[str]


@tool(
    "export_plan",
    f"""
    Export a study plan as an iCalendar (.ics, RFC 5545) of its weekly teaching slots: one weekly
    recurring event per slot of each planned or enrolled course in autumn and spring terms,
    in Europe/Copenhagen time, from DTU's official 13-week period dates, skipping the autumn
    holiday, Easter and Ascension. Passed and failed courses are not exported.
    Input: exactly one of `plan_json` (as for validate_plan) or `plan_link` (a make_plan_link
    URL), and `format` (only `ics`). `plan_id` (your own saved plans) is not supported yet.
    Returns `ics` (the file text) and `event_count`. `skipped_terms` lists what could not be
    exported and why: terms with no official dates yet (only autumn 2026 to spring 2029 are
    known), 3-week periods (no weekly slots), and courses whose schedule is unknown. When a
    course lists alternative schedules, the slots every alternative shares are normal events and
    the others are marked TENTATIVE and "(alternative schedule)": the student keeps the one they
    attend. A master's thesis has no weekly slots: it is not in the calendar and comes back as
    `thesis`. Nothing is stored.
    Typical sequence: validate_plan -> export_plan, then give the student the `ics` as a file.
    {_UNTRUSTED}
    """,
    cost=2,
    http="POST",
)
def export_plan(ctx: ToolCtx, inp: ExportPlanIn) -> ExportPlanOut:
    snap = ctx.snapshot
    raw = inp.plan_json or decode_plan_link(inp.plan_link or "")
    plan = normalise_plan(snap, raw)
    view = {i.code: course_info(snap.latest[i.code]) for i in plan.items if i.code in snap.latest}
    titles = {c: o.title_en or o.title_da for c, o in snap.latest.items() if c in view}
    ics = build_ics(plan, view, titles, teaching_terms(), datetime.now(UTC), raw.title)
    steps = ["Save `ics` as a .ics file and import it in a calendar app."]
    if not ics.events:
        steps = [
            "Nothing to export: see skipped_terms, or plan planned courses in autumn or spring."
        ]
    if t := plan.extras.thesis:
        steps.append(
            f"The master's thesis ({t.ects:g} ECTS from {t.start_term}) has no weekly slots, so it "
            "is not in the calendar: tell the student."
        )
    return ExportPlanOut(
        release_id=snap.release_id,
        data_as_of=ctx.data_as_of,
        format="ics",
        ics=ics.text,
        event_count=ics.events,
        skipped_terms=[SkippedTermOut(**asdict(s)) for s in ics.skipped],
        next_steps=steps,
        **extras_json(plan.extras),
    )
