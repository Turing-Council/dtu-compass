import pytest

from dtuca.domain.slots import SLOT_TIMES, WEEK, Weekday, parse_schedule, slot_time
from dtuca.domain.terms import Period


def _codes(text: str) -> list[str]:
    schedule = parse_schedule(text)
    assert schedule is not None
    return [s.code for s in schedule.slots]


def test_plain_slots_with_times() -> None:
    schedule = parse_schedule("F2A (Tues 13-17)")
    assert schedule is not None
    assert [(s.code, s.period, s.time_text) for s in schedule.slots] == [
        ("F2A", Period.SPRING, "Tues 13-17")
    ]
    assert schedule.periods == (Period.SPRING,)


def test_autumn_evening() -> None:
    schedule = parse_schedule("E7 (Tues 18-22)")
    assert schedule is not None
    assert [s.code for s in schedule.slots] == ["E7"]
    assert schedule.periods == (Period.AUTUMN,)


def test_bug12_spring_evening_slot_matches() -> None:
    # v1 built "Spring F7" but compared it with "Spring E7", so it never matched.
    for text in ("Spring F7 (Tues 18-22)", "Spring E7 (Tues 18-22)", "F7 (Tues 18-22)"):
        schedule = parse_schedule(text)
        assert schedule is not None
        assert [(s.code, s.period) for s in schedule.slots] == [("F7", Period.SPRING)]
        assert schedule.periods == (Period.SPRING,)


def test_bug12_autumn_not_double_prefixed() -> None:
    schedule = parse_schedule("Autumn E7 (Tues 18-22)")
    assert schedule is not None
    assert [s.code for s in schedule.slots] == ["E7"]
    assert schedule.periods == (Period.AUTUMN,)


def test_combined_slot_expands_to_a_and_b() -> None:
    schedule = parse_schedule("Spring F1 (Mon 8-12, Thurs 13-17)")
    assert schedule is not None
    assert [(s.code, s.time_text) for s in schedule.slots] == [
        ("F1A", "Mon 8-12"),
        ("F1B", "Thurs 13-17"),
    ]


def test_combined_slot_without_two_times() -> None:
    schedule = parse_schedule("Autumn E3")
    assert schedule is not None
    assert [(s.code, s.time_text) for s in schedule.slots] == [("E3A", None), ("E3B", None)]


def test_multiple_slots_and_both_seasons() -> None:
    assert _codes("Autumn E2A (Mon 13-17) and E2B (Thurs 8-12)") == ["E2A", "E2B"]
    schedule = parse_schedule("Spring F4A (Tues 13-17)  Autumn E4A (Tues 13-17)")
    assert schedule is not None
    assert [s.code for s in schedule.slots] == ["F4A", "E4A"]
    assert schedule.periods == (Period.AUTUMN, Period.SPRING)


def test_duplicate_slots_collapse() -> None:
    assert _codes("F2A (Tues 13-17) F2A (Tues 13-17)") == ["F2A"]


@pytest.mark.parametrize(
    ("text", "period"),
    [
        ("January", Period.JAN),
        ("3-week period in June", Period.JUN),
        ("July", Period.JUL),
        ("August", Period.AUG),
        ("januar", Period.JAN),
        ("Spring", Period.SPRING),
        ("Efterår", Period.AUTUMN),
    ],
)
def test_periods_without_slots(text: str, period: Period) -> None:
    schedule = parse_schedule(text)
    assert schedule is not None
    assert schedule.slots == ()
    assert schedule.periods == (period,)
    assert not schedule.is_unknown


def test_multiple_periods_are_chronological() -> None:
    schedule = parse_schedule("Spring + June")
    assert schedule is not None
    assert schedule.periods == (Period.SPRING, Period.JUN)
    schedule = parse_schedule("Autumn and January")
    assert schedule is not None
    assert schedule.periods == (Period.AUTUMN, Period.JAN)


def test_special_and_unknown() -> None:
    special = parse_schedule("Special schedule")
    assert special is not None
    assert special.special
    assert not special.is_unknown
    unknown = parse_schedule("To be announced")
    assert unknown is not None
    assert unknown.is_unknown
    assert parse_schedule(None) is None
    assert parse_schedule("  ") is None


_DAY = {"mon": "mon", "tues": "tue", "wed": "wed", "thurs": "thu", "fri": "fri"}


@pytest.mark.parametrize(
    "text",
    [
        "Spring F1 (Mon 8-12, Thurs 13-17)",
        "Autumn E2A (Mon 13-17) and E2B (Thurs 8-12)",
        "E3 (Tues 8-12, Fri 13-17)",  # from tests/fixtures/pipeline course pages
        "F2B (Thurs 8-12)",
        "E5A (Wed 8-12)",
        "E1B (Thurs 13-17)",
        "Spring F4A (Tues 13-17)  Autumn E4A (Tues 13-17)",
        "E7 (Tues 18-22)",
    ],
)
def test_slot_table_agrees_with_dtu_schedule_texts(text: str) -> None:
    schedule = parse_schedule(text)
    assert schedule is not None and schedule.slots
    for slot in schedule.slots:
        assert slot.time_text is not None
        day, hours = slot.time_text.lower().split()
        expected = slot_time(slot.code)
        assert expected is not None
        assert (expected.day, f"{expected.start}-{expected.end}") == (Weekday(_DAY[day]), hours)


def test_slot_table_is_complete_and_season_independent() -> None:
    letters = ("1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B", "5A", "5B", "7")
    assert set(SLOT_TIMES) == {f"{s}{b}" for s in "EF" for b in letters}
    assert all(SLOT_TIMES[f"E{b}"] == SLOT_TIMES[f"F{b}"] for b in letters)
    # eleven distinct blocks: no two slots share a weekday and time
    assert len({(t.day, t.start) for t in SLOT_TIMES.values()}) == 11
    assert slot_time(" f2b ") == SLOT_TIMES["F2B"]
    assert slot_time("E6") is None and slot_time("June") is None


def test_slot_order_follows_the_week() -> None:
    assert WEEK[0] is Weekday.MON
    blocks = sorted({c[1:] for c in SLOT_TIMES}, key=lambda b: SLOT_TIMES[f"E{b}"].order)
    assert blocks == ["1A", "2A", "3A", "4A", "7", "5A", "5B", "2B", "1B", "4B", "3B"]
