"""export_plan's calendar (PLAN-08): recurrence, breaks, alternatives, skips and text safety."""

from datetime import UTC, date, datetime
from typing import Any

from icalendar import Calendar

from dtuca.domain.ical import Ics, TeachingTerm, build_ics, escape, fold
from dtuca.domain.plan import CourseInfo, Plan, PlanItem, Status
from dtuca.domain.terms import parse_term

NOW = datetime(2026, 12, 1, 9, 30, tzinfo=UTC)
AUTUMN = TeachingTerm(
    date(2027, 8, 30), date(2027, 12, 3), ((date(2027, 10, 18), date(2027, 10, 22)),)
)
DATES = {"2027-autumn": AUTUMN}


def item(code: str, term: str, item_id: str = "i1", **kw: Any) -> PlanItem:
    t = parse_term(term)
    assert t is not None
    return PlanItem(item_id, code, t, **kw)


def export(items: list[PlanItem], infos: list[CourseInfo], title: str | None = None) -> Ics:
    view = {i.code: i for i in infos}
    titles = {i.code: f"Title {i.code}" for i in infos}
    return build_ics(Plan(tuple(items)), view, titles, DATES, NOW, title)


def events(text: str) -> list[Any]:
    return list(Calendar.from_ical(text).walk("VEVENT"))


def test_weekly_event_has_the_right_start_count_and_break() -> None:
    out = export([item("01001", "2027-autumn")], [CourseInfo("01001", slots=("E2A",))])
    (ev,) = events(out.text)
    assert out.events == 1 and not out.skipped
    start = ev["DTSTART"].dt
    assert start.tzinfo is not None and start.replace(tzinfo=None) == datetime(2027, 8, 30, 13, 0)
    assert ev["DTEND"].dt.hour == 17
    assert ev["RRULE"]["COUNT"] == [14]  # Mon 30 Aug to Mon 29 Nov
    assert [d.dt.date() for d in ev["EXDATE"].dts] == [date(2027, 10, 18)]
    assert ev["SUMMARY"] == "01001 Title 01001" and ev["UID"] == "01001-2027-autumn-E2A@dtu-compass"
    assert ev["DTSTAMP"].dt == NOW
    assert "BEGIN:VTIMEZONE\r\nTZID:Europe/Copenhagen" in out.text


def test_skips_are_reported_never_guessed() -> None:
    infos = [
        CourseInfo("01001", slots=("F2A",)),
        CourseInfo("01002"),
        CourseInfo("01003", slots=("E1A",)),
    ]
    items = [
        item("01001", "2026-spring", "a"),  # no dates for that term
        item("01002", "2027-autumn", "b"),  # no schedule
        item("01003", "2028-jan", "c"),  # 3-week period
        item("09999", "2027-autumn", "d"),  # not in the catalogue
        item("01003", "2027-autumn", "e", status=Status.PASSED),  # history: left out silently
    ]
    out = export(items, infos)
    assert out.events == 0
    assert [(s.item_id, s.reason) for s in out.skipped] == [
        ("a", "unknown_term_dates"),
        ("b", "schedule_unknown"),
        ("c", "no_weekly_slots"),
        ("d", "unknown_course"),
    ]
    Calendar.from_ical(out.text)  # still a valid calendar


def test_alternatives_share_normal_events_and_the_rest_is_tentative() -> None:
    info = CourseInfo(
        "01001",
        slots=("E1A", "E2A", "E3A"),
        schedule_groups=(("E1A", "E2A"), ("E1A", "E3A")),
    )
    out = export([item("01001", "2027-autumn")], [info])
    by_slot = {str(e["UID"]).split("@")[0].rsplit("-", 1)[1]: e for e in events(out.text)}
    assert set(by_slot) == {"E1A", "E2A", "E3A"}
    assert "STATUS" not in by_slot["E1A"] and by_slot["E1A"]["SUMMARY"] == "01001 Title 01001"
    assert by_slot["E2A"]["STATUS"] == by_slot["E3A"]["STATUS"] == "TENTATIVE"
    assert str(by_slot["E2A"]["SUMMARY"]).endswith("(alternative schedule)")


def test_a_course_twice_in_a_term_is_one_event() -> None:
    info = CourseInfo("01001", slots=("E1A",))
    both = [item("01001", "2027-autumn", "a"), item("01001", "2027-autumn", "b")]
    assert export(both, [info]).events == 1


def test_user_text_cannot_add_properties_or_events() -> None:
    evil = "x\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:evil\nATTENDEE:mailto:a@b.c;,\\"
    out = export([item("01001", "2027-autumn")], [CourseInfo("01001", slots=("E1A",))], evil)
    assert out.events == 1 and len(events(out.text)) == 1
    assert out.text.count("\r\nBEGIN:VEVENT") == 1 and "\r\nATTENDEE" not in out.text
    cal = Calendar.from_ical(out.text)
    assert str(cal["X-WR-CALNAME"]) == escape(evil)  # one property, no raw newline


def test_escape_and_fold() -> None:
    assert escape("a;b,c\\d\r\ne" + chr(0x2028) + "f\x00") == "a\\;b\\,c\\\\d\\nef"
    line = "SUMMARY:" + "å" * 100
    physical = fold(line).split("\r\n")
    assert all(len(p.encode()) <= 75 for p in physical) and len(physical) > 1
    assert all(p.startswith(" ") for p in physical[1:])
    assert "".join(p[1:] if n else p for n, p in enumerate(physical)) == line
