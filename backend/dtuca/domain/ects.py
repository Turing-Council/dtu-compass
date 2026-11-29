"""ECTS points (§5 #11)."""

import re

_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")


def parse_ects(raw: str | float | None) -> float | None:
    """Parse a DTU ECTS value; the comma is a decimal separator, never a thousands one.

    `"7,5"` -> 7.5 (v1 read it as 75 and divided by 10 to hide the error). Zero, negative or
    unparseable input -> `None`.
    """
    if raw is None:
        return None
    if isinstance(raw, int | float):
        value = float(raw)
    else:
        match = _NUMBER.search(raw)
        if match is None:
            return None
        value = float(match.group().replace(",", "."))
    return value if value > 0 else None
