"""The in-memory catalogue snapshot (02-architecture §4.1-4.2, PERF-05, SCAL-03).

``load_data`` reads the published release from Postgres in one round of bulk queries into a
``SnapshotData`` (plain validated records, the part that is persisted). ``Snapshot.build`` derives
every index from it, so loading from the database and from the fallback file share one code path.

- ``write_cache`` / ``read_cache``: ``SnapshotData`` as msgpack on local disk, written after every
  successful load; a worker that starts while Postgres is down serves from it (SCAL-03).
- ``SnapshotHolder``: background task that polls ``current_release`` every 30 s and swaps the
  reference (requests in flight finish on the snapshot they started with).

Environment: ``SNAPSHOT_CACHE_PATH`` is the fallback file (default
``<tmpdir>/dtuca/snapshot.msgpack``). Point it at a node-local volume in production: in a
container the default is the writable layer, so a recreate during a database outage starts
with no file.

Shortcut: all academic years' text stays in memory (a few tens of MB); if that stops being true,
keep text only for the latest offering and read history from Postgres.
"""

import asyncio
import base64
import contextlib
import logging
import os
import tempfile
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import date
from pathlib import Path
from statistics import fmean, pstdev
from types import MappingProxyType
from typing import Any, Literal

import msgpack
import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, ConfigDict
from rapidfuzz.utils import default_process
from sqlalchemy import create_engine, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from dtuca.catalogue.payloads import (
    CourseStats,
    CourseText,
    TermEvalCounts,
    grade_counts_from_array,
)
from dtuca.db import models as m
from dtuca.db.session import database_url
from dtuca.domain.metrics import (
    MIN_VOTES_BEST_VALUE,
    CourseEvalSummary,
    GradeCounts,
    GradeStats,
    grade_stats,
    reexam_only,
)
from dtuca.domain.slots import slot_time
from dtuca.domain.terms import parse_academic_year, parse_term

log = logging.getLogger(__name__)

POLL_SECONDS = 30.0
FACETS = (
    "languages",
    "levels",
    "periods",
    "slots",
    "exam_forms",
    "grading_scales",
    "campuses",
    "departments",
    "study_lines",
    "aids",
    "examiners",
    "durations",  # weeks, as strings
)


# --- persisted records ---------------------------------------------------------------------


class _Record(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class DataAsOf(_Record):
    info: date | None = None
    grades: date | None = None
    evals: date | None = None


class Teacher(_Record):
    person_id: str
    name: str
    role: str  # main | co
    position: int = 0
    profile_url: str | None = None
    photo_key: str | None = None


class PrereqRef(_Record):
    """A requirement of the offering it sits on; edges with the same group_id are alternatives."""

    from_code: str
    kind: str  # mandatory | recommended | legacy
    group_id: int


class PrereqHintRec(_Record):
    """A clause that could not be parsed into edges: shown, never checked."""

    kind: str
    text_untrusted: str


class StudyLineRec(_Record):
    code: str
    name: str
    level: str | None = None


class Offering(_Record):
    """One course in one academic year, with everything the course page needs."""

    academic_year: str
    code: str
    title_en: str | None = None
    title_da: str | None = None
    level: tuple[str, ...] = ()
    ects: float | None = None
    language: tuple[str, ...] = ()
    campus: str | None = None
    department_code: str | None = None
    department_name: str | None = None
    offered_periods: tuple[str, ...] = ()
    span_periods: int | None = None
    duration_weeks: int | None = None
    slots: tuple[str, ...] = ()
    schedule_groups: tuple[tuple[str, ...], ...] = ()
    exam_form: tuple[str, ...] = ()
    aids: str | None = None
    examiner: str | None = None
    grading_scale: str | None = None
    exam_slot: str | None = None
    exam_date_text: str | None = None
    point_lock_codes: tuple[str, ...] = ()
    previous_codes: tuple[str, ...] = ()
    discontinued: bool = False
    text: CourseText
    stats: CourseStats
    teachers: tuple[Teacher, ...] = ()
    prereqs: tuple[PrereqRef, ...] = ()
    prereq_hints: tuple[PrereqHintRec, ...] = ()
    study_lines: tuple[str, ...] = ()  # study_line codes


class TermStatRec(_Record):
    code: str
    term: str
    grade_counts: tuple[int, ...] | None = None  # see payloads.GRADE_COUNT_FIELDS
    grades_hidden: bool = False
    eval_counts: TermEvalCounts | None = None
    inherited_from_code: str | None = None


class EmbeddingRecs(_Record):
    """The release's course vectors: ``codes[i]`` has the i-th ``dim`` float32s of the bytes."""

    model: str
    dim: int
    codes: tuple[str, ...]
    vectors_b64: str  # base64 of codes x dim float32 (msgpack cache: no raw bytes in JSON mode)


class SnapshotData(_Record):
    format_version: Literal[1] = 1
    release_id: int
    data_as_of: DataAsOf
    offerings: tuple[Offering, ...]
    term_stats: tuple[TermStatRec, ...] = ()
    study_lines: tuple[StudyLineRec, ...] = ()
    embeddings: EmbeddingRecs | None = None  # None: the release has none (no model at build time)


# --- derived, in-memory views --------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class TermView:
    """Per-term stats with derived values (never recomputed per request)."""

    code: str
    term: str
    counts: GradeCounts | None
    grade: GradeStats
    evals: CourseEvalSummary | None
    inherited_from_code: str | None
    eval_counts: TermEvalCounts | None  # the record's object, not a copy
    reexam_only: bool


@dataclass(frozen=True, slots=True)
class Row:
    """Flat per-course values of the latest offering: what filters and sorts compare.

    ``None`` is "no data": it fails a range filter and sorts last.
    """

    code: str
    title: str | None
    ects: float | None
    avg_grade: float | None
    pass_pct: float | None
    fail_pct: float | None
    rating: float | None
    workload: float | None
    learning: float | None
    motivation: float | None
    feedback: float | None
    votes: int | None
    students_per_term: int | None
    schedule: int | None  # week position of the earliest slot (SlotTime.order); None = unknown
    best_value: float | None


@dataclass(frozen=True, slots=True)
class Embeddings:
    """Normalised course vectors of the release; ``matrix[index[code]]`` is a code's vector."""

    model: str
    codes: tuple[str, ...]
    index: Mapping[str, int]
    matrix: NDArray[np.float32]  # read-only, rows have unit length


def _embeddings(recs: EmbeddingRecs | None) -> Embeddings | None:
    if recs is None or not recs.codes:
        return None
    flat = np.frombuffer(base64.b64decode(recs.vectors_b64), dtype=np.float32)
    matrix = flat.reshape(len(recs.codes), recs.dim).copy()
    matrix /= np.maximum(np.linalg.norm(matrix, axis=1, keepdims=True), 1e-12)
    matrix.flags.writeable = False
    return Embeddings(
        recs.model, recs.codes, MappingProxyType({c: i for i, c in enumerate(recs.codes)}), matrix
    )


def _year_key(year: str) -> tuple[int, str]:
    return (parse_academic_year(year) or -1, year)


def _row(o: Offering) -> Row:
    s = o.stats
    return Row(
        code=o.code,
        title=((o.title_en or o.title_da or "").casefold() or None),
        ects=o.ects,
        avg_grade=s.grade.average,
        pass_pct=s.grade.pass_pct,
        fail_pct=s.grade.fail_pct,
        rating=s.eval.rating.average,
        workload=s.eval.workload.average,
        learning=s.eval.learning.average,
        motivation=s.eval.motivation.average,
        feedback=s.eval.feedback.average,
        votes=s.votes,
        students_per_term=s.students_per_term,
        schedule=min((t.order for c in o.slots if (t := slot_time(c))), default=None),
        best_value=None,
    )


def _best_values(rows: Iterable[Row]) -> dict[str, float]:
    """``best_value`` = z(rating) - z(workload), z-scores over every course in the snapshot
    with >= `MIN_VOTES_BEST_VALUE` votes and both averages (population mean and standard
    deviation, so the score does not move with the active filter); a zero spread gives z = 0."""
    pool = [
        r
        for r in rows
        if (r.votes or 0) >= MIN_VOTES_BEST_VALUE
        and r.rating is not None
        and r.workload is not None
    ]
    if not pool:
        return {}

    def z(values: list[float]) -> list[float]:
        mu, sd = fmean(values), pstdev(values)
        return [(v - mu) / sd if sd else 0.0 for v in values]

    zr = z([r.rating for r in pool if r.rating is not None])
    zw = z([r.workload for r in pool if r.workload is not None])
    return {r.code: a - b for r, a, b in zip(pool, zr, zw, strict=True)}


_FACET_VALUES: dict[str, Callable[[Offering], Iterable[str | None]]] = {
    "languages": lambda o: o.language,
    "levels": lambda o: o.level,
    "periods": lambda o: o.offered_periods,
    "slots": lambda o: o.slots,
    "exam_forms": lambda o: o.exam_form,
    "grading_scales": lambda o: (o.grading_scale,),
    "campuses": lambda o: (o.campus,),
    "departments": lambda o: (o.department_code,),
    "study_lines": lambda o: o.study_lines,
    "aids": lambda o: (o.aids,),
    "examiners": lambda o: (o.examiner,),
    "durations": lambda o: (None if o.duration_weeks is None else str(o.duration_weeks),),
}


@dataclass(frozen=True, slots=True, eq=False)
class Snapshot:
    """Immutable view of one published release. Build with ``Snapshot.build``."""

    release_id: int
    data_as_of: DataAsOf
    latest: Mapping[str, Offering]  # code -> latest academic year's offering
    offerings: Mapping[tuple[str, str], Offering]  # (code, academic_year)
    years: Mapping[str, tuple[str, ...]]  # code -> academic years, newest first
    term_stats: Mapping[str, tuple[TermView, ...]]
    study_lines: Mapping[str, StudyLineRec]
    unlocks: Mapping[str, tuple[tuple[str, str], ...]]  # code -> ((course, kind), ...)
    replaced_by: Mapping[str, tuple[str, ...]]  # old code -> codes listing it in previous_codes
    rows: Mapping[str, Row]
    codes: tuple[str, ...]  # sorted
    all_codes: frozenset[str]
    current: frozenset[str]  # codes whose latest offering is not discontinued
    facets: Mapping[str, Mapping[str, frozenset[str]]]  # facet -> value -> codes
    days: Mapping[str, frozenset[str]]  # mon..sun -> codes with a slot on that day
    teachers: Mapping[str, frozenset[str]]  # person_id -> codes (latest offering)
    title_choices: tuple[str, ...]  # preprocessed en + da titles, parallel to title_codes
    title_codes: tuple[str, ...]
    embeddings: Embeddings | None  # None: semantic search and recommend_courses are unavailable
    data: SnapshotData

    @classmethod
    def build(cls, data: SnapshotData) -> Snapshot:
        by_code: dict[str, list[Offering]] = defaultdict(list)
        for o in data.offerings:
            by_code[o.code].append(o)
        years = {
            c: tuple(
                o.academic_year
                for o in sorted(os_, key=lambda o: _year_key(o.academic_year), reverse=True)
            )
            for c, os_ in by_code.items()
        }
        offerings = {(o.code, o.academic_year): o for o in data.offerings}
        latest = {c: offerings[(c, ys[0])] for c, ys in years.items()}

        rows = {c: _row(o) for c, o in latest.items()}
        best = _best_values(rows.values())
        rows = {c: replace(r, best_value=best.get(c)) for c, r in rows.items()}

        facets: dict[str, dict[str, set[str]]] = {f: defaultdict(set) for f in FACETS}
        days: dict[str, set[str]] = defaultdict(set)
        teachers: dict[str, set[str]] = defaultdict(set)
        unlocks: dict[str, set[tuple[str, str]]] = defaultdict(set)
        successors: dict[str, set[str]] = defaultdict(set)
        choices: list[tuple[str, str]] = []
        for c, o in latest.items():
            for f, values in _FACET_VALUES.items():
                for v in values(o):
                    if v is not None:
                        facets[f][v].add(c)
            for slot in o.slots:
                if (st := slot_time(slot)) is not None:
                    days[st.day].add(c)
            for old in o.previous_codes:
                successors[old].add(c)
            for teacher in o.teachers:
                teachers[teacher.person_id].add(c)
            for p in o.prereqs:
                unlocks[p.from_code].add((c, p.kind))
            choices += [(c, default_process(title)) for title in (o.title_en, o.title_da) if title]

        recs: dict[str, list[TermStatRec]] = defaultdict(list)
        for rec in data.term_stats:
            recs[rec.code].append(rec)
        views: dict[str, list[TermView]] = {}
        for code, rs in recs.items():
            counts = [grade_counts_from_array(r.grade_counts) for r in rs]
            reexam = reexam_only(
                [None if r.grades_hidden else c for r, c in zip(rs, counts, strict=True)]
            )
            views[code] = [
                TermView(
                    r.code,
                    r.term,
                    c,
                    grade_stats(c, hidden=r.grades_hidden),
                    r.eval_counts.summary() if r.eval_counts else None,
                    r.inherited_from_code,
                    r.eval_counts,
                    re,
                )
                for r, c, re in zip(rs, counts, reexam, strict=True)
            ]

        def term_order(v: TermView) -> tuple[int, str]:
            parsed = parse_term(v.term)
            return (parsed.ordinal if parsed else 10**9, v.term)

        return cls(
            release_id=data.release_id,
            data_as_of=data.data_as_of,
            latest=MappingProxyType(latest),
            offerings=MappingProxyType(offerings),
            years=MappingProxyType(years),
            term_stats=MappingProxyType(
                {c: tuple(sorted(vs, key=term_order)) for c, vs in views.items()}
            ),
            study_lines=MappingProxyType({s.code: s for s in data.study_lines}),
            unlocks=MappingProxyType({c: tuple(sorted(u)) for c, u in unlocks.items()}),
            replaced_by=MappingProxyType({c: tuple(sorted(r)) for c, r in successors.items()}),
            rows=MappingProxyType(rows),
            codes=tuple(sorted(latest)),
            all_codes=frozenset(latest),
            current=frozenset(c for c, o in latest.items() if not o.discontinued),
            facets=MappingProxyType(
                {
                    f: MappingProxyType({v: frozenset(cs) for v, cs in vs.items()})
                    for f, vs in facets.items()
                }
            ),
            days=MappingProxyType({d: frozenset(cs) for d, cs in days.items()}),
            teachers=MappingProxyType({p: frozenset(cs) for p, cs in teachers.items()}),
            title_choices=tuple(t for _, t in choices),
            title_codes=tuple(c for c, _ in choices),
            embeddings=_embeddings(data.embeddings),
            data=data,
        )


# --- loading from Postgres -----------------------------------------------------------------


def current_release_id(session: Session) -> int | None:
    return session.scalar(select(m.CurrentRelease.release_id))


def _load_embeddings(session: Session, release_id: int, model: str | None) -> EmbeddingRecs | None:
    """The release's vectors made by its recorded model; a row of another size is skipped."""
    if model is None:
        return None
    stmt = (
        select(m.CourseEmbedding.code, m.CourseEmbedding.vector)
        .where(m.CourseEmbedding.release_id == release_id, m.CourseEmbedding.model == model)
        .order_by(m.CourseEmbedding.code)
    )
    rows = list(session.execute(stmt))
    if not rows:
        return None
    dim = len(rows[0][1]) // 4
    good = [(c, v) for c, v in rows if len(v) == dim * 4]
    if len(good) != len(rows):
        log.warning(
            "release %s: %d embeddings of another size skipped", release_id, len(rows) - len(good)
        )
    return EmbeddingRecs(
        model=model,
        dim=dim,
        codes=tuple(c for c, _ in good),
        vectors_b64=base64.b64encode(b"".join(v for _, v in good)).decode("ascii"),
    )


def load_data(session: Session, release_id: int) -> SnapshotData:
    """Bulk-read one release: a fixed number of queries, none per course (no N+1)."""
    rel = session.get(m.DatasetRelease, release_id)
    if rel is None:
        raise LookupError(f"release {release_id} does not exist")

    def where(model: Any) -> Any:
        return model.release_id == release_id

    edges: dict[tuple[str, str], list[PrereqRef]] = defaultdict(list)
    for e in session.scalars(select(m.PrereqEdge).where(where(m.PrereqEdge))):
        edges[(e.to_code, e.academic_year)].append(
            PrereqRef(from_code=e.from_code, kind=e.kind, group_id=e.group_id)
        )
    hints: dict[tuple[str, str], list[PrereqHintRec]] = defaultdict(list)
    for h in session.scalars(select(m.PrereqHint).where(where(m.PrereqHint))):
        hints[(h.code, h.academic_year)].append(PrereqHintRec(kind=h.kind, text_untrusted=h.text))
    people: dict[tuple[str, str], list[Teacher]] = defaultdict(list)
    for cp, p in session.execute(
        select(m.CoursePerson, m.Person)
        .join(m.Person, m.Person.id == m.CoursePerson.person_id)
        .where(where(m.CoursePerson))
        .order_by(m.CoursePerson.position)
    ):
        people[(cp.code, cp.academic_year)].append(
            Teacher(
                person_id=p.id,
                name=p.name,
                role=cp.role,
                position=cp.position,
                profile_url=p.profile_url,
                photo_key=p.photo_key,
            )
        )
    lines: dict[tuple[str, str], list[str]] = defaultdict(list)
    for csl in session.scalars(select(m.CourseStudyLine).where(where(m.CourseStudyLine))):
        lines[(csl.code, csl.academic_year)].append(csl.study_line_code)

    offerings = tuple(
        Offering(
            academic_year=c.academic_year,
            code=c.code,
            title_en=c.title_en,
            title_da=c.title_da,
            level=tuple(c.level),
            ects=None if c.ects is None else float(c.ects),
            language=tuple(c.language),
            campus=c.campus,
            department_code=c.department_code,
            department_name=c.department_name,
            offered_periods=tuple(c.offered_periods),
            span_periods=c.span_periods,
            duration_weeks=c.duration_weeks,
            slots=tuple(c.slots),
            schedule_groups=tuple(tuple(g) for g in c.schedule_groups),
            exam_form=tuple(c.exam_form),
            aids=c.aids,
            examiner=c.examiner,
            grading_scale=c.grading_scale,
            exam_slot=c.exam_slot,
            exam_date_text=c.exam_date_text,
            point_lock_codes=tuple(c.point_lock_codes),
            previous_codes=tuple(c.previous_codes),
            discontinued=c.discontinued,
            text=CourseText.model_validate(c.text_json),
            stats=CourseStats.model_validate(c.stats_json),
            teachers=tuple(people[(c.code, c.academic_year)]),
            prereqs=tuple(edges[(c.code, c.academic_year)]),
            prereq_hints=tuple(hints[(c.code, c.academic_year)]),
            study_lines=tuple(sorted(lines[(c.code, c.academic_year)])),
        )
        for c in session.scalars(select(m.Course).where(where(m.Course)))
    )
    return SnapshotData(
        release_id=release_id,
        data_as_of=DataAsOf(info=rel.info_as_of, grades=rel.grades_as_of, evals=rel.evals_as_of),
        embeddings=_load_embeddings(session, rel.id, rel.embedding_model),
        offerings=offerings,
        term_stats=tuple(
            TermStatRec(
                code=t.code,
                term=t.term,
                grade_counts=None if t.grade_counts is None else tuple(t.grade_counts),
                grades_hidden=t.grades_hidden,
                eval_counts=None
                if t.eval_counts is None
                else TermEvalCounts.model_validate(t.eval_counts),
                inherited_from_code=t.inherited_from_code,
            )
            for t in session.scalars(select(m.CourseTermStats).where(where(m.CourseTermStats)))
        ),
        study_lines=tuple(
            StudyLineRec(code=s.code, name=s.name, level=s.level)
            for s in session.scalars(select(m.StudyLine).where(where(m.StudyLine)))
        ),
    )


# --- fallback file (SCAL-03) ---------------------------------------------------------------


def cache_path() -> Path:
    env = os.environ.get("SNAPSHOT_CACHE_PATH")
    return Path(env) if env else Path(tempfile.gettempdir()) / "dtuca" / "snapshot.msgpack"


def write_cache(data: SnapshotData, path: Path) -> None:
    """Atomic: a worker reading while another writes sees the old or the new file, never half."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    with tmp.open("wb") as f:
        f.write(msgpack.packb(data.model_dump(mode="json"), use_bin_type=True))
        f.flush()
        os.fsync(f.fileno())  # a power cut must not leave an empty file behind the rename
    tmp.replace(path)


def read_cache(path: Path) -> SnapshotData | None:
    """``None`` when the file is missing, unreadable or of another format (never raises)."""
    try:
        return SnapshotData.model_validate(msgpack.unpackb(path.read_bytes(), raw=False))
    except FileNotFoundError:
        return None
    except Exception:  # corrupt or old file: serving nothing is better than crashing at startup
        log.warning("ignoring unreadable snapshot cache %s", path, exc_info=True)
        return None


# --- holder --------------------------------------------------------------------------------


class SnapshotHolder:
    """Owns the current snapshot; ``snapshot`` is replaced by plain reference assignment."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        path: Path | None = None,
        poll_seconds: float = POLL_SECONDS,
    ) -> None:
        self._sessions = session_factory
        self._path = path or cache_path()
        self._poll = poll_seconds
        self._failed: int | None = None  # release id that raised while loading
        self.snapshot: Snapshot | None = None
        self._task: asyncio.Task[None] | None = None

    @classmethod
    def from_env(cls) -> SnapshotHolder:
        # A short connect timeout so an unreachable database falls back to the file quickly.
        engine = create_engine(
            database_url(), connect_args={"connect_timeout": 5}, pool_pre_ping=True
        )
        return cls(sessionmaker(engine, expire_on_commit=False))

    def refresh(self) -> bool:
        """Blocking: load the published release if it differs from the held one.

        Returns True when the snapshot changed. When nothing is held yet, ANY load failure falls
        back to the cache file. A release that fails to load (not a database error) is
        remembered and skipped, logged once, until ``current_release`` points elsewhere.
        """
        rid: int | None = None
        try:
            with self._sessions() as session:
                rid = current_release_id(session)
                if rid is None or rid == self._failed:
                    return False
                if self.snapshot and self.snapshot.release_id == rid:
                    return False
                data = load_data(session, rid)
            snapshot = Snapshot.build(data)
        except SQLAlchemyError:
            log.warning("database unreachable", exc_info=self.snapshot is None)
            return self._load_file() if self.snapshot is None else False
        except Exception:
            self._failed = rid
            log.exception("release %s cannot be loaded; not retrying it", rid)
            return self._load_file() if self.snapshot is None else False
        self._failed = None
        self.snapshot = snapshot
        try:
            write_cache(data, self._path)
        except OSError:
            log.warning("could not write snapshot cache %s", self._path, exc_info=True)
        return True

    def _load_file(self) -> bool:
        if (data := read_cache(self._path)) is None:
            return False
        try:
            self.snapshot = Snapshot.build(data)
        except Exception:
            log.exception("snapshot cache %s is unusable", self._path)
            return False
        log.warning("serving release %s from %s", data.release_id, self._path)
        return True

    async def _run(self) -> None:
        while True:
            try:
                await asyncio.to_thread(self.refresh)
            except Exception:
                log.exception("snapshot refresh failed")
            await asyncio.sleep(self._poll)

    async def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
