# ruff: noqa: E501
"""Public open-data export of one release (CAT-14, issue #50), CC BY 4.0 (#28).

Not the internal seed dump (``export.py``): this is what researchers and students download.
Four deterministic files (same release, same bytes; no clock reads):

- ``courses.csv``: one row per current course, its latest offering, plain text, columns below.
- ``courses_all_years.jsonl.gz``: one JSON line per offering (every year, discontinued codes
  too) with grade and evaluation stats and the per-term history of that year.
- ``datapackage.json``: Frictionless Data Package descriptor (schema, licence, sources, as-of).
- ``README.md``: licence, attribution, files, as-of dates.

Missing is ``null`` in JSON and an empty cell in CSV (CAT-11). Scraped HTML is flattened to
plain text (SEC-06): the open data carries no markup. Units are in the column names.

Publishing is gated: a release built with the v1 dataset (GPL-3.0 repo, reuse pending its
author's OK, issue #58) is only published with ``OPENDATA_PUBLISH_V1=true``.
"""

import csv
import gzip
import hashlib
import io
import json
import os
import re
from collections import defaultdict
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

from selectolax.lexbor import LexborHTMLParser

from dtuca.catalogue.payloads import GRADE_COUNT_FIELDS
from dtuca.catalogue.snapshot import Offering, SnapshotData, TermStatRec
from dtuca.domain.terms import parse_term

LICENCE = "CC-BY-4.0"
LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/"
DTU_URL = "https://kurser.dtu.dk"
REPO_URL = "https://github.com/Turing-Council/dtu-compass"
CSV_NAME = "courses.csv"
JSONL_NAME = "courses_all_years.jsonl.gz"
DATAPACKAGE_NAME = "datapackage.json"
README_NAME = "README.md"
V1_ENV = "OPENDATA_PUBLISH_V1"
LIST_SEP = "; "
ATTRIBUTION = (
    "Course information: DTU (Technical University of Denmark), https://kurser.dtu.dk, "
    "collected and processed by DTU Compass (Turing Council)."
)


PENDING = "Local export, licence pending (issue #58): not cleared for redistribution"


class PublishBlocked(RuntimeError):
    pass


_BLOCKS = "p, li, div, ul, ol, tr, table, blockquote, pre, h1, h2, h3, h4, h5, h6"
_BARE_LINK = re.compile(r"\(\s*https?://[^\s)]+\s*\)")
_BREAK = "\x00"


def text_of(html: str | None) -> str | None:
    """Plain text of sanitised course HTML; ``None`` when nothing is left. Only br and block
    elements (p, li, ul, ol, ...) make line breaks; inline tags join their text. Link text is
    kept, a bare ``(https://...)`` after it is dropped."""
    if html is None:
        return None
    tree = LexborHTMLParser(html)
    for node in tree.css("br"):
        node.replace_with(_BREAK)
    for node in tree.css(_BLOCKS):
        node.insert_before(_BREAK)
        node.insert_after(_BREAK)
    raw = tree.text(separator="", strip=False)
    lines = (" ".join(_BARE_LINK.sub("", x).split()) for x in raw.split(_BREAK))
    return "\n".join(x for x in lines if x) or None


def _joined(values: tuple[str, ...]) -> str | None:
    return LIST_SEP.join(values) if values else None


@dataclass(frozen=True)
class Column:
    name: str
    type: str  # Frictionless field type
    description: str
    get: Callable[[Offering], Any]


def _prereq(kind: str) -> Callable[[Offering], str | None]:
    return lambda o: _joined(tuple(sorted({p.from_code for p in o.prereqs if p.kind == kind})))


_L = f" Several values are joined with '{LIST_SEP}'."
# fmt: off
COLUMNS: tuple[Column, ...] = (
    Column("code", "string", "DTU course code, e.g. 02450.", lambda o: o.code),
    Column("academic_year", "string", "Academic year of this row, e.g. 2026-2027.", lambda o: o.academic_year),
    Column("title_en", "string", "English title.", lambda o: o.title_en),
    Column("title_da", "string", "Danish title.", lambda o: o.title_da),
    Column("ects", "number", "ECTS points.", lambda o: o.ects),
    Column("level", "string", "Course level (BSc, MSc, ...)." + _L, lambda o: _joined(o.level)),
    Column("language", "string", "Teaching language." + _L, lambda o: _joined(o.language)),
    Column("campus", "string", "Campus.", lambda o: o.campus),
    Column("department_code", "string", "Department code.", lambda o: o.department_code),
    Column("department_name", "string", "Department name.", lambda o: o.department_name),
    Column("offered_periods", "string", "Semester periods the course runs in." + _L, lambda o: _joined(o.offered_periods)),
    Column("duration_weeks", "integer", "Length of the course in weeks.", lambda o: o.duration_weeks),
    Column("schedule_slots", "string", "Weekly schedule blocks (e.g. E1A)." + _L, lambda o: _joined(o.slots)),
    Column("exam_form", "string", "Assessment form (Written, Oral, Report)." + _L, lambda o: _joined(o.exam_form)),
    Column("aids", "string", "Exam aids allowed.", lambda o: o.aids),
    Column("examiner", "string", "Examiner type (internal/external).", lambda o: o.examiner),
    Column("grading_scale", "string", "Grading scale (7-step, pass/fail).", lambda o: o.grading_scale),
    Column("previous_codes", "string", "Codes of predecessor courses." + _L, lambda o: _joined(o.previous_codes)),
    Column("point_lock_codes", "string", "Courses sharing ECTS credit with this one." + _L, lambda o: _joined(o.point_lock_codes)),
    Column("study_lines", "string", "Study line codes the course belongs to." + _L, lambda o: _joined(o.study_lines)),
    Column("teachers", "string", "Teachers, main first." + _L, lambda o: _joined(tuple(t.name for t in o.teachers))),
    Column("prereq_mandatory", "string", "Mandatory prerequisite course codes." + _L, _prereq("mandatory")),
    Column("prereq_recommended", "string", "Recommended prerequisite course codes." + _L, _prereq("recommended")),
    Column("avg_grade", "number", "Average grade on the 7-step scale, all terms pooled; empty for pass/fail, hidden or missing grades.", lambda o: o.stats.grade.average),
    Column("pass_pct", "number", "Share of students who passed, percent (of all categories, absent included).", lambda o: o.stats.grade.pass_pct),
    Column("fail_pct", "number", "Share who failed, percent.", lambda o: o.stats.grade.fail_pct),
    Column("absent_pct", "number", "Share absent from the exam, percent.", lambda o: o.stats.grade.absent_pct),
    Column("grade_state", "string", "ok, hidden (3 or fewer students) or no_data.", lambda o: o.stats.grade.state.value),
    Column("students_per_term", "integer", "Typical number of exam students per term.", lambda o: o.stats.students_per_term),
    Column("terms_run", "integer", "Number of terms with grade data.", lambda o: o.stats.terms_run),
    Column("rating", "number", "Pooled learning, motivation and feedback evaluation, 1-5.", lambda o: o.stats.eval.rating.average),
    Column("learning", "number", "Evaluation: learning, 1-5.", lambda o: o.stats.eval.learning.average),
    Column("motivation", "number", "Evaluation: motivation, 1-5.", lambda o: o.stats.eval.motivation.average),
    Column("feedback", "number", "Evaluation: feedback, 1-5.", lambda o: o.stats.eval.feedback.average),
    Column("workload", "number", "Evaluation: workload, 1 much less than expected to 5 much more.", lambda o: o.stats.eval.workload.average),
    Column("overworked_pct", "number", "Share of students answering 4 or 5 on workload, percent.", lambda o: o.stats.eval.overworked_pct),
    Column("eval_votes", "integer", "Evaluation responses (largest count of any question).", lambda o: o.stats.votes),
    Column("description_untrusted", "string", "General course objectives, plain text (scraped, untrusted).", lambda o: text_of(o.text.description)),
    Column("learning_objectives_untrusted", "string", "Learning objectives, plain text (scraped, untrusted).", lambda o: text_of(o.text.objectives)),
    Column("content_untrusted", "string", "Course content, plain text (scraped, untrusted).", lambda o: text_of(o.text.content)),
    Column("source_url", "string", "Course page at DTU.", lambda o: f"{DTU_URL}/course/{o.code}"),
)
# fmt: on


_FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


def _cell(v: Any, kind: str) -> str:
    """Empty for null. Text cells that a spreadsheet would run as a formula get a leading
    ``'``; numeric cells are never touched (a negative number must stay one)."""
    if v is None:
        return ""
    out = str(v)
    return "'" + out if kind == "string" and out.startswith(_FORMULA_START) else out


def courses_csv(data: SnapshotData) -> bytes:
    latest: dict[str, Offering] = {}
    for o in data.offerings:
        cur = latest.get(o.code)
        if cur is None or o.academic_year > cur.academic_year:  # "2025-2026" sorts as text
            latest[o.code] = o
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow([c.name for c in COLUMNS])
    for code in sorted(latest):
        if not latest[code].discontinued:
            w.writerow([_cell(c.get(latest[code]), c.type) for c in COLUMNS])
    return buf.getvalue().encode()


def _term_json(t: TermStatRec) -> dict[str, Any]:
    return {
        "term": t.term,
        "grade_counts": None
        if t.grade_counts is None
        else dict(zip(GRADE_COUNT_FIELDS, t.grade_counts, strict=True)),
        "grades_hidden": t.grades_hidden,
        "eval_counts": None
        if t.eval_counts is None
        else t.eval_counts.model_dump(mode="json", exclude={"schema_version"}),
        "inherited_from_code": t.inherited_from_code,
    }


def _offering_json(o: Offering, terms: list[TermStatRec]) -> dict[str, Any]:
    s = o.stats
    return {
        "code": o.code,
        "academic_year": o.academic_year,
        "title_en": o.title_en,
        "title_da": o.title_da,
        "ects": o.ects,
        "level": list(o.level),
        "language": list(o.language),
        "campus": o.campus,
        "department_code": o.department_code,
        "department_name": o.department_name,
        "offered_periods": list(o.offered_periods),
        "span_periods": o.span_periods,
        "duration_weeks": o.duration_weeks,
        "schedule_slots": list(o.slots),
        "exam_form": list(o.exam_form),
        "aids": o.aids,
        "examiner": o.examiner,
        "grading_scale": o.grading_scale,
        "exam_slot": o.exam_slot,
        "exam_date_text_untrusted": o.exam_date_text,
        "point_lock_codes": list(o.point_lock_codes),
        "previous_codes": list(o.previous_codes),
        "discontinued": o.discontinued,
        "study_lines": list(o.study_lines),
        "teachers": [{"name": t.name, "role": t.role} for t in o.teachers],
        "prerequisites": [
            {"code": p.from_code, "kind": p.kind, "group": p.group_id} for p in o.prereqs
        ],
        "prerequisite_notes": [
            {"kind": h.kind, "text_untrusted": text_of(h.text_untrusted)} for h in o.prereq_hints
        ],
        "text_untrusted": {
            k: text_of(v) for k, v in o.text.model_dump(exclude={"schema_version"}).items()
        },
        "stats": {
            "grade_state": s.grade.state.value,
            "avg_grade": s.grade.average,
            "pass_pct": s.grade.pass_pct,
            "fail_pct": s.grade.fail_pct,
            "absent_pct": s.grade.absent_pct,
            "students_per_term": s.students_per_term,
            "terms_run": s.terms_run,
            "rating": s.eval.rating.average,
            "learning": s.eval.learning.average,
            "motivation": s.eval.motivation.average,
            "feedback": s.eval.feedback.average,
            "workload": s.eval.workload.average,
            "overworked_pct": s.eval.overworked_pct,
            "eval_votes": s.votes,
        },
        "terms": [_term_json(t) for t in terms],
        "source_url": f"{DTU_URL}/course/{o.code}",
    }


def courses_jsonl_gz(data: SnapshotData) -> bytes:
    by_code: dict[str, list[Offering]] = defaultdict(list)
    for o in data.offerings:
        by_code[o.code].append(o)
    terms: dict[tuple[str, str], list[TermStatRec]] = defaultdict(list)
    for t in sorted(data.term_stats, key=lambda t: (t.code, t.term)):
        years = {o.academic_year for o in by_code.get(t.code, ())}
        parsed = parse_term(t.term)
        year = parsed.academic_year if parsed else None
        if year not in years and years:
            year = max(years)  # a term outside every offering's year goes to the latest one
        terms[(t.code, year or "")].append(t)
    raw = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=9) as gz:
        for code in sorted(by_code):
            for o in sorted(by_code[code], key=lambda o: o.academic_year):
                row = _offering_json(o, terms[(code, o.academic_year)])
                line = json.dumps(row, separators=(",", ":"), ensure_ascii=False)
                gz.write((line + "\n").encode())
    return raw.getvalue()


def uses_v1(sources: Mapping[str, Any]) -> bool:
    return bool(sources.get("v1"))


def check_publishable(sources: Mapping[str, Any], env: Mapping[str, str] | None = None) -> None:
    """Raise ``PublishBlocked`` for a release with v1-derived rows unless ``OPENDATA_PUBLISH_V1``
    is ``true`` (the v1 author's OK for reuse is open, issue #58)."""
    env = os.environ if env is None else env
    if uses_v1(sources) and env.get(V1_ENV, "").lower() != "true":
        raise PublishBlocked(
            "this release contains rows derived from the v1 dataset (JonatanRasmussen/"
            "dtu-course-browser, GPL-3.0). Its reuse under CC BY 4.0 is pending the original "
            f"author's OK (issue #58). Set {V1_ENV}=true once that is settled."
        )


def _iso(d: date | None) -> str | None:
    return None if d is None else d.isoformat()


def _datapackage(
    data: SnapshotData, sources: Mapping[str, Any], files: dict[str, bytes], licensed: bool
) -> dict[str, Any]:
    asof = data.data_as_of
    srcs: list[dict[str, Any]] = [
        {"title": "DTU Course Base (course information, grades, evaluations)", "path": DTU_URL}
    ]
    if v1 := sources.get("v1"):
        srcs.append(
            {
                "title": "DTU Course Browser v1 historical dataset",
                "path": str(v1.get("repo") or ""),
                "version": v1.get("commit"),
            }
        )

    def resource(name: str, extra: dict[str, Any]) -> dict[str, Any]:
        b = files[name]
        return {
            "name": name.split(".")[0],
            "path": name,
            "bytes": len(b),
            "hash": "sha256:" + hashlib.sha256(b).hexdigest(),
            "encoding": "utf-8",
            **extra,
        }

    fields = [{"name": c.name, "type": c.type, "description": c.description} for c in COLUMNS]
    return {
        "name": "dtu-compass-courses",
        "title": "DTU courses: catalogue, grades and evaluations",
        "version": str(data.release_id),
        "description": "DTU course catalogue with grade and course-evaluation statistics. "
        + ATTRIBUTION,
        "licenses": [
            {"name": LICENCE, "path": LICENCE_URL, "title": "Creative Commons Attribution 4.0"}
            if licensed
            else {"name": "licence-pending", "title": PENDING},
        ],
        "sources": srcs,
        "homepage": REPO_URL,
        "dataAsOf": {
            "info": _iso(asof.info),
            "grades": _iso(asof.grades),
            "evaluations": _iso(asof.evals),
        },
        "resources": [
            resource(
                CSV_NAME,
                {
                    "format": "csv",
                    "mediatype": "text/csv",
                    "dialect": {"delimiter": ",", "lineTerminator": "\n"},
                    "description": "One row per current course (latest offering).",
                    "schema": {"fields": fields, "primaryKey": "code", "missingValues": [""]},
                },
            ),
            resource(
                JSONL_NAME,
                {
                    "format": "jsonl",
                    "mediatype": "application/x-ndjson",
                    "compression": "gz",
                    "description": "One JSON object per offering (code + academic_year), all "
                    "years, with stats and per-term history.",
                },
            ),
        ],
    }


def _readme(data: SnapshotData, sources: Mapping[str, Any], licensed: bool) -> str:
    a = data.data_as_of
    lines = [
        "# DTU courses open dataset",
        "",
        f"Release {data.release_id}. "
        + (f"Licence: [{LICENCE}]({LICENCE_URL})." if licensed else f"**{PENDING}**"),
        "",
        f"**Attribution:** {ATTRIBUTION}",
        "",
        "## Data as of",
        "",
        f"- course information: {_iso(a.info) or 'unknown'}",
        f"- grades: {_iso(a.grades) or 'unknown'}",
        f"- evaluations: {_iso(a.evals) or 'unknown'}",
        "",
        "## Files",
        "",
        f"- `{CSV_NAME}`: one row per current course (latest offering). Empty cell = missing.",
        f"- `{JSONL_NAME}`: one JSON object per offering, every year, with per-term history.",
        f"- `{DATAPACKAGE_NAME}`: Frictionless Data Package descriptor with the column schema.",
        "",
        f"Column documentation: docs/data/open-dataset.md in {REPO_URL}.",
        "Text is plain text; missing values are null (JSON) or empty (CSV).",
    ]
    if v1 := sources.get("v1"):
        lines += [
            "",
            "## Historical data",
            "",
            "Older years come from the DTU Course Browser v1 dataset "
            f"({v1.get('repo')}, commit {v1.get('commit')}).",
        ]
    return "\n".join(lines) + "\n"


def build_files(
    data: SnapshotData, sources: Mapping[str, Any], *, cleared: bool = False
) -> dict[str, bytes]:
    """The four files, name -> bytes. Pure and deterministic. A release with v1-derived rows
    claims CC BY 4.0 only when ``cleared`` (the publish gate passed); else it says licence pending."""
    licensed = cleared or not uses_v1(sources)
    files = {CSV_NAME: courses_csv(data), JSONL_NAME: courses_jsonl_gz(data)}
    files[README_NAME] = _readme(data, sources, licensed).encode()
    package = _datapackage(data, sources, files, licensed)
    files[DATAPACKAGE_NAME] = (json.dumps(package, indent=2, ensure_ascii=False) + "\n").encode()
    return files


def write_opendata(
    data: SnapshotData, sources: Mapping[str, Any], out: Path, *, cleared: bool = False
) -> dict[str, int]:
    out.mkdir(parents=True, exist_ok=True)
    files = build_files(data, sources, cleared=cleared)
    for name, b in files.items():
        (out / name).write_bytes(b)
    return {n: len(b) for n, b in files.items()}
