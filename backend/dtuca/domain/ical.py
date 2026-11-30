"""iCal (RFC 5545) of a plan's weekly slots (PLAN-08, AGT-02; 02-architecture §5 ``export_plan``).

Pure: the caller hands in the plan, the catalogue view, the teaching-period dates and the current
time (for DTSTAMP). One weekly recurring VEVENT per slot block, per 13-week term of a planned or
enrolled item (passed and failed items are history). Rules:

- Only autumn and spring have weekly slots; a term without known dates, a 3-week period and a
  course with no known schedule are listed in ``skipped``, never guessed.
- Alternative schedules (``schedule_groups``): blocks every alternative uses are exported as
  normal events; blocks only some alternatives use are exported ``TENTATIVE`` and their SUMMARY
  says "(alternative schedule)", so the student keeps the one they attend.
- Times are Europe/Copenhagen wall-clock times with a VTIMEZONE; weeks inside a break (autumn
  holiday, Easter, Ascension) are ``EXDATE``s. A date that follows another weekday's schedule
  (``TeachingTerm.moves``, e.g. Tue 11 May 2027 = Thursday) drops that date's own slots
  (``EXDATE``) and adds the slots of the weekday it takes over (``RDATE``).
- Every text value is escaped and every line folded at 75 octets, so no plan or course text can
  add a property or an event.
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from dtuca.domain.plan import CatalogueView, Plan, PlanItem, Status, item_terms, slot_alternatives
from dtuca.domain.slots import SLOT_TIMES, WEEK, Weekday
from dtuca.domain.terms import Period

TZID = "Europe/Copenhagen"
UID_DOMAIN = "dtu-compass"
_CONTROL = re.compile(
    r"[\x00-\x08\x0b-\x1f\x7f\x85\u2028\u2029]"
)  # controls but tab; newlines go first

_VTIMEZONE = (
    "BEGIN:VTIMEZONE",
    f"TZID:{TZID}",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
)


@dataclass(frozen=True, slots=True)
class TeachingTerm:
    """The 13-week period of a term: first and last day (inclusive) and the breaks inside it, and
    the days that follow another weekday's schedule."""

    start: date
    end: date
    breaks: tuple[tuple[date, date], ...] = ()
    moves: tuple[tuple[date, Weekday], ...] = ()  # (date, weekday whose schedule it follows)


@dataclass(frozen=True, slots=True)
class Skipped:
    item_id: str
    code: str
    term: str
    reason: str  # unknown_course, unknown_term_dates, no_weekly_slots, schedule_unknown


@dataclass(frozen=True, slots=True)
class Ics:
    text: str
    events: int
    skipped: tuple[Skipped, ...]


def escape(value: str) -> str:
    """An RFC 5545 TEXT value: `\\`, `;`, `,` and newlines escaped, control characters dropped."""
    value = value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    value = value.replace("\r\n", "\\n").replace("\r", "\\n").replace("\n", "\\n")
    return _CONTROL.sub("", value)


def fold(line: str) -> str:
    """``line`` cut into physical lines of at most 75 octets (a continuation starts with a space);
    a multi-byte character is never split."""
    parts: list[str] = []
    cur, size = "", 0
    for ch in line:
        n = len(ch.encode())
        if size + n > (75 if not parts else 74):
            parts.append(cur)
            cur, size = "", 0
        cur, size = cur + ch, size + n
    parts.append(cur)
    return "\r\n ".join(parts)


def _local(day: date, hour: int) -> str:
    return f"{day:%Y%m%d}T{hour:02d}0000"


def _events(
    item: PlanItem,
    term: str,
    dates: TeachingTerm,
    blocks: list[tuple[str, bool]],
    summary: str,
    stamp: str,
    letter: str,
) -> list[list[str]]:
    out: list[list[str]] = []
    for block, tentative in blocks:
        st = SLOT_TIMES[letter + block]
        first = dates.start + timedelta(days=(WEEK.index(st.day) - dates.start.weekday()) % 7)
        if first > dates.end:
            continue
        count = (dates.end - first).days // 7 + 1
        week = [first + timedelta(weeks=n) for n in range(count)]
        gone = {d for d in week if any(a <= d <= b for a, b in dates.breaks)}
        gone |= {d for d in week if any(m == d for m, _ in dates.moves)}  # follows another day
        extra = [m for m, day in dates.moves if day is st.day and first <= m <= dates.end]
        lines = [
            "BEGIN:VEVENT",
            f"UID:{item.code}-{term}-{letter}{block}@{UID_DOMAIN}",
            f"DTSTAMP:{stamp}",
            f"DTSTART;TZID={TZID}:{_local(first, st.start)}",
            f"DTEND;TZID={TZID}:{_local(first, st.end)}",
            f"RRULE:FREQ=WEEKLY;COUNT={count}",
            *(f"EXDATE;TZID={TZID}:{_local(d, st.start)}" for d in sorted(gone)),
            *(f"RDATE;TZID={TZID}:{_local(d, st.start)}" for d in extra),
            f"SUMMARY:{escape(summary + (' (alternative schedule)' if tentative else ''))}",
            f"DESCRIPTION:{escape(f'Slot {letter}{block}, {term}.')}",
            *(["STATUS:TENTATIVE"] if tentative else []),
            "END:VEVENT",
        ]
        out.append(lines)
    return out


def build_ics(
    plan: Plan,
    view: CatalogueView,
    titles: Mapping[str, str | None],
    dates: Mapping[str, TeachingTerm],
    now: datetime,
    calendar_name: str | None = None,
) -> Ics:
    """The calendar of ``plan``; ``titles`` maps a course code to its title, ``dates`` a term
    (``2027-autumn``) to its teaching period."""
    stamp = now.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")
    skipped: list[Skipped] = []
    events: list[list[str]] = []
    seen: set[str] = set()
    for item in plan.items:
        info = view.get(item.code)
        if item.status in (Status.PASSED, Status.FAILED):
            continue
        if info is None:
            skipped.append(Skipped(item.item_id, item.code, str(item.start_term), "unknown_course"))
            continue
        for term in item_terms(item, info):
            if term.period not in (Period.AUTUMN, Period.SPRING):
                skipped.append(Skipped(item.item_id, item.code, str(term), "no_weekly_slots"))
                continue
            alts = slot_alternatives(info, term)
            if not alts:
                skipped.append(Skipped(item.item_id, item.code, str(term), "schedule_unknown"))
                continue
            if (period := dates.get(str(term))) is None:
                skipped.append(Skipped(item.item_id, item.code, str(term), "unknown_term_dates"))
                continue
            common = frozenset.intersection(*alts)
            blocks = sorted(
                (b, b not in common) for b in frozenset.union(*alts) if f"E{b}" in SLOT_TIMES
            )
            title = titles.get(item.code)
            summary = f"{item.code} {title}" if title else item.code
            letter = "E" if term.period is Period.AUTUMN else "F"
            for ev in _events(item, str(term), period, blocks, summary, stamp, letter):
                if ev[1] not in seen:  # the same course twice in a term is one event
                    seen.add(ev[1])
                    events.append(ev)
    head = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//DTU Compass//export_plan//EN",
        "CALSCALE:GREGORIAN",
        f"X-WR-CALNAME:{escape(calendar_name or 'DTU Compass plan')}",
        *_VTIMEZONE,
    ]
    lines = [*head, *(ln for ev in events for ln in ev), "END:VCALENDAR"]
    return Ics("".join(fold(ln) + "\r\n" for ln in lines), len(events), tuple(skipped))
