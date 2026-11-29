"""Department from the course-code prefix (CAT-10), the v1 grouping: some prefixes share one
department (10 and 56 are both Physics), so ``department_code`` is the first prefix of the group.
Prefixes not listed are partner-university courses (``PARTNER``)."""

import re

PARTNER = "PARTNER"

_GROUPS = (
    ("01",),
    ("02",),
    ("10", "56"),
    ("12",),
    ("22",),
    ("23", "CB"),
    ("25",),
    ("26",),
    ("27", "29"),
    ("28", "88"),
    ("30",),
    ("31",),
    ("34",),
    ("41",),
    ("42", "38"),
    ("46", "63"),
    ("47",),
    ("62", "MA", "LY"),
    ("KU",),
)
DEPARTMENT_BY_PREFIX = {p: group[0] for group in _GROUPS for p in group}

_LEADING_CODE = re.compile(r"^[A-Za-z0-9]{2}\s+")


def department_code(course_code: str) -> str:
    return DEPARTMENT_BY_PREFIX.get(course_code[:2].upper(), PARTNER)


def scraped_department_name(raw: str | None) -> str | None:
    """``"01 Department of Applied Mathematics ..."`` -> the name without its leading code."""
    text = (raw or "").split("\n", 1)[0].strip()
    return _LEADING_CODE.sub("", text) or None
