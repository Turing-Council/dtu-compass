"""v1 files in the raw store -> ``V1Data`` -> merged into the live-fetched ``Corpus``.

Merge rule (issue #46): where our own fetch has data, it wins and v1 only fills the rest.

- offerings: per (academic year, code) a page we fetched replaces v1's whole row;
- grades: per (code, exam term);
- evaluations: per (code, semester ``E24``/``F25``): v1 does not tell the 13-week period from the
  3-week ones, so v1 is used for a semester only when we have no evaluation of that code in it;
- teachers: the names of a v1 row get a profile link when the same name has exactly one known
  phone-book id (from our pages, or from the portrait URLs v1 saved); portraits are matched by
  name only.
"""

from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

import httpx

from dtuca.domain.ects import parse_ects
from dtuca.domain.terms import Term, parse_term, term_from_semester_code
from dtuca.pipeline.corpus import Corpus
from dtuca.pipeline.fetch import Fetcher, FetchRequest, RawStore
from dtuca.pipeline.normalise.offering import name_key
from dtuca.pipeline.records import CourseRecord, EvalResultRecord, GradesRecord, Teacher
from dtuca.pipeline.sources.v1 import files
from dtuca.pipeline.sources.v1.parse import (
    V1FormatError,
    parse_archive_json,
    parse_evals_csv,
    parse_grades_csv,
    parse_info_csv,
    parse_orbit_json,
)

PHONEBOOK_URL = "http://www.dtu.dk/Service/Telefonbog.aspx?id={}&type=person&lg=showcommon"
FOREVER = timedelta(days=36500)  # the URL names a commit: the content never changes


class V1Missing(RuntimeError):
    """A needed file is neither in the raw store nor (with ``--no-fetch``) fetchable."""


@dataclass
class V1Data:
    commit: str
    years: tuple[str, ...]
    courses: dict[tuple[str, str], CourseRecord] = field(default_factory=dict)  # (year, code)
    archive_codes: dict[str, set[str]] = field(default_factory=dict)  # year -> codes
    grades: dict[tuple[str, str], GradesRecord] = field(default_factory=dict)  # (code, term)
    evals: dict[tuple[str, str], EvalResultRecord] = field(default_factory=dict)  # (code, term)
    photos: dict[str, str] = field(default_factory=dict)  # name key -> portrait URL
    phonebook: dict[str, set[str]] = field(default_factory=dict)  # name key -> phone-book ids
    parse: dict[str, Counter[str]] = field(default_factory=dict)  # source -> ok/failed/skipped
    parse_errors: Counter[tuple[str, str]] = field(default_factory=Counter)
    file_sha256: dict[str, str] = field(default_factory=dict)  # file name -> sha256
    missing: list[str] = field(default_factory=list)  # files v1 does not have (HTTP >= 400)


async def fetch_v1(
    store: RawStore,
    years: list[str],
    commit: str = files.COMMIT,
    *,
    concurrency: int = 4,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Counter[str]:
    """Download what a run over ``years`` needs; files already in the store are not fetched
    again (``cached``). Returns counts of fetched / cached / http_error / failed."""
    counts: Counter[str] = Counter()
    async with Fetcher(
        store, max_per_host=concurrency, max_age=FOREVER, transport=transport
    ) as fetcher:
        reqs = [FetchRequest(files.url(n, commit)) for n in files.names_for(years)]
        for outcome in await fetcher.fetch_many(reqs):
            if outcome.doc is None:
                counts["failed"] += 1
            else:
                counts["cached" if outcome.from_cache else "fetched"] += 1
                if outcome.doc.status >= 400:
                    counts["http_error"] += 1
    return counts


def load_v1(store: RawStore, years: list[str], commit: str = files.COMMIT) -> V1Data:
    """Parse the stored v1 files of ``years``. Raises ``V1Missing`` when none was ever fetched."""
    data = V1Data(commit, tuple(years))

    def read(name: str) -> str | None:
        doc = store.latest(files.url(name, commit))
        if doc is None or doc.status >= 400:
            data.missing.append(name)
            return None
        data.file_sha256[name] = doc.sha256
        return doc.text()

    def bad(source: str, name: str, error: V1FormatError) -> None:
        data.parse.setdefault(source, Counter())["failed"] += 1
        data.parse_errors[(source, f"{name}: {error}")] += 1

    for year in years:
        titles: dict[str, str | None] = {}
        if (text := read(files.archive_name(year))) is not None:
            try:
                titles = parse_archive_json(text, year)
                data.archive_codes[year] = set(titles)
            except V1FormatError as e:
                bad("v1_archive", files.archive_name(year), e)
        if (text := read(files.info_name(year))) is not None:
            try:
                info = parse_info_csv(text, year, titles)
            except V1FormatError as e:
                bad("v1_info", files.info_name(year), e)
            else:
                counts = data.parse.setdefault("v1_info", Counter())
                for code, record in info.records.courses.items():
                    data.courses[(year, code)] = record
                for key, ids in info.records.phonebook.items():
                    data.phonebook.setdefault(key, set()).update(ids)
                counts["ok"] += len(info.records.courses)
                counts["failed"] += len(info.failed)
                for code, reason in info.failed[:20]:
                    data.parse_errors[("v1_info", f"{year} {code}: {reason}")] += 1
        if (text := read(files.orbit_name(year))) is not None:
            try:
                for name, url in parse_orbit_json(text).items():
                    if url is not None:  # years run oldest first: the newest URL wins
                        data.photos[name_key(name)] = url
            except V1FormatError as e:
                bad("v1_orbit", files.orbit_name(year), e)
        for sem in files.semesters(year):
            term = term_from_semester_code(sem)
            if term is None:
                continue
            _load_semester(data, read, bad, sem, term)

    if not data.file_sha256:
        raise V1Missing(
            f"no v1 file in the raw store for commit {commit}: run without --no-fetch once"
        )
    return data


def _load_semester(
    data: V1Data,
    read: Callable[[str], str | None],
    bad: Callable[[str, str, V1FormatError], None],
    sem: str,
    term: Term,
) -> None:
    if (text := read(files.grades_name(sem))) is not None:
        counts = data.parse.setdefault("v1_grades", Counter())
        try:
            grades = parse_grades_csv(text, sem)
        except V1FormatError as e:
            bad("v1_grades", files.grades_name(sem), e)
        else:
            for code, grade in grades.records.items():
                if grade is None:
                    counts["skipped"] += 1  # all "No data": no exam, or hidden: unknown
                else:
                    counts["ok"] += 1
                    data.grades[(code, str(term))] = grade
            counts["failed"] += len(grades.failed)
            for code, reason in grades.failed[:20]:
                data.parse_errors[("v1_grades", f"{sem} {code}: {reason}")] += 1
    if (text := read(files.evals_name(sem))) is not None:
        eval_counts = data.parse.setdefault("v1_evals", Counter())
        try:
            evals = parse_evals_csv(text, sem)
        except V1FormatError as e:
            bad("v1_evals", files.evals_name(sem), e)
        else:
            eval_counts["ok"] += len(evals.records)
            eval_counts["failed"] += len(evals.failed)
            for code, record in evals.records.items():
                data.evals[(code, str(term))] = record
            for code, reason in evals.failed[:20]:
                data.parse_errors[("v1_evals", f"{sem} {code}: {reason}")] += 1


def _linked(teachers: list[Teacher], links: dict[str, set[str]]) -> list[Teacher]:
    """Give a teacher the profile link of the one person that name is known to be."""
    out: list[Teacher] = []
    for t in teachers:
        urls = links.get(name_key(t.name), set())
        out.append(t.model_copy(update={"profile_url": next(iter(urls))}) if len(urls) == 1 else t)
    return out


def merge_v1(corpus: Corpus, v1: V1Data) -> None:
    """Add what v1 knows to ``corpus`` (in place) without replacing anything we fetched."""
    years = set(corpus.years)
    links: dict[str, set[str]] = {}
    for key, ids in v1.phonebook.items():
        links[key] = {PHONEBOOK_URL.format(i) for i in ids}
    for rec in corpus.courses.values():
        for t in rec.teachers:
            if t.profile_url:  # our own links decide: a name with two of them stays unlinked
                links.setdefault(name_key(t.name), set()).add(t.profile_url)
    # v1 cannot tell 1,5 from 15 ECTS: a page we fetched for the same code decides
    small_ects = {
        c: r.ects_raw for (_, c), r in corpus.courses.items() if parse_ects(r.ects_raw) == 1.5
    }
    used = Counter[str]()

    for (year, code), rec in v1.courses.items():
        if year in years and (year, code) not in corpus.courses:
            update: dict[str, Any] = {"teachers": _linked(rec.teachers, links)}
            if rec.ects_raw == "15" and code in small_ects:
                update["ects_raw"] = small_ects[code]
                used["ects_fixed"] += 1
            corpus.courses[(year, code)] = rec.model_copy(update=update)
            used["offerings"] += 1
    for year, codes in v1.archive_codes.items():
        if year in years:
            corpus.archive_codes.setdefault(year, set()).update(codes)

    for (code, term), record in v1.grades.items():
        if (code, term) not in corpus.grades and _in_years(term, years):
            corpus.grades[(code, term)] = record
            used["grade_terms"] += 1

    ours = {(code, _semester(term)) for code, term in corpus.evals}
    for (code, term), eval_record in v1.evals.items():
        if (code, _semester(term)) not in ours and _in_years(term, years):
            corpus.evals[(code, term)].append(eval_record)
            used["eval_terms"] += 1

    for key, url in v1.photos.items():
        corpus.photos.setdefault(key, url)
    for source, counts in v1.parse.items():
        corpus.parse[source] = counts
    for item, n in v1.parse_errors.most_common(20):
        corpus.parse_errors[item] += n
    corpus.provenance["v1"] = {
        "repo": files.REPO,
        "commit": v1.commit,
        "files": dict(sorted(v1.file_sha256.items())),
        "files_not_in_v1": sorted(v1.missing),
        "used": dict(used),
        "portraits": len(v1.photos),
    }


def _in_years(term: str, years: set[str]) -> bool:
    t = parse_term(term)
    return t is not None and t.academic_year in years


def _semester(term: str) -> str | None:
    t = parse_term(term)
    return None if t is None else t.semester_code
