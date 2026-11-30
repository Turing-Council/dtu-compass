"""Parse text pasted from studieplan.dtu.dk into plan items (REC-06, PLAN-08).

The layout of the page is not guaranteed, so this reads line by line and trusts only what it can
recognise: course codes (with letters, §5 #4), semester headings (`Autumn 2024`, `E24`, `Forår
2025`, `January 2025`), status words in English and Danish (passed/bestået, enrolled/tilmeldt,
failed/ikke bestået, planned/planlagt) and a Danish 7-step-scale grade next to a status word or
after `grade`/`karakter`. A heading line without codes sets the term and status for the lines
after it; a line with codes may carry its own. When no status heading is in force, a status
alone on the line right after a row with none (the PDF export wraps long titles) belongs to that
row, with its grade, not to the rows after it; so with only a term heading, `02105 B` / `Passed`
/ `02110 C` gives B passed and C null. A line ending in the plan's credit total (`120 ECTS
planned`) is not a status. The PDF export's fixed layout lines (column headers, ECTS totals,
bare numbers, legend) are skipped silently. So are the header from `Studyplan for` up to the
`on the study` line and any line with a student id (`s123456`): a name is never echoed back.
Everything else is returned as unrecognised. No pattern is built from the input.
"""

import re
from dataclasses import dataclass, replace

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
_SPLIT_SIGNED_UP = re.compile(r"\bsigned\s+up\b", re.IGNORECASE)  # the PDF breaks it in two
_ECTS_TOTAL = re.compile(r"\d+\s*ects\s+(planned|planlagt)$", re.IGNORECASE)
_STUDENT_ID = re.compile(r"\bs\d{6}\b", re.IGNORECASE)
_HEADER_START = re.compile(r"^stud(y|ie)plan for\b", re.IGNORECASE)
_HEADER_END = ("on the study", "på studiet")
_HEADER_LINES = 2  # a wrapped name: at most this many lines between the two header lines
_TRIM = " \t,;:()[]|"
# Fixed layout lines of the studieplan PDF export (EN, and DA as we expect it), compared casefolded.
_LAYOUT_LINES = frozenset(
    {
        "placeme", "nt", "placeri", "ng", "up", "status ects",
        "foundation)", "grundlag)",  # "(Polytechnical Foundation)" wrapped onto its own line
        "the polytechnic foundation", "programme specific courses", "master's thesis",
        "elective courses",
        "polyteknisk grundlag", "retningsspecifikke kurser", "speciale", "valgfrie kurser",
    }
)  # fmt: skip
_LAYOUT_PREFIXES = (
    "on the study ", "på studiet ",
    "year of study ", "studieår ", "ects in this year of study", "ects i dette studieår",
)  # fmt: skip
_SEMESTER_NUMBER = re.compile(r"^\d+\.\s*semester$")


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


def _is_layout(line: str) -> bool:
    text = line.casefold()
    return (
        text.isdigit()
        or text in _LAYOUT_LINES
        or text.startswith(_LAYOUT_PREFIXES)
        or bool(_SEMESTER_NUMBER.match(text))
    )


def parse_study_planner_text(text: str) -> ParseResult:
    """Items in order of appearance (same code, term, status and grade once), and leftover lines."""
    rows: list[ParsedItem] = []
    open_row: int | None = None  # where the last code line's rows start while they lack a status
    header_left = 0
    unrecognised: list[str] = []
    term: Term | None = None
    status: Status | None = None
    for raw in _SPLIT_SIGNED_UP.sub("signed up", text[:MAX_TEXT_CHARS]).splitlines():
        line = " ".join(raw.split())  # also folds the PDF's non-breaking spaces and tabs
        if not line or _STUDENT_ID.search(line):
            continue
        codes = extract_codes(line)
        if _HEADER_START.match(line):
            header_left = _HEADER_LINES
            continue
        if header_left and not codes:
            header_left = 0 if line.casefold().startswith(_HEADER_END) else header_left - 1
            continue
        header_left = 0
        if not codes and _is_layout(line):
            continue
        line_term, line_status = _term_in(line), _status_in(line)
        if not codes and _ECTS_TOTAL.search(line):
            line_status = None  # "... 120 ECTS planned" is the plan's credit total, not a status
        if codes:
            grade = _grade_in(line)
            open_row = len(rows) if line_status is None and status is None else None
            rows += [ParsedItem(c, line_term or term, line_status or status, grade) for c in codes]
        elif line_status and not line_term and open_row is not None:
            grade = _grade_in(line)
            rows[open_row:] = [
                replace(row, status=line_status, grade=row.grade if grade is None else grade)
                for row in rows[open_row:]
            ]
            open_row = None
        elif line_term or line_status or _SEMESTER_HEADING.match(line):
            term = line_term or (None if _SEMESTER_HEADING.match(line) else term)
            status = line_status or status
            open_row = None
        else:
            open_row = None
            if len(unrecognised) < MAX_UNRECOGNISED:
                unrecognised.append(line[:_LINE_CHARS])
    return ParseResult(tuple(dict.fromkeys(rows)), tuple(unrecognised))
