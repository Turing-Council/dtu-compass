"""One course page -> the rows of one (academic year, code) offering (CAT-01, 07, 08, 09, 10)."""

import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import Decimal
from urllib.parse import parse_qs, urlsplit

from dtuca.catalogue.payloads import CourseText
from dtuca.domain.codes import extract_codes
from dtuca.domain.ects import parse_ects
from dtuca.domain.prereqs import PrereqKind, parse_prereqs
from dtuca.domain.slots import parse_schedule
from dtuca.domain.terms import parse_academic_year
from dtuca.pipeline.normalise import fields as f
from dtuca.pipeline.normalise.departments import department_code, scraped_department_name
from dtuca.pipeline.normalise.rows import Issue, Row
from dtuca.pipeline.records import CourseRecord, Teacher

StudyLineVocabulary = Mapping[str, str]  # vocabulary_map(kind='study_line'): raw -> canonical


def vocab_key(raw: str) -> str:
    """Case, spacing and the space before a comma never decide a match."""
    return re.sub(r"\s*,\s*", ", ", " ".join(raw.split())).casefold()


def make_vocabulary(raw_to_canonical: Mapping[str, str]) -> dict[str, str]:
    return {vocab_key(k): v for k, v in raw_to_canonical.items()}


_LEVELS = ("BSc", "MSc", "BEng")


_CATEGORIES = (
    (re.compile(r"^polytechnical foundation \((?:bsc|msc)\),"), "foundation"),
    (re.compile(r"^programme[ -]specific course \((?:bsc|msc)\),"), "programme"),
)


def study_line_category(raw: str) -> str | None:
    """Heading of a raw study-line name: ``foundation`` or ``programme``; None for any other."""
    key = vocab_key(raw)
    return next((name for pattern, name in _CATEGORIES if pattern.match(key)), None)


def study_line_row(canonical: str) -> Row:
    """``"BSc, Data Science and Management"`` -> code ``bsc-data-science-and-management``."""
    level, _, name = canonical.partition(", ")
    if level not in _LEVELS:
        level, name = "", canonical
    code = re.sub(r"[^a-z0-9]+", "-", canonical.casefold()).strip("-")
    return {"code": code, "name": name, "level": level or None}


_ASCII = str.maketrans({"æ": "ae", "ø": "oe", "å": "aa", "Æ": "ae", "Ø": "oe", "Å": "aa"})


def name_key(name: str) -> str:
    """How two sources' spellings of a person's name are matched: spacing and case never differ."""
    return " ".join(name.split()).casefold()


def person_id(teacher: Teacher) -> str:
    """Stable id: the phone-book id of the profile link, else a slug of the name."""
    if teacher.profile_url:
        ids = parse_qs(urlsplit(teacher.profile_url).query).get("id", [])
        if ids and ids[0].isalnum():
            return f"dtu-{ids[0]}"
    ascii_name = unicodedata.normalize("NFKD", teacher.name.translate(_ASCII))
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.casefold().encode("ascii", "ignore").decode())
    return f"name-{slug.strip('-')}"


@dataclass
class OfferingRows:
    course: Row
    edges: list[Row] = field(default_factory=list)
    hints: list[Row] = field(default_factory=list)
    persons: list[Row] = field(default_factory=list)
    course_persons: list[Row] = field(default_factory=list)
    study_lines: list[Row] = field(default_factory=list)
    previous_codes: list[str] = field(default_factory=list)


def _warn(issues: list[Issue], kind: str, year: str, code: str, detail: str) -> None:
    issues.append(
        Issue(kind=kind, severity="warning", code=code, academic_year=year, detail=detail)
    )


def normalise_offering(
    year: str,
    code: str,
    rec: CourseRecord,
    vocabulary: StudyLineVocabulary,
    issues: list[Issue],
) -> OfferingRows:
    if rec.academic_year_raw and parse_academic_year(rec.academic_year_raw) != int(year[:4]):
        _warn(issues, "year_mismatch", year, code, f"page says {rec.academic_year_raw!r}")

    ects = parse_ects(rec.ects_raw)
    if ects is None and f.clean(rec.ects_raw):
        _warn(issues, "bad_ects", year, code, f"cannot read {rec.ects_raw!r}")
    langs = f.languages(rec.language_raw)
    if not langs and f.clean(rec.language_raw):
        _warn(issues, "unknown_language", year, code, repr(rec.language_raw))
    lvls = f.levels(rec.course_type_raw)
    if not lvls and f.clean(rec.course_type_raw):
        _warn(issues, "unknown_level", year, code, repr(rec.course_type_raw))
    forms = f.exam_forms(rec.assessment_raw)
    if not forms and f.clean(rec.assessment_raw):
        _warn(issues, "unknown_exam_form", year, code, repr(rec.assessment_raw))
    aid = f.aids(rec.aid_raw)
    if aid is None and f.clean(rec.aid_raw):
        _warn(issues, "unknown_aid", year, code, repr(rec.aid_raw))
    scale, examiner = f.grading_and_examiner(rec.evaluation_raw)

    schedule = parse_schedule(rec.schedule_raw)
    dur = f.duration(rec.duration_raw)
    span = f.periods_and_span(schedule.periods if schedule else (), dur)
    if span.ambiguous:  # PLAN-12: a human decides, the release is not blocked
        _warn(issues, "ambiguous_span", year, code, span.ambiguous)

    previous = f.previous_codes(rec.previous_course_raw, code)
    lines = _study_lines(year, code, rec, vocabulary, issues)

    course: Row = {
        "academic_year": year,
        "code": code,
        "title_en": f.clean(rec.title_en),
        "title_da": f.clean(rec.title_da),
        "level": lvls,
        "ects": None if ects is None else Decimal(str(ects)).quantize(Decimal("0.1")),
        "language": langs,
        "campus": f.campus(rec.location_raw),
        "department_code": department_code(code),
        "department_name": scraped_department_name(rec.department_raw),
        "offered_periods": span.offered,
        "span_periods": span.span,
        "duration_weeks": dur.weeks,
        "slots": [s.code for s in schedule.slots] if schedule else [],
        "schedule_groups": [list(g) for g in schedule.groups] if schedule else [],
        "exam_form": forms,
        "aids": aid,
        "examiner": examiner,
        "grading_scale": scale,
        "exam_slot": f.exam_slot(rec.exam_date_raw),
        "exam_date_text": f.clean(rec.exam_date_raw),
        "point_lock_codes": _codes(rec.not_applicable_together_with_raw, code),
        "previous_codes": previous,
        "discontinued": False,  # decided once every year is known (CAT-13)
        "text_json": _text(rec),
        # stats_json is filled in once all terms are known
    }
    out = OfferingRows(course, previous_codes=previous, study_lines=lines)
    _prereqs(out, year, code, rec)
    _teachers(out, year, code, rec)
    return out


def _codes(raw: str | None, own: str) -> list[str]:
    return [c for c in extract_codes(raw) if c != own]


def _text(rec: CourseRecord) -> Row:
    exam = "\n".join(t for t in (rec.assessment_raw, rec.exam_duration_raw) if t and f.clean(t))
    return CourseText(
        description=f.clean_html(rec.description_untrusted),
        objectives=f.clean_html(rec.learning_objectives_untrusted),
        content=f.clean_html(rec.content_untrusted),
        remarks=f.clean_html(rec.remarks_untrusted),
        highlighted=f.clean_html(rec.highlighted_message_untrusted),
        scope_and_form=f.plain_to_html(rec.scope_and_form_raw),
        exam=f.plain_to_html(exam),
    ).model_dump(mode="json")


def _study_lines(
    year: str, code: str, rec: CourseRecord, vocabulary: StudyLineVocabulary, issues: list[Issue]
) -> list[Row]:
    rows: dict[str, Row] = {}
    for raw in rec.study_lines or []:
        canonical = vocabulary.get(vocab_key(raw))
        if canonical is None:  # CAT-08: an unknown name stops the publish
            issues.append(
                Issue(
                    kind="unknown_study_line",
                    severity="error",
                    code=code,
                    academic_year=year,
                    detail=raw,
                )
            )
        elif canonical:  # "" = a name that is not a study line
            row: Row = study_line_row(canonical) | {"category": study_line_category(raw)}
            # a course filed twice under one line keeps the heading that has a name
            if rows.get(row["code"], {}).get("category") is None:
                rows[row["code"]] = row
    return list(rows.values())


_KINDS = (
    (PrereqKind.MANDATORY, "mandatory_prerequisites_raw"),
    (PrereqKind.RECOMMENDED, "academic_prerequisites_raw"),
    (PrereqKind.LEGACY, "recommended_prerequisites_raw"),
)


def _prereqs(out: OfferingRows, year: str, code: str, rec: CourseRecord) -> None:
    """Edges point from the required course to this one; one ``group_id`` per OR-group, unique
    per offering so a mandatory and a recommended group never share one. Mandatory prerequisites
    are kept like the others, and codes and text are never stripped of digits or æøå (§5 #14)."""
    group_id = 0
    edges: dict[tuple[str, str, int], Row] = {}
    hints: dict[tuple[str, str], Row] = {}
    for kind, attr in _KINDS:
        parsed = parse_prereqs(getattr(rec, attr), kind)
        for group in parsed.groups:
            codes = [c for c in group.codes if c != code]
            if not codes:
                continue
            group_id += 1
            for from_code in codes:
                edges[(from_code, group.kind.value, group_id)] = {
                    "academic_year": year,
                    "from_code": from_code,
                    "to_code": code,
                    "kind": group.kind.value,
                    "group_id": group_id,
                }
        for hint in parsed.hints:
            hints[(hint.kind.value, hint.text)] = {
                "academic_year": year,
                "code": code,
                "kind": hint.kind.value,
                "text": hint.text,
            }
    out.edges, out.hints = list(edges.values()), list(hints.values())


def _teachers(out: OfferingRows, year: str, code: str, rec: CourseRecord) -> None:
    """Teachers of this year's page (CAT-07, §5 #15): never today's."""
    seen: set[tuple[str, str]] = set()
    for position, t in enumerate(rec.teachers):
        pid = person_id(t)
        if (pid, t.role) in seen:
            continue
        seen.add((pid, t.role))
        out.persons.append({"id": pid, "name": t.name, "profile_url": t.profile_url})
        out.course_persons.append(
            {
                "academic_year": year,
                "code": code,
                "person_id": pid,
                "role": t.role,
                "position": position,
            }
        )
