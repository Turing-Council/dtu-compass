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
from dtuca.pipeline.validate import ValidationReport, validate


@dataclass(frozen=True)
class RunResult:
    release_id: int
    report: ValidationReport
    published: bool
    vocabulary_added: int


def normalise_and_store(
    session: Session, store: RawStore, years: list[str], *, publish_if_valid: bool = False
) -> RunResult:
    """Always writes the candidate (with its report, so a failed one can be reviewed); switches
    the live pointer only when validation passed and ``publish_if_valid`` is set."""
    added = vocabulary.seed(session)
    session.commit()
    rows = normalise(load_corpus(store, years), vocabulary.load(session))
    report = validate(rows, load_previous(session))
    release_id = write_candidate(session, rows, report)
    published = report.ok and publish_if_valid
    if published:
        publish(session, release_id)
    return RunResult(release_id, report, published, added)
