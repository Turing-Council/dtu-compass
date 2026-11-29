"""Parse text pasted from studieplan.dtu.dk into plan items (REC-06, PLAN-08).

The layout of the page is not guaranteed, so this reads line by line and trusts only what it can
recognise: course codes (with letters, §5 #4), semester headings (`Autumn 2024`, `E24`, `Forår
2025`, `January 2025`), status words in English and Danish (passed/bestået, enrolled/tilmeldt,
failed/ikke bestået, planned/planlagt) and a Danish 7-step-scale grade next to a status word or
after `grade`/`karakter`. A heading line without codes sets the term and status for the lines
after it; a line with codes may carry its own. Everything else is returned as unrecognised.
No pattern is built from the input.
"""

import re
from dataclasses import dataclass

from dtuca.domain.codes import extract_codes
from dtuca.domain.plan import Status
from dtuca.domain.terms import Period, Term, term_from_semester_code

MAX_TEXT_CHARS = 20_000
MAX_UNRECOGNISED = 100
_LINE_CHARS = 200

_NAMED_TERM = re.compile(
    r"\b(autumn|fall|efterår|spring|forår|january|januar|june|juni|july|juli|august)\s+(\d{4})\b",
    re.IGNORECASE,
)
_SEMESTER = re.compile(r"(?<![A-Za-z0-9])[EF][\s-]?\d{2}(?![A-Za-z0-9])", re.IGNORECASE)
_NAMED_PERIODS = {
    "autumn": Period.AUTUMN,
    "fall": Period.AUTUMN,
    "efterår": Period.AUTUMN,
    "spring": Period.SPRING,
    "forår": Period.SPRING,
    "january": Period.JAN,
    "januar": Period.JAN,
    "june": Period.JUN,
    "juni": Period.JUN,
    "july": Period.JUL,
    "juli": Period.JUL,
    "august": Period.AUG,
}
# Checked in order: "ikke bestået" before "bestået".
_STATUS_WORDS = (
    (Status.FAILED, ("ikke bestået", "not passed", "failed", "dumpet")),
    (Status.PASSED, ("bestået", "passed", "godkendt", "completed", "approved")),
    (Status.ENROLLED, ("tilmeldt", "enrolled", "registered", "signed up", "ongoing")),
    (Status.PLANNED, ("planlagt", "planned")),
)
_GRADES = {"-3", "00", "02", "4", "7", "10", "12"}
_GRADE_WORDS = ("grade", "karakter")
_NOT_A_GRADE_AFTER = ("ects", "point", "points", "weeks", "uger")
_SEMESTER_HEADING = re.compile(r"^semester\s+\d+\b", re.IGNORECASE)
_TRIM = " \t,;:()[]|"


@dataclass(frozen=True, slots=True)
class ParsedItem:
    code: str
    term: Term | None
    status: Status | None
    grade: int | None


@dataclass(frozen=True, slots=True)
class ParseResult:
    items: tuple[ParsedItem, ...]
    unrecognised: tuple[str, ...]  # lines with no code, term or status in them


def _term_in(line: str) -> Term | None:
    if m := _NAMED_TERM.search(line):
        return Term(int(m.group(2)), _NAMED_PERIODS[m.group(1).lower()])
    if m := _SEMESTER.search(line):
        return term_from_semester_code(m.group())
    return None


def _status_in(line: str) -> Status | None:
    text = line.casefold()
    return next((s for s, words in _STATUS_WORDS if any(w in text for w in words)), None)


def _grade_in(line: str) -> int | None:
    """A grade right after `grade`/`karakter`, or next to a status word, never before ECTS."""
    tokens = [t.strip(_TRIM) for t in line.casefold().split()]
    words = {w for _, ws in _STATUS_WORDS for w in ws if " " not in w}
    for i, token in enumerate(tokens):
        near = [tokens[j] for j in (i - 1, i + 1) if 0 <= j < len(tokens)]
        after = tokens[i + 1] if i + 1 < len(tokens) else ""
        if token in _GRADES and after not in _NOT_A_GRADE_AFTER:
            if (i > 0 and tokens[i - 1] in _GRADE_WORDS) or any(n in words for n in near):
                return int(token)
    return None


def parse_study_planner_text(text: str) -> ParseResult:
    """Items in order of appearance (same code, term, status and grade once), and leftover lines."""
    items: dict[tuple[str, Term | None, Status | None, int | None], None] = {}
    unrecognised: list[str] = []
    term: Term | None = None
    status: Status | None = None
    for raw in text[:MAX_TEXT_CHARS].splitlines():
        line = raw.strip()
        if not line:
            continue
        line_term, line_status = _term_in(line), _status_in(line)
        if codes := extract_codes(line):
            grade = _grade_in(line)
            for code in codes:
                items[(code, line_term or term, line_status or status, grade)] = None
        elif line_term or line_status or _SEMESTER_HEADING.match(line):
            term = line_term or (None if _SEMESTER_HEADING.match(line) else term)
            status = line_status or status
        elif len(unrecognised) < MAX_UNRECOGNISED:
            unrecognised.append(line[:_LINE_CHARS])
    return ParseResult(tuple(ParsedItem(*k) for k in items), tuple(unrecognised))
