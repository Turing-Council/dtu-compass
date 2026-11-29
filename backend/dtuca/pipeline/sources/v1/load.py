"""v1 files in the raw store -> ``V1Data`` -> merged into the live-fetched ``Corpus``.

The manifest (``files.Pin``) lists the files a run expects and their sha256. A file that is
missing, has another hash or cannot be parsed is a *problem*: the release is still written, but
its validation fails (a whole year of history must never go missing silently).

Merge rule (issue #46): where our own fetch has data, it wins and v1 only fills the rest.

- offerings: per (academic year, code) a page we fetched replaces v1's whole row;
- grades: per (code, exam term);
- evaluations: per (code, semester ``E24``/``F25``): v1 does not tell the 13-week period from the
  3-week ones, so v1 is used for a semester only when we have no evaluation of that code in it;
- teachers: the names of a v1 row get a profile link when the same name has exactly one known
  phone-book id (from our pages, or from the portrait URLs v1 saved); portraits are matched by
  name only; names v1 ran together are split where the parts are known people.
"""

import hashlib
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
from dtuca.pipeline.sources.v1.files import Pin
from dtuca.pipeline.sources.v1.parse import (
    V1FormatError,
    parse_archive_json,
    parse_evals_csv,
    parse_grades_csv,
    parse_info_csv,
    parse_orbit_json,
)

PHONEBOOK_URL = "http://www.dtu.dk/Service/Telefonbog.aspx?id={}&type=person&lg=showcommon"
FOREVER = timedelta(days=36500)  # the URL names a commit and the manifest checks the bytes

# What v1 cannot give us, recorded in every release that uses it (shown by get_dataset_info).
KNOWN_LIMITS = (
    "grades hidden for <= 3 students cannot be told from no exam: such terms are unknown, "
    "never hidden",
    "ABSENT leaves out 'Ikke godkendt' (v1 bug, requirements 5 #13): the absent share of terms "
    "that come only from v1 is too low",
    "evaluations of a semester (E24) fold the January period into autumn",
    "no evaluations before autumn 2021 (old questionnaire)",
    "ECTS 1,5 reads as 15 when no page of ours for that code says otherwise",
    "study lines exist only for 2026-2027",
    "teachers without e-mail or phone may be run together in one name",
)


class V1Missing(RuntimeError):
    """No verified v1 file at all: nothing to merge."""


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
    file_sha256: dict[str, str] = field(default_factory=dict)  # verified file name -> sha256
    # An expected file that is missing, has the wrong hash or cannot be parsed: blocks publishing
    problems: list[str] = field(default_factory=list)


def _sha256(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()


async def fetch_v1(
    store: RawStore,
    years: list[str],
    pin: Pin | None = None,
    *,
    concurrency: int = 4,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Counter[str]:
    """Download the files a run over ``years`` expects; files already in the store are not
    fetched again (``cached``). A download whose hash is not the manifest's is refused and not
    stored (``failed``), redirects are not followed, and a cached copy is checked again.
    Returns counts of fetched / cached / http_error / failed."""
    pin = pin or files.pinned()
    by_url = {pin.url(n): n for n in pin.expected(years)}

    def accept(req: FetchRequest, body: bytes) -> str | None:
        name = by_url[req.url]
        got = _sha256(body)
        return None if got == pin.files[name] else f"{name}: sha256 {got} is not the manifest's"

    counts: Counter[str] = Counter()
    async with Fetcher(
        store,
        max_per_host=concurrency,
        max_age=FOREVER,
        transport=transport,
        follow_redirects=False,
        accept=accept,
    ) as fetcher:
        for outcome in await fetcher.fetch_many([FetchRequest(u) for u in by_url]):
            doc = outcome.doc
            if doc is None or _sha256(doc.body_path.read_bytes()) != pin.files[by_url[doc.url]]:
                counts["failed"] += 1
            else:
                counts["cached" if outcome.from_cache else "fetched"] += 1
    return counts


def load_v1(store: RawStore, years: list[str], pin: Pin | None = None) -> V1Data:
    """Parse the stored v1 files of ``years``, each checked against the manifest. Raises
    ``V1Missing`` when none could be used; any other defect is a ``problem`` of the result."""
    pin = pin or files.pinned()
    data = V1Data(pin.commit, tuple(years))
    expected = pin.expected(years)
    if not expected:
        raise V1Missing(f"v1 has no data for {', '.join(years)}")

    def read(name: str) -> str | None:
        doc = store.latest(pin.url(name))
        if doc is None:
            data.problems.append(f"{name}: not in the raw store")
        elif doc.status >= 400:
            data.problems.append(f"{name}: HTTP {doc.status}")
        elif (got := _sha256(doc.body_path.read_bytes())) != pin.files[name]:
            data.problems.append(f"{name}: sha256 {got} is not the manifest's")
        else:
            data.file_sha256[name] = got
            return doc.text()
        return None

    def bad(source: str, name: str, error: V1FormatError) -> None:
        data.parse.setdefault(source, Counter())["failed"] += 1
        data.parse_errors[(source, f"{name}: {error}")] += 1
        data.problems.append(f"{name}: cannot be parsed ({error})")

    wanted = set(expected)
    for year in years:
        titles: dict[str, str | None] = {}
        if (name := files.archive_name(year)) in wanted and (text := read(name)) is not None:
            try:
                titles = parse_archive_json(text, year)
                data.archive_codes[year] = set(titles)
            except V1FormatError as e:
                bad("v1_archive", name, e)
        if (name := files.info_name(year)) in wanted and (text := read(name)) is not None:
            try:
                info = parse_info_csv(text, year, titles)
            except V1FormatError as e:
                bad("v1_info", name, e)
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
        if (name := files.orbit_name(year)) in wanted and (text := read(name)) is not None:
            try:
                for person, url in parse_orbit_json(text).items():
                    if url is not None:  # years run oldest first: the newest URL wins
                        data.photos[name_key(person)] = url
            except V1FormatError as e:
                bad("v1_orbit", name, e)
        for sem in files.semesters(year):
            term = term_from_semester_code(sem)
            if term is not None:
                _load_semester(data, wanted, read, bad, sem, term)

    if not data.file_sha256:
        raise V1Missing(
            f"no usable v1 file for commit {pin.commit} ({data.problems[0]}): "
            "run `pipeline fetch --sources v1` first, or pass --no-v1"
        )
    return data


def _load_semester(
    data: V1Data,
    wanted: set[str],
    read: Callable[[str], str | None],
    bad: Callable[[str, str, V1FormatError], None],
    sem: str,
    term: Term,
) -> None:
    if (name := files.grades_name(sem)) in wanted and (text := read(name)) is not None:
        counts = data.parse.setdefault("v1_grades", Counter())
        try:
            grades = parse_grades_csv(text, sem)
        except V1FormatError as e:
            bad("v1_grades", name, e)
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
    if (name := files.evals_name(sem)) in wanted and (text := read(name)) is not None:
        eval_counts = data.parse.setdefault("v1_evals", Counter())
        try:
            evals = parse_evals_csv(text, sem)
        except V1FormatError as e:
            bad("v1_evals", name, e)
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


def split_glued(teacher: Teacher, known: set[str]) -> tuple[list[Teacher], bool]:
    """v1 ran the names of people without contact data together ("Vibeke Rønn Kaj-Åge Henneberg"
    is two people). Split a name into two (two words or more each) when one part is a known
    person; the e-mail belongs to the last one. Otherwise keep it whole, and when it is long
    enough to be several names (four words or more) drop the e-mail and report ``True``: it
    cannot be said whose it is."""
    if name_key(teacher.name) in known:
        return [teacher], False
    words = teacher.name.split()
    for i in range(2, len(words) - 1):
        left, right = " ".join(words[:i]), " ".join(words[i:])
        if name_key(left) in known or name_key(right) in known:
            return [
                Teacher(name=left, role=teacher.role),
                Teacher(name=right, role=teacher.role, email=teacher.email),
            ], False
    if len(words) >= 4:
        return [teacher.model_copy(update={"email": None})], True
    return [teacher], False


def merge_v1(corpus: Corpus, v1: V1Data) -> None:
    """Add what v1 knows to ``corpus`` (in place) without replacing anything we fetched."""
    years = set(corpus.years)
    links: dict[str, set[str]] = {}
    for key, ids in v1.phonebook.items():
        links[key] = {PHONEBOOK_URL.format(i) for i in ids}
    # ECTS 1,5 and 15 look the same in v1: a page we fetched for the same code decides
    ects_seen: dict[str, set[float]] = {}
    for (_, code), rec in corpus.courses.items():
        for t in rec.teachers:
            if t.profile_url:  # our own links decide: a name with two of them stays unlinked
                links.setdefault(name_key(t.name), set()).add(t.profile_url)
        value = parse_ects(rec.ects_raw)
        if value in (1.5, 15.0):
            ects_seen.setdefault(code, set()).add(value)
    known = set(links) | set(v1.photos)
    used = Counter[str]()
    glued: set[tuple[str, str]] = set()
    unresolved_ects: set[tuple[str, str]] = set()

    for (year, code), rec in v1.courses.items():
        if year not in years or (year, code) in corpus.courses:
            continue
        update: dict[str, Any] = {}
        teachers: list[Teacher] = []
        for t in rec.teachers:
            parts, unsure = split_glued(t, known)
            teachers += parts
            used["names_split"] += len(parts) - 1
            if unsure:
                glued.add((year, code))
        update["teachers"] = _linked(teachers, links)
        if rec.ects_raw == "15":
            seen = ects_seen.get(code, set())
            if seen == {1.5}:
                update["ects_raw"] = "1,5"
                used["ects_fixed"] += 1
            elif seen != {15.0}:
                unresolved_ects.add((year, code))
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
    warnings: list[str] = []
    if glued:
        warnings.append(
            f"v1: {len(glued)} offerings have teacher names that look like several people run "
            "together; kept whole, without e-mail"
        )
    if unresolved_ects:
        codes = {c for _, c in unresolved_ects}
        warnings.append(
            f"v1: {len(unresolved_ects)} offerings of {len(codes)} codes have ECTS 15 that may be "
            "1,5 (v1 wrote both as 15, no page of ours for the code says which)"
        )
    corpus.provenance["v1"] = {
        "repo": files.REPO,
        "commit": v1.commit,
        "files": dict(sorted(v1.file_sha256.items())),
        "used": dict(used),
        "portraits": len(v1.photos),
        "problems": v1.problems,
        "warnings": warnings,
        "known_limits": list(KNOWN_LIMITS),
    }


def _in_years(term: str, years: set[str]) -> bool:
    t = parse_term(term)
    return t is not None and t.academic_year in years


def _semester(term: str) -> str | None:
    t = parse_term(term)
    return None if t is None else t.semester_code
