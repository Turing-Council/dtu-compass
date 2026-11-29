"""Raw store -> parsed records for the requested academic years (PIPE-05: parse failures are
counted per source, never raised).

Reads the newest copy of every stored page, so the same store serves any number of runs.
Pages of other years (and evaluation terms outside the requested years) are ignored.
"""

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date
from typing import Any
from urllib.parse import urlsplit

from dtuca.domain.codes import normalise_code
from dtuca.domain.terms import term_from_eval_period, term_from_exam_period
from dtuca.pipeline.fetch.sources import classify, grades_periods
from dtuca.pipeline.fetch.store import RawStore
from dtuca.pipeline.records import (
    ArchiveCodePageRecord,
    CourseRecord,
    EvalResultRecord,
    EvalSearchRecord,
    GradesRecord,
)

# Parse errors that are an ordinary answer, not a parser problem.
_EXPECTED_MISS = ("no #pagecontents", "not found")


@dataclass
class Corpus:
    years: tuple[str, ...]
    courses: dict[tuple[str, str], CourseRecord] = field(default_factory=dict)  # (year, code)
    archive_codes: dict[str, set[str]] = field(default_factory=dict)  # year -> codes
    grades: dict[tuple[str, str], GradesRecord] = field(default_factory=dict)  # (code, term)
    evals: dict[tuple[str, str], list[EvalResultRecord]] = field(
        default_factory=lambda: defaultdict(list)
    )  # (code, term)
    parse: dict[str, Counter[str]] = field(default_factory=dict)  # source -> ok/failed/...
    parse_errors: Counter[tuple[str, str]] = field(default_factory=Counter)  # (source, message)
    fetched: dict[str, date] = field(default_factory=dict)  # source -> newest fetch date
    # Other sources merged in (dtuca.pipeline.sources.v1): portrait URL per person name key, and
    # what to record in ``sources_json``.
    photos: dict[str, str] = field(default_factory=dict)
    provenance: dict[str, Any] = field(default_factory=dict)


def term_of_grades(period: str) -> str | None:
    term = term_from_exam_period(period)
    return None if term is None else str(term)


def load_corpus(store: RawStore, years: list[str]) -> Corpus:
    corpus = Corpus(tuple(years))
    wanted_years = set(years)
    periods = {p for y in years for p in grades_periods(y)}
    for doc in store.iter_latest():
        found = classify(doc.url)
        if found is None:
            continue
        source, parser = found
        segs = [s for s in urlsplit(doc.url).path.split("/") if s]
        if source in ("archive", "info") and segs[1] not in wanted_years:
            continue
        if source == "grades" and segs[3] not in periods:
            continue
        counts = corpus.parse.setdefault(source, Counter())
        if doc.status >= 400:
            counts["skipped"] += 1
            continue
        result = parser(doc.text())
        if source != "archive":
            day = doc.fetched_at.date()
            corpus.fetched[source] = max(day, corpus.fetched.get(source, day))
        if result.record is None:
            error = result.error or "?"
            if result.dropped:
                counts["dropped"] += 1
            elif error.startswith(_EXPECTED_MISS):
                counts["skipped"] += 1
            else:
                counts["failed"] += 1
                corpus.parse_errors[(source, error)] += 1
            continue
        counts["ok"] += 1
        _store(corpus, source, segs, result.record, wanted_years)
    return corpus


def _store(corpus: Corpus, source: str, segs: list[str], record: object, years: set[str]) -> None:
    match source, record:
        case "archive", ArchiveCodePageRecord():
            codes = (normalise_code(c.code) for c in record.courses)
            corpus.archive_codes.setdefault(segs[1], set()).update(c for c in codes if c)
        case "info", CourseRecord():
            code = normalise_code(segs[2]) or normalise_code(record.code)
            if code:
                corpus.courses[(segs[1], code)] = record
        case "grades", GradesRecord():
            code, term = normalise_code(segs[2]), term_of_grades(segs[3])
            if code and term:
                corpus.grades[(code, term)] = record
        case "evals", EvalResultRecord():
            _add_eval(corpus, segs[1], record, years)
        case "evals", EvalSearchRecord() if record.inline_result is not None:
            _add_eval(corpus, record.course_code, record.inline_result, years)


def _add_eval(
    corpus: Corpus, raw_code: str | None, record: EvalResultRecord, years: set[str]
) -> None:
    code = normalise_code(raw_code)
    term = term_from_eval_period(record.term_raw) if record.term_raw else None
    if term is None:
        corpus.parse_errors[("evals", f"unparseable evaluation period {record.term_raw!r}")] += 1
    elif code and term.academic_year in years:
        corpus.evals[(code, str(term))].append(record)
