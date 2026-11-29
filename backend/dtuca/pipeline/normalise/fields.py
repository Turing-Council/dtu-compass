"""Scalar normalisers for the course-page info table (CAT-01, CAT-10, CAT-17, PLAN-12).

Each function is pure and takes DTU's raw text (``None`` = the row is absent). Canonical values
match what ``dtuca.catalogue`` facets expect: ``Danish``/``English``, ``BSc``/``MSc``/``BEng``/
``PhD``, ``Lyngby``/``Ballerup``/``Other``, ``Written``/``Oral``/``Report``, ``7-step``/
``pass/fail``, ``Internal``/``External``, period values from ``dtuca.domain.terms.Period``.
"""

import itertools
import re
from dataclasses import dataclass
from html import escape

from dtuca.domain.codes import normalise_code
from dtuca.domain.slots import SLOT_TIMES
from dtuca.domain.terms import Period

# CAT-11: these must never be stored as a value.
SENTINELS = frozenset({"none", "no data", "no_data", "no data available", "n/a", "-", "\u2013"})
_TAGS = re.compile(r"<[^>]+>")


def clean(text: str | None) -> str | None:
    """Trimmed text, or ``None`` for empty text and for the placeholder strings v1 stored."""
    if text is None:
        return None
    text = text.strip()
    return None if not text or text.casefold() in SENTINELS else text


def clean_html(html: str | None) -> str | None:
    """Same for sanitised HTML: a section that is only a placeholder becomes ``None``."""
    if html is None:
        return None
    return None if clean(_TAGS.sub("", html)) is None else html.strip()


def plain_to_html(text: str | None) -> str | None:
    """Escape scraped plain text so it is safe as an HTML section; newlines become ``<br>``."""
    text = clean(text)
    return None if text is None else escape(text).replace("\n", "<br>")


def first_line(text: str | None) -> str | None:
    return clean(text.split("\n", 1)[0]) if text else None


def languages(raw: str | None) -> list[str]:
    text = (raw or "").casefold()
    return [lang for lang in ("Danish", "English") if lang.casefold() in text]


# Order matters: the longer / more specific patterns first. BScMSc -> MSc, Deltidsdiplom -> BEng,
# Part-time master -> MSc (CAT-01).
_LEVELS = (
    (re.compile(r"bsc\s*msc", re.I), "MSc"),
    (re.compile(r"deltidsdiplom", re.I), "BEng"),
    (re.compile(r"part-?\s*time\s+master", re.I), "MSc"),
    (re.compile(r"\bph\.?\s*d\b", re.I), "PhD"),
    (re.compile(r"\bb\.?\s*eng\b", re.I), "BEng"),
    (re.compile(r"\bbsc\b", re.I), "BSc"),
    (re.compile(r"\bmsc\b", re.I), "MSc"),
)
_LEVEL_ORDER = ("BSc", "MSc", "BEng", "PhD")


def levels(raw: str | None) -> list[str]:
    """Course levels from the "Course type" row (first line: later lines are free text)."""
    text = first_line(raw) or ""
    found = {level for pattern, level in _LEVELS if pattern.search(text)}
    return [lv for lv in _LEVEL_ORDER if lv in found]


def campus(location: str | None) -> str | None:
    text = clean(location)
    if text is None:
        return None
    for name in ("Lyngby", "Ballerup"):
        if f"campus {name}".casefold() in text.casefold():
            return name
    return "Other"


def grading_and_examiner(raw: str | None) -> tuple[str | None, str | None]:
    """``"7 step scale , external examiner"`` -> (``"7-step"``, ``"External"``)."""
    text = (raw or "").casefold()
    scale = "7-step" if "7 step" in text else "pass/fail" if "pass" in text else None
    examiner = "Internal" if "internal" in text else "External" if "external" in text else None
    return scale, examiner


def exam_forms(raw: str | None) -> list[str]:
    """``Written``/``Oral``/``Report`` from the first line of "Type of assessment" (v1 grouping:
    evaluations of experiments/exercises and dissertations count as a report hand-in)."""
    text = (first_line(raw) or "").casefold()
    found = {
        form
        for needle, form in (
            ("written", "Written"),
            ("oral", "Oral"),
            ("report", "Report"),
            ("dissertation", "Report"),
            ("evaluation of", "Report"),
        )
        if needle in text
    }
    return [f for f in ("Written", "Oral", "Report") if f in found]


def aids(raw: str | None) -> str | None:
    text = (first_line(raw) or "").casefold()
    for prefix, name in (
        ("no aid", "No aid"),
        ("all aid", "All aid"),
        ("written works of reference", "Written works of reference"),
    ):
        if text.startswith(prefix):
            return name
    return None


_EXAM_SLOT = re.compile(r"^([EF](?:[1-5][AB]|7))\b", re.I)


def exam_slot(date_raw: str | None) -> str | None:
    """``"F2B"`` -> ``F2B``; "Exam in January", "Ongoing evaluation" ... -> ``None``."""
    match = _EXAM_SLOT.match((date_raw or "").strip())
    slot = match.group(1).upper() if match else None
    return slot if slot in SLOT_TIMES else None


@dataclass(frozen=True, slots=True)
class Duration:
    weeks: int | None  # total; None when unknown or alternatives
    parts: int | None  # periods one run takes ("13 weeks + 3 weeks", "26 weeks" -> 2); None unknown
    alternatives: bool  # "13 weeks or 3 weeks"


WEEKS_PER_PERIOD = 13
_WEEKS = re.compile(r"(\d+)\s*weeks?", re.I)


def duration(raw: str | None) -> Duration:
    """``13 weeks`` -> 13/1, ``13 weeks + 3 weeks`` -> 16/2, ``26 weeks`` -> 26/2,
    ``13 weeks or 3 weeks`` -> alternatives."""
    text = first_line(raw) or ""
    found = [int(n) for n in _WEEKS.findall(text)]
    if not found:
        return Duration(None, None, False)
    if len(found) > 1 and re.search(r"\bor\b|\beller\b", text, re.I):
        return Duration(None, None, True)
    if len(found) == 1:  # one number above 13 weeks (16, 26, ...): 13 weeks per period
        return Duration(found[0], max(1, -(-found[0] // WEEKS_PER_PERIOD)), False)
    return Duration(sum(found), len(found), False)


_PERIODS = list(Period)


@dataclass(frozen=True, slots=True)
class PeriodSpan:
    offered: list[str]
    span: int | None
    ambiguous: str | None  # why it needs a human look (PLAN-12); None when clear


def periods_and_span(periods: tuple[Period, ...], dur: Duration) -> PeriodSpan:
    """``offered_periods`` (alternatives) vs ``span_periods`` (periods one run takes).

    A single run (13 or 3 weeks) occupies one period and several listed periods are alternatives.
    ``13 weeks + 3 weeks`` and ``16``/``26 weeks`` durations occupy ``parts`` periods starting
    in the first listed one; when the listed periods do not line up with that, the course is
    flagged ambiguous. A 26-week course (``13 + 13``) runs autumn then spring: ``span_periods``
    is 2 and the domain steps through the main periods only (ADR-003), so a course that
    names exactly autumn and spring is not ambiguous (naming only one of them still is).
    """
    names = [p.value for p in periods]
    if dur.alternatives:
        return PeriodSpan(names, None, "duration lists alternatives (13 weeks or 3 weeks)")
    if dur.parts is None:
        return PeriodSpan(names, 1 if len(names) == 1 else None, None)  # unknown: never block
    if dur.parts == 1:
        return PeriodSpan(names, 1, None)
    if not periods:
        return PeriodSpan([], dur.parts, None)
    if dur.weeks == 2 * WEEKS_PER_PERIOD and set(periods) == {Period.AUTUMN, Period.SPRING}:
        return PeriodSpan(names[:1], dur.parts, None)  # autumn + spring (ADR-003)
    if len(periods) != dur.parts:
        reason = f"duration spans {dur.parts} periods but the schedule names {len(periods)}"
        return PeriodSpan(names, dur.parts, reason)
    index = [_PERIODS.index(p) for p in periods]
    adjacent = all(b - a == 1 for a, b in itertools.pairwise(index))
    return PeriodSpan(names[:1], dur.parts, None if adjacent else "spanned periods not adjacent")


_PREVIOUS_SPLIT = re.compile(r"\band\b|\bog\b|[/,;.\s]+", re.I)


def previous_codes(raw: str | None, own: str) -> list[str]:
    """Codes in the "Previous course" row, split on ``and``, ``/`` and ``,`` (CAT-17)."""
    seen: dict[str, None] = {}
    for part in _PREVIOUS_SPLIT.split(raw or ""):
        code = normalise_code(part)
        if code and code != own:
            seen.setdefault(code)
    return list(seen)
