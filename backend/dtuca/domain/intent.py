"""Free text to search filters (SRCH-01/02, REC-01; 02-architecture §5.1 ``parse_search_intent``).

"something with ML, not too heavy, autumn, avoid Fridays" becomes explicit, editable filter fields
by keyword rules, never by a model: no cost, no hidden prompt, the same answer every time. Only
words it knows are consumed; whatever is left over (minus filler words) is the topic, to be
searched by meaning. A phrase that needs data this function does not have ("fits my Tuesday": which
slots are busy is in the student's plan) is returned in ``unmatched`` or as ``needs_plan``, never
guessed.

The two thresholds are the limits of the level words in ``metrics``: "light workload" is what a
course page calls Light, "well rated" is what it calls High. Each is shown to the student as a chip
they can change.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import partial

from dtuca.domain.metrics import METRIC_LIMITS

LIGHT_WORKLOAD_MAX = METRIC_LIMITS["workload"].low_max
WELL_RATED_MIN = METRIC_LIMITS["rating"].high_min

_SUMMER = ("jun", "jul", "aug")  # the three-week periods of the summer
_PERIODS = {
    "autumn": ("autumn",),
    "efterår": ("autumn",),
    "spring": ("spring",),
    "forår": ("spring",),
    "january": ("jan",),
    "januar": ("jan",),
    "june": ("jun",),
    "juni": ("jun",),
    "july": ("jul",),
    "juli": ("jul",),
    "august": ("aug",),
    "summer": _SUMMER,
    "sommer": _SUMMER,
}
_DAYS = {
    "monday": "mon",
    "mandag": "mon",
    "tuesday": "tue",
    "tirsdag": "tue",
    "wednesday": "wed",
    "onsdag": "wed",
    "thursday": "thu",
    "torsdag": "thu",
    "friday": "fri",
    "fredag": "fri",
}
_DAY = "(" + "|".join(_DAYS) + ")(?:s|e(?:ne?)?)?"
_THREE_WEEKS = (
    r"(?:3|tre|three)[- ]?"
    r"(?:uger?s?(?:[- ]?(?:kursus|kurset|kurser(?:ne)?|perioden?))?|weeks?(?: periods?)?)"
)
_RAW_RULES: list[tuple[str, str, str | float]] = [
    (r"\b(?:in|taught in) english\b|\bpå engelsk\b", "languages", "English"),
    (r"\b(?:in|taught in) danish\b|\bpå dansk\b", "languages", "Danish"),
    (r"\bbsc\b|\bbachelor'?s?\b", "levels", "BSc"),
    (r"\bmsc\b|\bmaster'?s\b", "levels", "MSc"),
    (
        # Only explicit phrases: a bare "light" or "easy" is as likely a topic ("speed of light").
        r"\bnot too (?:heavy|hard|difficult|demanding)\b|\b(?:light|low) workload\b"
        r"|\bikke for (?:tung|svær|hård)t?\b|\b(?:lav|let) arbejdsbyrde\b",
        "workload_max",
        LIGHT_WORKLOAD_MAX,
    ),
    (
        r"\b(?:highly|well|top|best)[- ]rated\b|\bgood ratings?\b",
        "rating_min",
        WELL_RATED_MIN,
    ),
    (rf"\b{_THREE_WEEKS}\b", "durations", 3),
]
_RULES = [(re.compile(p, re.IGNORECASE), f, v) for p, f, v in _RAW_RULES]
# Danish writes the season into one word with what follows ("forårssemesteret"). Only these endings
# count, so that "efterårsferie" or "sommerhus" stay words of a topic or a title.
_DANISH_ENDING = (
    r"(?:s?[- ]?(?:semest(?:er(?:et)?|ret)|perioden?|kursus|kurset|kurser(?:ne)?)"
    r"|s(?=-(?!\w))"  # "forårs- eller efterårssemester"
    r"|(?:et|en)s?)?"  # "foråret", "sommeren"
)
_DA_SEASON = r"efterår|forår|januar|juni|juli|august|sommer"
_EN_SEASON = r"autumn|january|june|july|(?:spring|summer)(?!\s+(?:school|university))"
_SEASON = rf"(?:(?P<da>{_DA_SEASON}){_DANISH_ENDING}|(?P<en>{_EN_SEASON}))"
_PERIOD = re.compile(
    rf"\b(?:(?:(?:det )?(?:næste|kommende)|dette|next|this) )?{_SEASON}\b", re.IGNORECASE
)
# What a sentence rules out: "not in january", "I don't want courses on Fridays". A day becomes a
# filter. No filter leaves a period or a course length out, so those are only reported: the whole
# list ("not in january or june"). "but" ends a list. A comma continues a list of periods; after a
# day it starts the next wish ("avoid Fridays, autumn"), unless "and" or "or" ends the list.
_NOT = (
    r"\b(?:(?:do|does|can|could|would|will|should)\s+not|(?:do|does|ca|could|would|wo|should)n['\u2019]?t"
    r"|cannot|no|not|nothing|neither|never|avoid|except|without"
    r"|ikke|ingen|intet|hverken|undgå|uden)"
)
_SMALL_WORDS = (
    r"(?:(?:in|on|the|a|an|any|anything|during|want|like|need|to|have|take|study|attend|courses?"
    r"|class(?:es)?|lectures?|teaching|i|om|på|en|et|nogen|noget|tage|læse|kurser|kursus"
    r"|undervisning)\s+)*"
)
_UNWANTED = rf"(?:(?:{_DA_SEASON}){_DANISH_ENDING}|{_EN_SEASON}|{_THREE_WEEKS})\b"
_AND = r"(?:or|and|nor|eller|og)"
_AVOID_DAY = re.compile(
    rf"{_NOT}\s+{_SMALL_WORDS}{_DAY}\b"
    rf"(?:(?:\s*,\s*{_SMALL_WORDS}{_DAY}\b)*\s*,?\s+{_AND}\s+{_SMALL_WORDS}(?:{_DAY}\b|{_UNWANTED}))*",
    re.IGNORECASE,
)
_AVOID_PERIOD = re.compile(
    rf"{_NOT}\s+{_SMALL_WORDS}{_UNWANTED}"
    rf"(?:(?:\s*,\s*|\s+(?={_AND}\b))(?:{_AND}\s+)?{_SMALL_WORDS}(?:{_DAY}\b|{_UNWANTED}))*",
    re.IGNORECASE,
)
_A_DAY = re.compile(rf"\b{_DAY}\b", re.IGNORECASE)
_A_PERIOD = re.compile(rf"\b{_UNWANTED}", re.IGNORECASE)
_NEEDS_PLAN = re.compile(
    r"\bfits? (?:in )?(?:my|the) (?:plan|schedule|timetable|calendar|terms?)\b", re.IGNORECASE
)
_FITS_DAY = re.compile(rf"\bfits? (?:in )?my {_DAY}\b", re.IGNORECASE)
_STUDY_LINE = re.compile(r"\b(?:in )?my study line\b", re.IGNORECASE)
_FILLER = frozenset(
    "a an the some something anything course courses with about on in of for to that which is are "
    "i me my we want wanna like would learn find looking look need please and or but not too "
    "fit fits kurser kursus kurset noget om med jeg vil gerne have der som til af en et og på ikke "
    "for eller".split()
)


@dataclass(frozen=True, slots=True)
class Chip:
    """One filter the text produced: ``field`` of the search filter, its ``value`` and the words
    it came from."""

    field: str
    value: str | float
    text: str


@dataclass(slots=True)
class Intent:
    query: str | None = None  # the topic; search it with mode="semantic"
    chips: list[Chip] = field(default_factory=list)
    needs_plan: bool = False  # the text asks to fit a plan: add one and filter.fits_terms
    unmatched: list[str] = field(default_factory=list)  # phrases it could not turn into a filter


def parse_intent(text: str) -> Intent:
    """Keyword rules over ``text`` (any case, English and some Danish). Pure and deterministic."""
    out = Intent()
    rest = text

    def take(pattern: re.Pattern[str], on_match: Callable[[re.Match[str]], object]) -> None:
        nonlocal rest
        for m in pattern.finditer(rest):
            on_match(m)
        rest = pattern.sub(" ", rest)

    def add(field_: str, value: str | float, words: str) -> None:
        if not any(c.field == field_ and c.value == value for c in out.chips):
            out.chips.append(Chip(field_, value, words.strip()))

    def rule_out(m: re.Match[str]) -> None:
        for day in _A_DAY.finditer(m.group(0)):
            add("exclude_days", _DAYS[day.group(1).lower()], m.group(0))
        if _A_PERIOD.search(m.group(0)):
            out.unmatched.append(m.group(0).strip())

    def season(m: re.Match[str]) -> None:
        for period in _PERIODS[(m["da"] or m["en"]).lower()]:
            add("periods", period, m.group(0))

    def fits_day(m: re.Match[str]) -> None:
        out.needs_plan = True
        out.unmatched.append(m.group(0).strip())

    take(_AVOID_DAY, rule_out)  # before periods and days of "fits my"
    take(_FITS_DAY, fits_day)
    take(_AVOID_PERIOD, rule_out)  # before periods
    take(_STUDY_LINE, lambda m: out.unmatched.append(m.group(0).strip()))
    take(_NEEDS_PLAN, lambda m: setattr(out, "needs_plan", True))
    for pattern, field_, value in _RULES:
        take(pattern, partial(lambda m, f, v: add(f, v, m.group(0)), f=field_, v=value))
    take(_PERIOD, season)
    words = [w for w in re.findall(r"\w[\w+#.'-]*", rest) if w.lower().strip(".'-") not in _FILLER]
    out.query = " ".join(words) or None
    return out
