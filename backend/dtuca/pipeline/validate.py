"""Validate a candidate release before it can be published (PIPE-06, DQ-01).

Blocking (``errors``): payloads that do not match the catalogue contract, rows pointing at
nothing, duplicate keys, an unknown study-line name (CAT-08), more than 5 % of the previous
release's offerings lost, more than 5 % of a source's pages failing to parse, or an expected v1
file that is missing, has the wrong hash or cannot be parsed. Everything else
(``warnings``: ambiguous period spans, unreadable values, a sample diff, a programme rule file
naming courses the release lacks (CAT-16)) is for a human. Pure but for reading the packaged
rule files: the previous release comes in as ``PreviousRelease``.
"""

from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ValidationError

from dtuca.catalogue.curricula import load_curricula, missing_codes
from dtuca.catalogue.payloads import CourseStats, CourseText, TermEvalCounts
from dtuca.pipeline.normalise.fields import SENTINELS
from dtuca.pipeline.normalise.rows import Issue, ReleaseRows, Row

MAX_LOSS = 0.05  # share of the previous offerings that may disappear
MAX_PARSE_FAILURES = 0.05  # share of a source's parsed pages that may fail
SAMPLE = 10

# Columns compared in the sample diff.
DIFF_FIELDS = ("title_en", "ects", "language", "slots", "offered_periods", "level", "campus")


@dataclass(frozen=True, slots=True)
class PreviousRelease:
    """The live release as the validator needs it: (year, code) -> the DIFF_FIELDS values."""

    release_id: int
    offerings: Mapping[tuple[str, str], Mapping[str, Any]]


class ValidationReport(BaseModel):
    ok: bool
    errors: list[str]
    warnings: list[str]
    counts: dict[str, int]
    previous: dict[str, int] | None  # release_id, offerings
    lost_offerings: int
    parse: dict[str, dict[str, int]]
    unknown_vocabulary: dict[str, int]  # study-line name -> offerings using it
    ambiguous_spans: list[Issue]
    warning_samples: dict[str, list[Issue]]  # first few per warning kind
    sample_diff: dict[str, Any]


def _norm(value: Any) -> Any:
    if isinstance(value, list | tuple):
        return [_norm(v) for v in value]
    return float(value) if hasattr(value, "quantize") else value


def _schema_errors(rows: ReleaseRows) -> list[str]:
    errors: list[str] = []
    keys = Counter((c["academic_year"], c["code"]) for c in rows.courses)
    errors += [f"duplicate offering {k}" for k, n in keys.items() if n > 1]
    for c in rows.courses:
        where = f"{c['code']} {c['academic_year']}"
        for key, model in (("text_json", CourseText), ("stats_json", CourseStats)):
            try:
                model.model_validate(c.get(key))
            except ValidationError as e:
                errors.append(f"{where}: {key} invalid: {e.errors()[0]['msg']}")
        for col in ("title_en", "title_da", "aids", "examiner", "grading_scale", "campus"):
            v = c.get(col)
            if isinstance(v, str) and (not v.strip() or v.strip().casefold() in SENTINELS):
                errors.append(f"{where}: {col} holds a placeholder string, not null (CAT-11)")
    term_keys = Counter((t["code"], t["term"]) for t in rows.term_stats)
    errors += [f"duplicate term stats {k}" for k, n in term_keys.items() if n > 1]
    for t in rows.term_stats:
        counts = t["grade_counts"]
        if counts is not None and (len(counts) != 10 or min(counts) < 0):
            errors.append(f"{t['code']} {t['term']}: grade_counts must be 10 non-negative ints")
        if t["eval_counts"] is not None:
            try:
                TermEvalCounts.model_validate(t["eval_counts"])
            except ValidationError as e:
                errors.append(
                    f"{t['code']} {t['term']}: eval_counts invalid: {e.errors()[0]['msg']}"
                )
    offerings = set(keys)
    persons, lines = set(rows.persons), set(rows.study_lines)
    dangling = {
        "course_person": sum(
            (r["academic_year"], r["code"]) not in offerings or r["person_id"] not in persons
            for r in rows.course_persons
        ),
        "prereq_hint": sum(
            (r["academic_year"], r["code"]) not in offerings for r in rows.prereq_hints
        ),
        "prereq_edge": sum(
            (r["academic_year"], r["to_code"]) not in offerings for r in rows.prereq_edges
        ),
        "course_study_line": sum(
            (r["academic_year"], r["code"]) not in offerings or r["study_line_code"] not in lines
            for r in rows.course_study_lines
        ),
    }
    errors += [f"{n} {t} rows point at a missing target" for t, n in dangling.items() if n]
    return errors


def _sample_diff(new: list[Row], previous: PreviousRelease | None) -> dict[str, Any]:
    if previous is None:
        return {}
    now = {(c["academic_year"], c["code"]): c for c in new}
    changed = [
        {"key": list(k), "before": before, "after": after}
        for k, c in now.items()
        if k in previous.offerings
        and (before := {f: _norm(previous.offerings[k].get(f)) for f in DIFF_FIELDS})
        != (after := {f: _norm(c.get(f)) for f in DIFF_FIELDS})
    ]
    return {
        "added": [list(k) for k in sorted(now.keys() - previous.offerings.keys())][:SAMPLE],
        "lost": [list(k) for k in sorted(previous.offerings.keys() - now.keys())][:SAMPLE],
        "changed_count": len(changed),
        "changed": changed[:SAMPLE],
    }


def validate(rows: ReleaseRows, previous: PreviousRelease | None = None) -> ValidationReport:
    errors = _schema_errors(rows)
    warnings: list[str] = []
    if not rows.courses:
        errors.append("no courses in this release")

    unknown = Counter(i.detail for i in rows.issues if i.kind == "unknown_study_line")
    errors += [
        f"unknown study line {name!r} ({n} offerings): add it to vocabulary_map"
        for name, n in unknown.items()
    ]

    parse = {s: dict(c) for s, c in rows.sources.get("parse", {}).items()}
    for source, c in parse.items():
        attempted = c.get("ok", 0) + c.get("failed", 0)
        if attempted and c.get("failed", 0) / attempted > MAX_PARSE_FAILURES:
            errors.append(f"{source}: {c['failed']} of {attempted} pages failed to parse")
    for e in rows.sources.get("parse_errors", [])[:5]:
        warnings.append(f"parse: {e['count']} x {e['source']}: {e['error']}")

    v1 = rows.sources.get("v1") or {}
    errors += [f"v1: {p}" for p in v1.get("problems", [])]  # an expected file is missing or wrong
    warnings += v1.get("warnings", [])

    ambiguous = [i for i in rows.issues if i.kind == "ambiguous_span"]
    if ambiguous:
        warnings.append(f"{len(ambiguous)} offerings with an ambiguous period/span (PLAN-12)")
    other = [i for i in rows.issues if i.severity == "warning" and i.kind != "ambiguous_span"]
    samples: dict[str, list[Issue]] = {}
    for issue in other:
        samples.setdefault(issue.kind, []).append(issue)
    warnings += [
        f"{len(v)} x {kind}" for kind, v in sorted(samples.items(), key=lambda kv: -len(kv[1]))
    ]

    known = {c["code"] for c in rows.courses}
    try:  # reviewed files: a gap hides the programme, a bad file is a warning; never a blocker
        curricula = load_curricula()
    except ValueError as e:
        curricula = {}
        warnings.append(f"curricula: {e}")
    for code, cur in curricula.items():
        if missing := missing_codes(cur, known):
            warnings.append(
                f"programme {code} is hidden: {len(missing)} curriculum course codes are not in "
                f"this release ({', '.join(missing[:10])}{', ...' if len(missing) > 10 else ''})"
            )

    by_name = sum(1 for pid in rows.persons if pid.startswith("name-"))
    if by_name:
        warnings.append(
            f"{by_name} persons identified by name only (no phone-book link): "
            "two people may be merged, or one split"
        )

    lost = 0
    if previous is not None:
        now = {(c["academic_year"], c["code"]) for c in rows.courses}
        lost = len(previous.offerings.keys() - now)
        if previous.offerings and lost / len(previous.offerings) > MAX_LOSS:
            errors.append(
                f"{lost} of {len(previous.offerings)} offerings of release "
                f"{previous.release_id} are missing (limit {MAX_LOSS:.0%})"
            )
    return ValidationReport(
        ok=not errors,
        errors=errors,
        warnings=warnings,
        counts={
            "offerings": len(rows.courses),
            "codes": len({c["code"] for c in rows.courses}),
            "term_stats": len(rows.term_stats),
            "prereq_edges": len(rows.prereq_edges),
            "prereq_hints": len(rows.prereq_hints),
            "persons": len(rows.persons),
            "course_persons": len(rows.course_persons),
            "study_lines": len(rows.study_lines),
            "discontinued_offerings": sum(1 for c in rows.courses if c["discontinued"]),
        },
        previous=None
        if previous is None
        else {"release_id": previous.release_id, "offerings": len(previous.offerings)},
        lost_offerings=lost,
        parse=parse,
        unknown_vocabulary=dict(unknown),
        ambiguous_spans=ambiguous[:25],
        warning_samples={k: v[:SAMPLE] for k, v in samples.items()},
        sample_diff=_sample_diff(rows.courses, previous),
    )
