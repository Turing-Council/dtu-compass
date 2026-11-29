"""Typed records produced by the pure parsers (PIPE-05).

Values stay as DTU wrote them (ECTS as a string, raw grade labels, raw schedule text).
Normalising into domain types is a later stage. Missing values are ``None`` (CAT-11).
Free-text HTML is sanitised at parse time (SEC-01) and lives in ``*_untrusted`` fields.
"""

from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Record(BaseModel):
    model_config = ConfigDict(frozen=True)


@dataclass(frozen=True)
class ParseResult[T]:
    """A parse outcome. Failure is a value: the run goes on, the record is marked failed."""

    record: T | None = None
    error: str | None = None
    # True when a v1 data rule (PIPE-05a) rejected a page that parsed fine; not a parser bug.
    dropped: bool = False

    @property
    def ok(self) -> bool:
        return self.record is not None


# --- kurser.dtu.dk archive -------------------------------------------------------------


class ArchiveIndexRecord(Record):
    """``/archive/{year}``: the course-code prefixes (``01``, ``02``, ``KU`` ...)."""

    prefixes: list[str]


class ArchiveCourse(Record):
    code: str
    title: str | None


class ArchiveCodePageRecord(Record):
    """``/archive/{year}/coursecode/{prefix}``: courses offered that year."""

    courses: list[ArchiveCourse]


# --- kurser.dtu.dk course page ---------------------------------------------------------


class Teacher(Record):
    name: str
    role: Literal["main", "co"]
    email: str | None = None
    profile_url: str | None = None


class CourseRecord(Record):
    """``/course/{year}/{code}``: every info-table row plus the free-text sections (CAT-01)."""

    code: str
    title_en: str | None
    academic_year_raw: str | None  # e.g. "2026/2027"
    # Named common info-table rows (raw text, lines separated by "\n" where DTU had <br>)
    title_da: str | None = None
    ects_raw: str | None = None  # "5", "2,5": a string on purpose
    language_raw: str | None = None
    course_type_raw: str | None = None
    schedule_raw: str | None = None
    location_raw: str | None = None
    scope_and_form_raw: str | None = None
    duration_raw: str | None = None
    exam_date_raw: str | None = None
    assessment_raw: str | None = None
    exam_duration_raw: str | None = None
    aid_raw: str | None = None
    evaluation_raw: str | None = (
        None  # grading scale + examiner, e.g. "7 step scale , external examiner"
    )
    not_applicable_together_with_raw: str | None = None
    recommended_prerequisites_raw: str | None = None
    academic_prerequisites_raw: str | None = None
    mandatory_prerequisites_raw: str | None = None
    previous_course_raw: str | None = None
    department_raw: str | None = None
    home_page_raw: str | None = None
    sign_up_raw: str | None = None
    last_updated_raw: str | None = None
    # CAT-07: from the year page, not from /course/{code}/info
    teachers: list[Teacher] = Field(default_factory=list)
    # ``var lines = [...]``; None when the page has no such script
    study_lines: list[str] | None = None
    # Every info-table row, label -> text (includes the ones above and Responsible rows)
    fields: dict[str, str] = Field(default_factory=dict)
    # Sanitised HTML (nh3 allow-list); None when the section is absent
    description_untrusted: str | None = None  # "General course objectives"
    learning_objectives_untrusted: str | None = None
    content_untrusted: str | None = None
    remarks_untrusted: str | None = None
    highlighted_message_untrusted: str | None = None  # the red notice above the table
    other_sections_untrusted: dict[str, str] = Field(default_factory=dict)  # e.g. literature


# --- karakterer.dtu.dk -----------------------------------------------------------------


class GradesRecord(Record):
    """``/Histogram/1/{code}/{Summer|Winter}-{year}``."""

    # Raw labels as DTU prints them: "12", "10", "7", "4", "02", "00", "-3",
    # "Bestået", "Ikke bestået", "Ej mødt" ... -> counts. Empty when hidden.
    counts: dict[str, int]
    hidden: bool  # DTU hides the distribution for three or fewer students
    # Summary table, Danish label -> raw text ("Antal tilmeldte": "488", ...)
    summary: dict[str, str]


# --- evaluering.dtu.dk -----------------------------------------------------------------


class EvalSearchEntry(Record):
    term_raw: str  # "F-22-13", "E-19-03", "F-20-03JUL"
    evaluation_id: str
    path: str  # "/kursus/02105/256615"
    title: str | None


class EvalAnswer(Record):
    label: str  # Danish, e.g. "Helt uenig"
    count: int


class EvalQuestion(Record):
    position: str  # "1.1"
    text: str  # Danish
    answers: list[EvalAnswer]  # in page order: disagree ... agree / less ... more time
    responses: int  # "86 besvarelser"


class EvalResultRecord(Record):
    """``/kursus/{code}/{id}``. Only returned when the PIPE-05(a) checks pass."""

    title_raw: str  # "02105 Algoritmer og datastrukturer 1 F26"
    # evaluering.dtu.dk period code from the selected <option>: "F-26-13", "E-24-03" (Jan of
    # the next year), "F-26-03JUN". See dtuca.domain.terms.term_from_eval_period.
    term_raw: str | None
    questions: list[EvalQuestion]


class EvalSearchRecord(Record):
    course_code: str | None
    no_results: bool
    entries: list[EvalSearchEntry]
    # A course with exactly one evaluation: DTU answers the search with that result page itself
    # (no list), so the result is parsed right here.
    inline_result: EvalResultRecord | None = None
