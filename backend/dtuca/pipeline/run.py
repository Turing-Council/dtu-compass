"""parse -> normalise -> validate -> write candidate -> (publish): the database half of a run.

The fetch half is ``dtuca.pipeline.fetch.run_fetch``; ``cli`` chains them under ``run_lock``.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from dtuca.db import models as m
from dtuca.pipeline import vocabulary
from dtuca.pipeline.corpus import load_corpus
from dtuca.pipeline.embed import embed_candidate
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.normalise import normalise
from dtuca.pipeline.publish import current_release_id, load_previous, publish, write_candidate
from dtuca.pipeline.sources import v1 as v1_module
from dtuca.pipeline.validate import ValidationReport, validate


@dataclass(frozen=True)
class RunResult:
    release_id: int
    report: ValidationReport
    published: bool
    vocabulary_added: int


def previous_v1_commit(session: Session) -> str | None:
    """The v1 commit the live release was built with, if it used v1."""
    rid = current_release_id(session)
    if rid is None:
        return None
    sources = session.scalar(
        select(m.DatasetRelease.sources_json).where(m.DatasetRelease.id == rid)
    )
    commit = ((sources or {}).get("v1") or {}).get("commit")
    return commit if isinstance(commit, str) else None


def resolve_v1(
    session: Session, requested: bool, commit: str, *, disabled: bool = False
) -> tuple[v1_module.Pin | None, str | None]:
    """Which v1 pin a run uses, and a note for the operator. v1 is part of the history once a
    release has used it, so a run without ``--sources v1`` continues with the commit of the live
    release; leaving it out takes an explicit ``disabled`` (``--no-v1``), and then the loss
    check decides. Raises ``ValueError`` for a commit without a manifest."""
    if requested:
        return v1_module.pin_for(commit), None
    previous = None if disabled else previous_v1_commit(session)
    if previous is None:
        return None, None
    return v1_module.pin_for(previous), (
        f"the live release was built with v1 at {previous}: including it (--no-v1 leaves it out)"
    )


def normalise_and_store(
    session: Session,
    store: RawStore,
    years: list[str],
    *,
    publish_if_valid: bool = False,
    v1: v1_module.Pin | None = None,
) -> RunResult:
    """Always writes the candidate (with its report, so a failed one can be reviewed); switches
    the live pointer only when validation passed and ``publish_if_valid`` is set. A
    ``v1`` pin adds the cached, manifest-verified v1 dataset under what we fetched ourselves."""
    added = vocabulary.seed(session)
    session.commit()
    corpus = load_corpus(store, years)
    if v1 is not None:
        v1_module.merge_v1(corpus, v1_module.load_v1(store, years, v1))
    rows = normalise(corpus, vocabulary.load(session))
    report = validate(rows, load_previous(session))
    release_id = write_candidate(session, rows, report)
    embed_candidate(session, release_id)  # PIPE-09; a no-op without model files
    published = report.ok and publish_if_valid
    if published:
        publish(session, release_id)
    return RunResult(release_id, report, published, added)
