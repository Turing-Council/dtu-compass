"""DTU schedule slots (CAT-02 area, PLAN-12, §5 #12) parsed from the "Schedule" field text.

Slots are `E1A`..`E5B`, `E7` (autumn) and `F1A`..`F5B`, `F7` (spring); the 3-week periods are
January, June, July and August. Input looks like `Autumn E2A (Mon 13-17)`, `F2A (Tues 13-17)`,
`Spring F1 (Mon 8-12, Thurs 13-17)` (= F1A + F1B), `E7 (Tues 18-22)` or `June`.
"""

import re
from dataclasses import dataclass

from dtuca.domain.terms import Period

_SLOT = re.compile(
    r"(?<![A-Za-z0-9])(?:(?P<season>(?i:spring|autumn|fall))\s+)?"
    r"(?P<letter>[EF])(?P<block>[1-5][AB]?|7)(?![A-Za-z0-9])"
    r"(?:\s*\((?P<times>[^)]*)\))?"
)
_PERIOD_WORDS = (
    (Period.AUTUMN, re.compile(r"\b(?:autumn|fall|efterår)\b", re.IGNORECASE)),
    (Period.JAN, re.compile(r"\bjan(?:uary|uar)?\b", re.IGNORECASE)),
    (Period.SPRING, re.compile(r"\b(?:spring|forår)\b", re.IGNORECASE)),
    (Period.JUN, re.compile(r"\bjun(?:e|i)?\b", re.IGNORECASE)),
    (Period.JUL, re.compile(r"\bjul(?:y|i)?\b", re.IGNORECASE)),
    (Period.AUG, re.compile(r"\baug(?:ust)?\b", re.IGNORECASE)),
)
_SPECIAL = re.compile(r"special\s+schedule|off\s*schedule", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class Slot:
    """A weekly timetable slot such as `F2A`."""

    code: str  # `E1A`, `F7`: season letter + block
    period: Period  # AUTUMN for `E`, SPRING for `F`
    time_text: str | None  # `Mon 8-12` as written by DTU, if given


@dataclass(frozen=True, slots=True)
class Schedule:
    """Everything recognised in a schedule text."""

    slots: tuple[Slot, ...]
    periods: tuple[Period, ...]  # seasons / 3-week periods mentioned, chronological
    special: bool  # "Special schedule" / offschedule

    @property
    def is_unknown(self) -> bool:
        """Nothing recognised: show "schedule unknown", never block (PLAN-12)."""
        return not (self.slots or self.periods or self.special)


def _expand(block: str, times: str | None) -> list[tuple[str, str | None]]:
    """`("1", "Mon 8-12, Thurs 13-17")` -> `[("1A", "Mon 8-12"), ("1B", "Thurs 13-17")]`."""
    if block != "7" and len(block) == 1:  # combined A+B form
        chunks = [c.strip() for c in times.split(",")] if times else []
        pair = chunks if len(chunks) == 2 else [None, None]
        return [(f"{block}A", pair[0] or None), (f"{block}B", pair[1] or None)]
    return [(block, (times or "").strip() or None)]


def parse_schedule(text: str | None) -> Schedule | None:
    """Parse a DTU schedule text; `None` when there is no text at all.

    The season is taken from an explicit `Spring`/`Autumn` word next to the slot, otherwise from
    the slot letter, and the code is rewritten to match: `Spring E7` is `F7` (§5 #12; v1 produced
    `Spring F7` but compared against `Spring E7`, so the spring evening slot never matched).
    """
    if text is None or not text.strip():
        return None
    slots: dict[str, Slot] = {}
    periods: set[Period] = set()
    for match in _SLOT.finditer(text):
        word = match["season"]
        spring = word.lower() == "spring" if word else match["letter"] == "F"
        period = Period.SPRING if spring else Period.AUTUMN
        for block, time_text in _expand(match["block"], match["times"]):
            code = f"{'F' if spring else 'E'}{block}"
            slots.setdefault(code, Slot(code, period, time_text))
        periods.add(period)
    periods.update(period for period, pattern in _PERIOD_WORDS if pattern.search(text))
    return Schedule(
        slots=tuple(slots.values()),
        periods=tuple(sorted(periods, key=list(Period).index)),
        special=bool(_SPECIAL.search(text)),
    )
