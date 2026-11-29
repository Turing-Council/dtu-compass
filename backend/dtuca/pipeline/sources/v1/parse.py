"""Pure parsers for the v1 files (CSV and JSON only, nothing that runs code on load).

v1 wrote these files with pandas (docs/rebuild/extraction/extract_pipeline.md sections 1 and 3):
every missing value is some placeholder (``None``, ``No data``, ``NO_DATA``, ``-``, ``none`` or
an empty cell), line breaks of the course page became runs of spaces, ECTS ``7,5`` became ``75``
and cells with lists hold Python list text. Everything is parsed defensively with the standard
library: no ``eval``, ``ast.literal_eval`` only on short list cells whose result is checked, and
a bad row is reported (``failed``) while the rest of the file goes on. A file that is not what
we expect at all raises ``V1FormatError``.

Placeholders become ``None`` here (CAT-11). What v1 cannot tell us stays unknown: "grades
hidden (<= 3 students)" and "no exam that term" are both an all-``No data`` row in v1, so v1
never produces ``hidden=True``; that state only comes from our own fetch.
"""

import ast
import csv
import io
import json
import re
from dataclasses import dataclass, field
from html import unescape
from typing import Any, Literal
from urllib.parse import urlsplit

from dtuca.domain.codes import normalise_code
from dtuca.pipeline.normalise import fields as f
from dtuca.pipeline.normalise.offering import name_key
from dtuca.pipeline.parse.common import collapse, sanitize_html
from dtuca.pipeline.records import (
    CourseRecord,
    EvalAnswer,
    EvalQuestion,
    EvalResultRecord,
    GradesRecord,
    Teacher,
)

MAX_CELL = 1 << 24  # the longest v1 cell is ~100 kB of course text; the csv default is 128 kB
MAX_LIST_CELL = 200  # chars; an evaluation list is ~20
MAX_STUDY_LINES_CELL = 20_000


class V1FormatError(ValueError):
    """The file as a whole is not a v1 file of that kind."""


@dataclass
class Parsed[T]:
    records: T
    failed: list[tuple[str, str]] = field(default_factory=list)  # (row key, reason)


def _rows(text: str, required: tuple[str, ...]) -> tuple[list[str], list[list[str]]]:
    previous = csv.field_size_limit(MAX_CELL)  # a process-wide setting: put back what was there
    try:
        rows = list(csv.reader(io.StringIO(text.lstrip("\ufeff"), newline="")))
    except csv.Error as e:
        raise V1FormatError(f"not CSV: {e}") from e
    finally:
        csv.field_size_limit(previous)
    if not rows:
        raise V1FormatError("empty file")
    header = rows[0]
    missing = [c for c in required if c not in header]
    if missing:
        raise V1FormatError(f"missing columns {missing}")
    return header, rows[1:]


# --- cell helpers ----------------------------------------------------------------------


def _text(value: str | None) -> str | None:
    """One line of text; any v1 placeholder is ``None``."""
    return f.clean(collapse(value or ""))


def _lines(value: str | None) -> str | None:
    """Text whose line breaks v1 turned into runs of spaces: one line per run (the shape our own
    parser gives), invisible characters dropped."""
    parts = [collapse(p) for p in re.split(r" {2,}|\n", value or "")]
    return f.clean("\n".join(p for p in parts if p))


def _html(value: str | None) -> str | None:
    """Section HTML, through the same allow-list as our own pages (SEC-01)."""
    if f.clean(value) is None:
        return None
    return f.clean_html(sanitize_html(value or ""))


_COURSE_TYPE_GLUE = re.compile(r"(?<=\S)(Offered as a single course)")
_ECTS = re.compile(r"\d+")


def _ects(value: str | None) -> str | None:
    """v1 read ``7,5`` as 75 and divided values above 21 by ten; a leading zero is ``0,5``. A
    round ten (30) is a real value. ``15`` is kept though it is 1,5 about one time in four (in
    our own pages 14 of 60); ``merge_v1`` resolves it from a page of ours for the same code and
    reports the rest."""
    text = _text(value)
    if text is None or not _ECTS.fullmatch(text):
        return text
    if len(text) > 1 and text.startswith("0"):
        return f"0,{text[1:]}"
    n = int(text)
    return f"{n // 10},{n % 10}" if n > 21 and n % 10 else str(n)


# --- people ----------------------------------------------------------------------------

_EMAIL = r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"
_PHONE = r"Ph\.\s*\(\+\d+\)\s*\d{4}\s?\d{4}"
# One person ends at their e-mail, or at their phone number when no e-mail follows it.
_PERSON_END = re.compile(rf"(?:{_PHONE}\s*,\s*)?{_EMAIL}|{_PHONE}")
_EMAIL_ONLY = re.compile(_EMAIL)
_ASIDE = re.compile(r"\s*\([^)]*\)\s*$")  # "(Primary contact person)"


def parse_teachers(raw: str | None, role: Literal["main", "co"]) -> list[Teacher]:
    """Names from a "Responsible" cell: ``Name , Lyngby Campus, Building 303B, Ph. (+45) 1234
    5678 , abcd@dtu.dk`` repeated, with the people only separated by spaces."""
    text = collapse(raw or "")
    if f.clean(text) is None:
        return []
    chunks: list[str] = []
    pos = 0
    for m in _PERSON_END.finditer(text):
        chunks.append(text[pos : m.end()])
        pos = m.end()
    if text[pos:].strip():
        chunks.append(text[pos:])
    out: list[Teacher] = []
    for chunk in chunks:
        name = _ASIDE.sub("", unescape(chunk.split(" , ", 1)[0]).strip())
        name = collapse(name.removesuffix(","))
        if f.clean(name) is None:
            continue
        email = _EMAIL_ONLY.search(chunk)
        out.append(Teacher(name=name, role=role, email=email.group() if email else None))
    return out


_PIC_ID = re.compile(r"https://www\.dtubasen\.dtu\.dk/showimage\.aspx\?id=(\d+)")
_PIC_COLUMNS = (
    ("Main responsible name", "Main responsible pic"),
    *((f"Co responsible name {i}", f"Co responsible pic {i}") for i in range(1, 5)),
)


# --- course info -----------------------------------------------------------------------

# CourseRecord attribute -> (v1 column, cleaner)
_NAMED: dict[str, tuple[str, Any]] = {
    "title_da": ("Danish title", _text),
    "ects_raw": ("Point( ECTS )", _ects),
    "language_raw": ("Language of instruction", _text),
    "course_type_raw": (
        "Course type",
        lambda v: _lines(_COURSE_TYPE_GLUE.sub(r"\n\1", v or "")),
    ),
    "schedule_raw": ("Schedule", _lines),
    "location_raw": ("Location", _text),
    "scope_and_form_raw": ("Scope and form", _lines),
    "duration_raw": ("Duration of Course", _lines),
    "exam_date_raw": ("Date of examination", _lines),
    "assessment_raw": ("Type of assessment", _lines),
    "exam_duration_raw": ("Exam duration", _lines),
    "aid_raw": ("Aid", _lines),
    "evaluation_raw": ("Evaluation", _text),
    "not_applicable_together_with_raw": ("Not applicable together with", _lines),
    "recommended_prerequisites_raw": ("Recommended Academic prerequisites", _lines),
    "academic_prerequisites_raw": ("Academic prerequisites", _lines),
    "mandatory_prerequisites_raw": ("Mandatory Prerequisites", _lines),
    "previous_course_raw": ("Previous Course", _text),
    "department_raw": ("Department", _text),
    "home_page_raw": ("Home page", _text),
    "sign_up_raw": ("Registration Sign up", _lines),
    "last_updated_raw": ("Last updated", _text),
}
_SECTIONS = {
    "description_untrusted": "General course objectives",
    "learning_objectives_untrusted": "Learning objectives",
    "content_untrusted": "Content",
    "remarks_untrusted": "Remarks",
    "highlighted_message_untrusted": "Highlighted Message",
}


def _study_lines(raw: str | None) -> list[str] | None:
    """``[ 'a', 'b' ]`` (a JavaScript array v1 copied as text); ``None`` when unreadable."""
    text = (raw or "").strip()
    if not text or len(text) > MAX_STUDY_LINES_CELL:
        return None
    try:
        value = ast.literal_eval(text)
    except ValueError, SyntaxError, MemoryError, RecursionError:
        return None
    if not isinstance(value, list) or not all(isinstance(x, str) for x in value):
        return None
    cleaned = (collapse(unescape(x)) for x in value)
    return [x for x in cleaned if x]


@dataclass
class InfoFile:
    courses: dict[str, CourseRecord] = field(default_factory=dict)
    # name key -> DTU phone-book ids seen next to that name (the id is in the portrait URL)
    phonebook: dict[str, set[str]] = field(default_factory=dict)


def parse_info_csv(
    text: str, year: str, titles: dict[str, str | None] | None = None
) -> Parsed[InfoFile]:
    """``scraped_info_{year}.csv``. ``titles`` (from the archive file) supplies the English
    title: the info file has none."""
    header, rows = _rows(text, ("COURSE", "Point( ECTS )", "Last updated"))
    out = Parsed(InfoFile())
    for row in rows:
        cells = dict(zip(header, row, strict=False))
        code = normalise_code(cells.get("COURSE"))
        if code is None:
            out.failed.append((cells.get("COURSE", "?"), "not a course code"))
            continue
        if code in out.records.courses:
            out.failed.append((code, "duplicate row"))
            continue
        out.records.courses[code] = _course(cells, year, code, (titles or {}).get(code))
        for name_col, pic_col in _PIC_COLUMNS:
            name = _text(unescape(cells.get(name_col, "")))
            pic = _PIC_ID.fullmatch(cells.get(pic_col, "").strip())
            if name and pic:
                out.records.phonebook.setdefault(name_key(name), set()).add(pic.group(1))
    return out


def _course(cells: dict[str, str], year: str, code: str, title: str | None) -> CourseRecord:
    named = {attr: clean(cells.get(col)) for attr, (col, clean) in _NAMED.items()}
    sections = {attr: _html(cells.get(col)) for attr, col in _SECTIONS.items()}
    teachers = [
        *parse_teachers(cells.get("Responsible"), "main"),
        *parse_teachers(cells.get("Course co-responsible"), "co"),
    ]
    return CourseRecord(
        code=code,
        title_en=_text(title),
        academic_year_raw=year.replace("-", "/"),
        teachers=teachers,
        study_lines=_study_lines(cells.get("Study lines")),
        **named,
        **sections,
    )


def parse_archive_json(text: str, year: str) -> dict[str, str | None]:
    """``archived_courses_{year}.json`` = ``{year: {code: English title}}`` -> ``{code: title}``."""
    try:
        data = json.loads(text)
    except ValueError as e:
        raise V1FormatError(f"not JSON: {e}") from e
    courses = data.get(year) if isinstance(data, dict) else None
    if not isinstance(courses, dict):
        raise V1FormatError(f"no {year} object")
    out: dict[str, str | None] = {}
    for raw_code, title in courses.items():
        code = normalise_code(raw_code)
        if code:
            out[code] = _text(title) if isinstance(title, str) else None
    return out


# --- grades ----------------------------------------------------------------------------

# v1 column suffix -> the label DTU prints (what ``domain.metrics.normalise_grade_label`` knows)
GRADE_COLUMNS = {
    "GRADE_12": "12",
    "GRADE_10": "10",
    "GRADE_7": "7",
    "GRADE_4": "4",
    "GRADE_02": "02",
    "GRADE_00": "00",
    "GRADE_MINUS_3": "-3",
    "PASSED": "Bestået",
    "FAILED": "Ikke bestået",
    "ABSENT": "Ej mødt",
}
_COUNT = re.compile(r"(\d{1,7})(?:\.0+)?")  # pandas wrote some counts as 18.0


def _count(cell: str) -> int | None:
    """A count; ``None`` for ``No data`` / empty; ``ValueError`` for anything else."""
    cell = cell.strip()
    if f.clean(cell) is None:
        return None
    m = _COUNT.fullmatch(cell)
    if m is None:
        raise ValueError(f"bad count {cell!r}")
    return int(m.group(1))


def parse_grades_csv(text: str, semester: str) -> Parsed[dict[str, GradesRecord | None]]:
    """``scraped_grades_{SEM}.csv``. ``None`` for a course whose cells are all missing: v1 wrote
    that both for "no distribution shown (<= 3 students)" and for "no exam", so it is not
    ``hidden``, it is unknown."""
    wanted = {f"{semester}_{col}": label for col, label in GRADE_COLUMNS.items()}
    header, rows = _rows(text, ("COURSE", *wanted))
    index = {name: header.index(name) for name in wanted}
    out: Parsed[dict[str, GradesRecord | None]] = Parsed({})
    for row in rows:
        code = normalise_code(row[0] if row else None)
        if code is None:
            out.failed.append((row[0] if row else "?", "not a course code"))
            continue
        try:
            counts = {
                label: n
                for name, label in wanted.items()
                if (n := _count(row[index[name]] if index[name] < len(row) else "")) is not None
            }
        except ValueError as e:
            out.failed.append((code, str(e)))
            continue
        out.records[code] = (
            GradesRecord(counts=counts, hidden=False, summary={}) if counts else None
        )
    return out


# --- evaluations -----------------------------------------------------------------------

# The post-2019 questionnaire (extract_pipeline.md 1.4): the text only has to contain what
# ``normalise.stats`` looks for. v1 kept no labels, only the five counts, in page order.
EVAL_QUESTIONS = {
    "LEARNING": ("1.1", "Jeg har lært meget i dette kursus."),
    "MOTIVATION": ("1.2", "Undervisningsaktiviteterne motiverer mig til at arbejde med stoffet."),
    "FEEDBACK": ("1.3", "Jeg har i løbet af kurset haft mulighed for at få feedback."),
    "WORKLOAD": ("1.4", "Jeg mener, at den tid jeg har brugt på kurset er"),
}


def _eval_list(cell: str) -> list[int] | None:
    """``[3, 8, 23, 46, 62]`` -> five non-negative ints; ``None`` for an empty cell;
    ``ValueError`` for anything else."""
    cell = cell.strip()
    if f.clean(cell) is None:
        return None
    if len(cell) > MAX_LIST_CELL:
        raise ValueError("list cell too long")
    try:
        value = ast.literal_eval(cell)
    except (ValueError, SyntaxError, MemoryError, RecursionError) as e:
        raise ValueError(f"bad list {cell[:40]!r}") from e
    if (
        not isinstance(value, list)
        or len(value) != 5
        or not all(type(x) is int and x >= 0 for x in value)
    ):
        raise ValueError(f"not five counts: {cell[:40]!r}")
    return value


def parse_evals_csv(text: str, semester: str) -> Parsed[dict[str, EvalResultRecord]]:
    """``scraped_evals_{SEM}.csv`` -> one synthetic evaluation per course with the topics v1
    kept. v1 already dropped terms whose counts did not match the response total (PIPE-05a)."""
    wanted = {topic: f"{semester}_{topic}" for topic in EVAL_QUESTIONS}
    header, rows = _rows(text, ("COURSE", *wanted.values()))
    index = {topic: header.index(name) for topic, name in wanted.items()}
    out: Parsed[dict[str, EvalResultRecord]] = Parsed({})
    for row in rows:
        code = normalise_code(row[0] if row else None)
        if code is None:
            out.failed.append((row[0] if row else "?", "not a course code"))
            continue
        questions: list[EvalQuestion] = []
        try:
            for topic, (position, question) in EVAL_QUESTIONS.items():
                cell = row[index[topic]] if index[topic] < len(row) else ""
                counts = _eval_list(cell)
                if counts is not None:
                    answers = [EvalAnswer(label=str(i + 1), count=n) for i, n in enumerate(counts)]
                    questions.append(
                        EvalQuestion(
                            position=position, text=question, answers=answers, responses=sum(counts)
                        )
                    )
        except ValueError as e:
            out.failed.append((code, str(e)))
            continue
        if questions:
            out.records[code] = EvalResultRecord(
                title_raw=f"{code} {semester}", term_raw=None, questions=questions
            )
    return out


# --- orbit portraits -------------------------------------------------------------------


def parse_orbit_json(text: str) -> dict[str, str | None]:
    """``scraped_orbit_{year}.json`` = ``{name: portrait URL}``. Only https URLs on
    ``orbit.dtu.dk`` are kept, and v1's "no portrait" placeholder is ``None``."""
    try:
        data = json.loads(text)
    except ValueError as e:
        raise V1FormatError(f"not JSON: {e}") from e
    if not isinstance(data, dict):
        raise V1FormatError("not an object")
    out: dict[str, str | None] = {}
    for name, url in data.items():
        if not isinstance(url, str):
            continue
        parts = urlsplit(url.strip())
        ok = parts.scheme == "https" and parts.hostname == "orbit.dtu.dk"
        out[unescape(name)] = url.strip() if ok and "no-portrait" not in parts.path else None
    return out
