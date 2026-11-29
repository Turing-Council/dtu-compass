"""parse -> normalise -> validate -> write candidate -> (publish): the database half of a run.

The fetch half is ``dtuca.pipeline.fetch.run_fetch``; ``cli`` chains them under ``run_lock``.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from dtuca.pipeline import vocabulary
from dtuca.pipeline.corpus import load_corpus
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.normalise import normalise
from dtuca.pipeline.publish import load_previous, publish, write_candidate
from dtuca.pipeline.sources import v1
from dtuca.pipeline.validate import ValidationReport, validate


@dataclass(frozen=True)
class RunResult:
    release_id: int
    report: ValidationReport
    published: bool
    vocabulary_added: int


def normalise_and_store(
    session: Session,
    store: RawStore,
    years: list[str],
    *,
    publish_if_valid: bool = False,
    v1_commit: str | None = None,
) -> RunResult:
    """Always writes the candidate (with its report, so a failed one can be reviewed); switches
    the live pointer only when validation passed and ``publish_if_valid`` is set. A
    ``v1_commit`` adds the cached v1 dataset at that commit under what we fetched ourselves."""
    added = vocabulary.seed(session)
    session.commit()
    corpus = load_corpus(store, years)
    if v1_commit is not None:
        v1.merge_v1(corpus, v1.load_v1(store, years, v1_commit))
    rows = normalise(corpus, vocabulary.load(session))
    report = validate(rows, load_previous(session))
    release_id = write_candidate(session, rows, report)
    published = report.ok and publish_if_valid
    if published:
        publish(session, release_id)
    return RunResult(release_id, report, published, added)
