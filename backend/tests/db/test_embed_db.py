"""PIPE-09 against Postgres: vectors per release, only for changed text, model on the release."""

from collections.abc import Iterator

import numpy as np
import pytest
from alembic import command
from alembic.config import Config
from catalogue.fake_embedder import FakeEmbedder
from sqlalchemy import Engine, select, update
from sqlalchemy.orm import Session

from dtuca.catalogue.snapshot import Snapshot, load_data
from dtuca.db import models as m
from dtuca.pipeline import embed
from dtuca.pipeline.embed import embed_release, latest_texts
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.run import normalise_and_store

pytestmark = pytest.mark.db

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


@pytest.fixture
def session(alembic_cfg: Config, engine: Engine) -> Iterator[Session]:
    command.upgrade(alembic_cfg, "head")
    with Session(engine, expire_on_commit=False) as s:
        yield s


def rows(session: Session, release_id: int) -> dict[str, m.CourseEmbedding]:
    stmt = select(m.CourseEmbedding).where(m.CourseEmbedding.release_id == release_id)
    return {e.code: e for e in session.scalars(stmt)}


def test_a_run_without_a_model_leaves_the_release_without_vectors(
    session: Session, pipeline_store: RawStore
) -> None:
    result = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True)
    assert rows(session, result.release_id) == {}
    release = session.get(m.DatasetRelease, result.release_id)
    assert release is not None and release.embedding_model is None
    assert Snapshot.build(load_data(session, result.release_id)).embeddings is None


def test_bug14_embedding_text_of_a_release_has_the_mandatory_prerequisites(
    session: Session, pipeline_store: RawStore
) -> None:
    rid = normalise_and_store(session, pipeline_store, YEARS).release_id
    last = latest_texts(session, rid)["02105"].splitlines()[-1]
    assert last.startswith("Mandatory prerequisites:") and "01904" in last  # digits kept, §5 #14


def test_the_run_hook_embeds_the_candidate_and_the_snapshot_loads_it(
    session: Session, pipeline_store: RawStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeEmbedder()
    monkeypatch.setattr(embed, "load_embedder", lambda download=False: fake)
    rid = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True).release_id
    texts = latest_texts(session, rid)
    stored = rows(session, rid)
    assert set(stored) == set(texts) and len(texts) >= 4
    assert {e.model for e in stored.values()} == {fake.model}
    release = session.get(m.DatasetRelease, rid)
    assert release is not None and release.embedding_model == fake.model
    assert all(len(e.vector) == fake.dim * 4 for e in stored.values())

    # the document of 02105 has its title, text and the mandatory prerequisites (§5 #14)
    assert "Mandatory prerequisites:" in texts["02105"] and "01904" in texts["02105"]
    assert "passage" == fake.calls[0][0]

    snap = Snapshot.build(load_data(session, rid))
    assert snap.embeddings is not None and snap.embeddings.model == fake.model
    assert set(snap.embeddings.codes) == set(texts)
    row = snap.embeddings.matrix[snap.embeddings.index["02105"]]
    assert np.allclose(row, np.frombuffer(stored["02105"].vector, dtype=np.float32), atol=1e-5)


def test_a_rerun_computes_nothing_and_a_model_change_recomputes_everything(
    session: Session, pipeline_store: RawStore
) -> None:
    rid = normalise_and_store(session, pipeline_store, YEARS).release_id
    first = embed_release(session, rid, FakeEmbedder("m1"))
    assert first.computed == len(latest_texts(session, rid)) and first.reused == 0
    again = embed_release(session, rid, FakeEmbedder("m1"))
    assert (again.computed, again.reused) == (0, 0)
    other = embed_release(session, rid, FakeEmbedder("m2"))
    assert other.computed == first.computed  # vectors of another model are never reused
    assert {e.model for e in rows(session, rid).values()} == {"m2"}
    release = session.get(m.DatasetRelease, rid)
    assert release is not None and release.embedding_model == "m2"


def test_only_courses_whose_text_changed_are_embedded_again(
    session: Session, pipeline_store: RawStore
) -> None:
    fake = FakeEmbedder()
    live = normalise_and_store(session, pipeline_store, YEARS, publish_if_valid=True).release_id
    embed_release(session, live, fake)
    total = len(latest_texts(session, live))

    candidate = normalise_and_store(session, pipeline_store, YEARS).release_id
    assert candidate != live and rows(session, candidate) == {}
    session.execute(
        update(m.Course)
        .where(m.Course.release_id == candidate, m.Course.code == "02105")
        .values(title_en="A brand new title")
    )
    session.commit()

    calls = len(fake.calls)
    result = embed_release(session, candidate, fake)
    assert (result.computed, result.reused) == (1, total - 1)
    embedded = [t for _, _, batch in fake.calls[calls:] for t in batch]
    assert len(embedded) == 1 and embedded[0].startswith("A brand new title")
    old, new = rows(session, live), rows(session, candidate)
    assert new["02105"].vector != old["02105"].vector
    assert all(new[c].vector == old[c].vector for c in old if c != "02105")
