"""Terms (02-architecture §3.2 "term format", PLAN-12).

A term is a calendar year plus a period, written `2027-autumn`, `2028-jan`, `2028-spring`,
`2028-jun`, `2028-jul`, `2028-aug`. An academic year `2027-2028` starts with autumn 2027 and runs
autumn, jan, spring, jun, jul, aug (the calendar year of the last five is the later one), so the
order of `Period` is the order inside an academic year.
"""

import re
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from functools import total_ordering

PERIODS_PER_YEAR = 6


class Period(StrEnum):
    """Periods of an academic year, in chronological order."""

    AUTUMN = "autumn"
    JAN = "jan"
    SPRING = "spring"
    JUN = "jun"
    JUL = "jul"
    AUG = "aug"


_PERIODS = tuple(Period)
_TERM = re.compile(r"^([1-9]\d{3})-(autumn|jan|spring|jun|jul|aug)$")
_SEMESTER = re.compile(r"^([EF])[\s-]?(\d{2})$", re.IGNORECASE)
_EXAM_PERIOD = re.compile(r"^(winter|summer)-(\d{4})$", re.IGNORECASE)
_EVAL_PERIOD = re.compile(r"^([EF])-(\d{2})-(13|03)(JUN|JUL|AUG)?$", re.IGNORECASE)
_ACADEMIC_YEAR = re.compile(r"^(\d{4})\s*[-/]\s*(\d{4}|\d{2})$")


@total_ordering
@dataclass(frozen=True, slots=True)
class Term:
    """One period of one calendar year. Ordered chronologically."""

    year: int
    period: Period

    @property
    def academic_year_start(self) -> int:
        """Autumn belongs to the academic year starting that year, the rest to the previous."""
        return self.year if self.period is Period.AUTUMN else self.year - 1

    @property
    def ordinal(self) -> int:
        """Position on a single timeline; consecutive periods differ by 1."""
        return self.academic_year_start * PERIODS_PER_YEAR + _PERIODS.index(self.period)

    @classmethod
    def from_ordinal(cls, ordinal: int) -> Term:
        start, index = divmod(ordinal, PERIODS_PER_YEAR)
        period = _PERIODS[index]
        return cls(start if period is Period.AUTUMN else start + 1, period)

    def __lt__(self, other: object) -> bool:
        if not isinstance(other, Term):
            return NotImplemented
        return self.ordinal < other.ordinal

    def __add__(self, periods: int) -> Term:
        return Term.from_ordinal(self.ordinal + periods)

    def __str__(self) -> str:
        return f"{self.year}-{self.period.value}"

    @property
    def academic_year(self) -> str:
        """`2027-2028`."""
        return f"{self.academic_year_start}-{self.academic_year_start + 1}"

    @property
    def semester_code(self) -> str:
        """DTU semester code: autumn and January are `E<yy>` (autumn year), the rest `F<yy>`."""
        if self.period in (Period.AUTUMN, Period.JAN):
            return f"E{self.academic_year_start % 100:02d}"
        return f"F{self.year % 100:02d}"

    @property
    def exam_period_name(self) -> str:
        """karakterer.dtu.dk exam period: `Winter-2024` for `E24`, `Summer-2025` for `F25`."""
        season = "Winter" if self.semester_code[0] == "E" else "Summer"
        year = self.academic_year_start if season == "Winter" else self.year
        return f"{season}-{year}"


def parse_term(raw: str) -> Term | None:
    """`"2028-jan"` -> `Term(2028, JAN)`; `None` if malformed, or for a year below 1000: `str(term)`
    writes those without their zeros, so a stored one could not be read again."""
    match = _TERM.match(raw.strip().lower())
    return Term(int(match.group(1)), Period(match.group(2))) if match else None


def term_from_semester_code(raw: str) -> Term | None:
    """Semester code to its main term: `E24` -> 2024-autumn, `F25` -> 2025-spring.

    Accepts `E24`, `e 24`, `E-24`. January and the summer 3-week periods have no semester code of
    their own, so they never come back from this function.
    """
    match = _SEMESTER.match(raw.strip())
    if not match:
        return None
    year = 2000 + int(match.group(2))
    return Term(year, Period.AUTUMN if match.group(1).upper() == "E" else Period.SPRING)


def term_from_exam_period(raw: str) -> Term | None:
    """Exam period to a term: `Winter-2024` -> 2024-autumn, `Summer-2025` -> 2025-spring."""
    match = _EXAM_PERIOD.match(raw.strip())
    if not match:
        return None
    winter = match.group(1).lower() == "winter"
    return Term(int(match.group(2)), Period.AUTUMN if winter else Period.SPRING)


def term_from_eval_period(raw: str) -> Term | None:
    """evaluering.dtu.dk period code to a term (the 13-week/3-week split is kept).

    `E-24-13` -> 2024-autumn, `E-24-03` -> 2025-jan (the 3-week January period belongs to the
    `E` semester but falls in the next calendar year), `F-25-13` -> 2025-spring,
    `F-25-03JUN|JUL|AUG` -> 2025-jun|jul|aug. `None` for anything else.
    """
    match = _EVAL_PERIOD.match(raw.strip())
    if not match:
        return None
    semester, yy, weeks, month = (g.upper() if g else "" for g in match.groups())
    year = 2000 + int(yy)
    match (semester, weeks, month):
        case ("E", "13", ""):
            return Term(year, Period.AUTUMN)
        case ("E", "03", ""):
            return Term(year + 1, Period.JAN)
        case ("F", "13", ""):
            return Term(year, Period.SPRING)
        case ("F", "03", "JUN" | "JUL" | "AUG"):
            return Term(year, Period(month.lower()))
    return None


def parse_academic_year(raw: str) -> int | None:
    """`2024-2025`, `2024/25`, `2024-25` -> 2024 (start year); `None` if malformed."""
    match = _ACADEMIC_YEAR.match(raw.strip())
    if not match:
        return None
    start, end = int(match.group(1)), int(match.group(2))
    if end < 100:
        end += start - start % 100
    return start if end == start + 1 else None


def next_term(day: date) -> Term:
    """The first term that has not begun on ``day``. A period begins on the first of its month:
    September, January, February, June, July and August (as the planner page has it)."""
    begins = {1: Period.SPRING, 5: Period.JUN, 6: Period.JUL, 7: Period.AUG, 8: Period.AUTUMN}
    for month, period in begins.items():
        if day.month <= month:
            return Term(day.year, period)
    return Term(day.year + 1, Period.JAN)


def academic_year_terms(start_year: int) -> list[Term]:
    """The six terms of academic year `start_year`-`start_year + 1`, in order."""
    first = Term(start_year, Period.AUTUMN)
    return [first + i for i in range(PERIODS_PER_YEAR)]


def span_terms(start: Term, span_periods: int, *, main_only: bool = False) -> list[Term]:
    """The `span_periods` terms a plan item occupies (PLAN-12, ADR-003).

    Consecutive periods by default (`Autumn + January`, `Spring + June`). With `main_only`, a
    course that starts in autumn or spring steps through the 13-week periods only, autumn then
    spring then autumn: a 26-week course runs autumn and spring, not autumn and January.
    """
    count = max(span_periods, 0)
    if not main_only or start.period not in (Period.AUTUMN, Period.SPRING):
        return [start + i for i in range(count)]
    terms = [start]
    for _ in range(count - 1):
        terms.append(terms[-1] + (2 if terms[-1].period is Period.AUTUMN else 4))
    return terms[:count]


_E_PERIODS = (Period.AUTUMN, Period.JAN)  # the autumn semester
_F_PERIODS = (Period.SPRING, Period.JUN, Period.JUL, Period.AUG)  # the spring semester


def semester_index(term: Term) -> int:
    """Semesters on one timeline: autumn + January, then spring + June to August."""
    return term.academic_year_start * 2 + (term.period in _F_PERIODS)


def realign_year(term: Term, template_start: Term, new_start: Term) -> Term:
    """Where a template item goes when the plan starts at `new_start` instead (SHR-03).

    Whole academic years only, and every item keeps its own period. A start in the same period
    moves everything by the years between the two starts. A start in spring for a template that
    starts in autumn skips the autumn semester that has already passed: autumn and January items
    go one year further, spring and June to August items land in the start spring. Whether an item
    is still offered, and whether its prerequisites now come first, is for the plan checks.
    """
    years = new_start.academic_year_start - template_start.academic_year_start
    if template_start.period is Period.AUTUMN and new_start.period is Period.SPRING:
        years += term.period in _E_PERIODS
    return Term(term.year + years, term.period)
