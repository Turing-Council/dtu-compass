"""Regression tests for the v1 bugs of requirements §5 that live in the domain (DQ-03): #17.
(#4, #9..#13 and #19 are in the neighbouring test files.) Index: docs/parity/regressions.md."""

import pytest

from dtuca.domain.slots import parse_schedule
from dtuca.domain.terms import Period


@pytest.mark.parametrize("text", ["Special schedule", "Off schedule", "offschedule"])
def test_bug17_off_schedule_is_its_own_flag_not_a_slot_or_a_period(text: str) -> None:
    """v1 used the key ``offschedule`` in two categories (timetable placement and semester
    period) and the query parser could not tell them apart. Here it is one boolean."""
    schedule = parse_schedule(text)
    assert schedule is not None
    assert schedule.special and not schedule.slots and not schedule.periods


def test_bug17_a_real_period_or_slot_is_never_off_schedule() -> None:
    january = parse_schedule("January")
    assert january is not None and january.periods == (Period.JAN,) and not january.special
    slot = parse_schedule("Spring F2A (Tues 13-17)")
    assert slot is not None and [s.code for s in slot.slots] == ["F2A"] and not slot.special
    both = parse_schedule("Special schedule, July")
    assert both is not None and both.special and both.periods == (Period.JUL,)
