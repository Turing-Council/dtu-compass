"""Parsed records -> release rows (docs/rebuild/02-architecture.md section 8, "normalise").

Pure: no database, no network. The vocabulary (study-line names) is passed in.
"""

from collections.abc import Mapping

from dtuca.domain.terms import parse_academic_year
from dtuca.pipeline.corpus import Corpus
from dtuca.pipeline.normalise.offering import make_vocabulary, name_key, normalise_offering
from dtuca.pipeline.normalise.rows import Issue, ReleaseRows
from dtuca.pipeline.normalise.stats import course_stats, own_terms, term_row, with_predecessors


def normalise(corpus: Corpus, study_lines: Mapping[str, str]) -> ReleaseRows:
    vocabulary = make_vocabulary(study_lines)
    rows = ReleaseRows()
    latest_previous: dict[str, tuple[str, list[str]]] = {}  # code -> (year, previous_codes)

    # Oldest year first, so the newest page wins a person's name and the latest previous_codes.
    for (year, code), rec in sorted(corpus.courses.items(), key=lambda kv: _year_key(kv[0])):
        o = normalise_offering(year, code, rec, vocabulary, rows.issues)
        rows.courses.append(o.course)
        rows.prereq_edges += o.edges
        rows.prereq_hints += o.hints
        rows.course_persons += o.course_persons
        for p in o.persons:
            rows.persons[p["id"]] = {**p, "photo_url": corpus.photos.get(name_key(p["name"]))}
        for line in o.study_lines:
            rows.study_lines[line["code"]] = {k: v for k, v in line.items() if k != "category"}
            rows.course_study_lines.append(
                {
                    "academic_year": year,
                    "code": code,
                    "study_line_code": line["code"],
                    "category": line["category"],
                }
            )
        latest_previous[code] = (year, o.previous_codes)

    codes = sorted(latest_previous)
    terms = with_predecessors(
        codes,
        own_terms(corpus.grades, corpus.evals, rows.issues),
        {c: prev for c, (_, prev) in latest_previous.items()},
    )
    stats = {c: course_stats(t).model_dump(mode="json") for c, t in terms.items()}
    live = _live_codes(corpus, rows.issues)
    for course in rows.courses:
        course["stats_json"] = stats[course["code"]]
        course["discontinued"] = live is not None and course["code"] not in live  # CAT-13
    rows.term_stats = [term_row(c, t, d) for c in codes for t, d in sorted(terms[c].items())]

    rows.info_as_of = corpus.fetched.get("info")
    rows.grades_as_of = corpus.fetched.get("grades")
    rows.evals_as_of = corpus.fetched.get("evals")
    rows.sources = {
        **corpus.provenance,
        "fetched": {s: d.isoformat() for s, d in sorted(corpus.fetched.items())},
        "years": list(corpus.years),
        "parse": {s: dict(c) for s, c in corpus.parse.items()},
        "parse_errors": [
            {"source": s, "error": e, "count": n}
            for (s, e), n in corpus.parse_errors.most_common(20)
        ],
    }
    return rows


def _year_key(key: tuple[str, str]) -> tuple[int, str]:
    return (parse_academic_year(key[0]) or 0, key[1])


def _live_codes(corpus: Corpus, issues: list[Issue]) -> set[str] | None:
    """Codes offered in the latest requested year (course page or archive list); ``None`` when
    that year has no data at all, in which case nothing is flagged discontinued."""
    latest = max(corpus.years, key=lambda y: parse_academic_year(y) or 0)
    live = {c for (y, c) in corpus.courses if y == latest} | corpus.archive_codes.get(latest, set())
    if not live:
        issues.append(
            Issue(
                kind="no_latest_year",
                severity="warning",
                academic_year=latest,
                detail="no course data for the latest year: discontinued flags not set",
            )
        )
        return None
    return live
