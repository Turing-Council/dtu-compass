"""In-memory snapshot factories: no database, no files."""

from dtuca.catalogue.payloads import CourseStats, CourseText
from dtuca.catalogue.snapshot import (
    DataAsOf,
    EmbeddingRecs,
    Offering,
    Snapshot,
    SnapshotData,
    StudyLineRec,
    TermStatRec,
)
from dtuca.domain.metrics import CourseEvalSummary, EvalStats, GradeState, GradeStats


def _ev(average: float | None, votes: int) -> EvalStats:
    return EvalStats(votes if average is not None else 0, average, None, 0)


def stats(
    *,
    avg: float | None = None,
    fail: float | None = None,
    hidden: bool = False,
    rating: float | None = None,
    workload: float | None = None,
    learning: float | None = None,
    motivation: float | None = None,
    feedback: float | None = None,
    votes: int = 0,
    students: int | None = None,
) -> CourseStats:
    if hidden:
        grade = GradeStats(GradeState.HIDDEN, None, None, False, None, None, None)
    elif fail is None and avg is None:
        grade = GradeStats(GradeState.NO_DATA, None, None, False, None, None, None)
    else:
        grade = GradeStats(
            GradeState.OK, 100, avg, False, None if fail is None else 100 - fail, fail, 0.0
        )
    return CourseStats(
        grade=grade,
        eval=CourseEvalSummary(
            learning=_ev(learning, votes),
            motivation=_ev(motivation, votes),
            feedback=_ev(feedback, votes),
            workload=_ev(workload, votes),
            rating=_ev(rating, votes),
            overworked_pct=None,
        ),
        students_per_term=students,
        terms_run=1 if students else 0,
    )


def offering(code: str, year: str = "2025-2026", **kw: object) -> Offering:
    fields: dict[str, object] = {
        "academic_year": year,
        "code": code,
        "title_en": f"Course {code}",
        "text": CourseText(),
        "stats": stats(),
    }
    return Offering.model_validate({**fields, **kw})


def snapshot(
    *offerings: Offering,
    release_id: int = 1,
    term_stats: tuple[TermStatRec, ...] = (),
    study_lines: tuple[StudyLineRec, ...] = (),
    embeddings: EmbeddingRecs | None = None,
) -> Snapshot:
    return Snapshot.build(
        SnapshotData(
            release_id=release_id,
            data_as_of=DataAsOf(),
            offerings=offerings,
            term_stats=term_stats,
            study_lines=study_lines,
            embeddings=embeddings,
        )
    )
