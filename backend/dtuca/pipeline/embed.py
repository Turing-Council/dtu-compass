"""Course embeddings for a release (PIPE-09, 02-architecture §8).

One vector per course code, computed from the latest offering's text (``course_text``). A vector
is copied from the live release when the course's document is unchanged and was made by the same
model; only the rest goes through the encoder. The model label is recorded on the release and on
every row. Re-running for a release only computes what is still missing.

Without model files (``EMBEDDING_MODEL_DIR``, see ``dtuca.catalogue.embeddings``) a run logs a
warning and the release has no vectors: search stays fuzzy and ``recommend_courses`` is
unavailable until ``python -m dtuca.pipeline.embed`` is run (a published release is only reloaded
by the api when the pointer moves, so embed before publishing).

Switching ``EMBEDDING_MODEL`` is a new release, not a restart: vectors of two models are never
mixed, so the pipeline (set to the new model) publishes a release whose vectors it made, and only
then do the api nodes (set to the same model) use them. Until then an api serving the old release
with another model configured logs it once, keeps search fuzzy and answers 503 to
``recommend_courses`` with text (basket-only recommendations still work from the stored vectors).
"""

import logging
from collections import defaultdict
from dataclasses import dataclass

import numpy as np
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.orm import Session

from dtuca.catalogue.embeddings import Embedder, course_text, load_embedder
from dtuca.catalogue.payloads import CourseText
from dtuca.db import models as m
from dtuca.pipeline.publish import current_release_id

log = logging.getLogger(__name__)

PASSAGE_BATCH = 64
INSERT_CHUNK = 500


@dataclass(frozen=True)
class EmbedResult:
    model: str
    computed: int
    reused: int


def latest_texts(session: Session, release_id: int) -> dict[str, str]:
    """Code -> embedding document of the code's latest offering in ``release_id``."""
    latest: dict[str, m.Course] = {}
    for c in session.scalars(select(m.Course).where(m.Course.release_id == release_id)):
        if c.code not in latest or c.academic_year > latest[c.code].academic_year:
            latest[c.code] = c
    mandatory: dict[tuple[str, str], dict[int, list[str]]] = defaultdict(lambda: defaultdict(list))
    for e in session.scalars(
        select(m.PrereqEdge).where(
            m.PrereqEdge.release_id == release_id, m.PrereqEdge.kind == "mandatory"
        )
    ):
        mandatory[(e.to_code, e.academic_year)][e.group_id].append(e.from_code)
    hints: dict[tuple[str, str], list[str]] = defaultdict(list)
    for h in session.scalars(
        select(m.PrereqHint).where(
            m.PrereqHint.release_id == release_id, m.PrereqHint.kind == "mandatory"
        )
    ):
        hints[(h.code, h.academic_year)].append(h.text)

    def shown(code: str) -> str:
        other = latest.get(code)
        return f"{code} {other.title_en}" if other and other.title_en else code

    out: dict[str, str] = {}
    for code, c in latest.items():
        key = (code, c.academic_year)
        groups = [
            " or ".join(shown(f) for f in sorted(codes))
            for _, codes in sorted(mandatory[key].items())
        ]
        out[code] = course_text(
            c.title_en, c.title_da, CourseText.model_validate(c.text_json), [*groups, *hints[key]]
        )
    return out


def embed_release(session: Session, release_id: int, embedder: Embedder) -> EmbedResult:
    texts = latest_texts(session, release_id)
    label = embedder.model
    session.execute(
        delete(m.CourseEmbedding).where(
            m.CourseEmbedding.release_id == release_id, m.CourseEmbedding.model != label
        )
    )
    have = set(
        session.scalars(
            select(m.CourseEmbedding.code).where(m.CourseEmbedding.release_id == release_id)
        )
    )
    todo = {c: t for c, t in texts.items() if c not in have}

    reusable: dict[str, bytes] = {}
    previous = current_release_id(session)
    if todo and previous is not None and previous != release_id:
        before = latest_texts(session, previous)
        for code, vector in session.execute(
            select(m.CourseEmbedding.code, m.CourseEmbedding.vector).where(
                m.CourseEmbedding.release_id == previous, m.CourseEmbedding.model == label
            )
        ):
            if code in todo and before.get(code) == todo[code]:
                reusable[code] = vector

    fresh = [c for c in todo if c not in reusable]
    rows = [
        {"release_id": release_id, "code": c, "model": label, "vector": v}
        for c, v in reusable.items()
    ]
    for start in range(0, len(fresh), PASSAGE_BATCH):
        batch = fresh[start : start + PASSAGE_BATCH]
        vectors = embedder.embed([texts[c] for c in batch], "passage", embedder.passage_tokens)
        rows += [
            {"release_id": release_id, "code": c, "model": label, "vector": v.tobytes()}
            for c, v in zip(batch, vectors.astype(np.float32), strict=True)
        ]
        log.info("embedded %d/%d new courses", start + len(batch), len(fresh))
    for start in range(0, len(rows), INSERT_CHUNK):
        session.execute(insert(m.CourseEmbedding), rows[start : start + INSERT_CHUNK])
    session.execute(
        update(m.DatasetRelease)
        .where(m.DatasetRelease.id == release_id)
        .values(embedding_model=label)
    )
    session.commit()
    return EmbedResult(label, computed=len(fresh), reused=len(reusable))


def embed_candidate(
    session: Session, release_id: int, *, download: bool = False
) -> EmbedResult | None:
    """The pipeline hook: embed a freshly written release, or warn and skip without a model."""
    embedder = load_embedder(download=download)
    if embedder is None:
        log.warning(
            "release %s has no embeddings (no model); see dtuca.catalogue.embeddings", release_id
        )
        return None
    return embed_release(session, release_id, embedder)


def main(argv: list[str] | None = None) -> int:
    """``python -m dtuca.pipeline.embed [--release latest|current|ID] [--download]``: backfill."""
    import argparse

    from dtuca.db.session import make_engine

    p = argparse.ArgumentParser(prog="python -m dtuca.pipeline.embed")
    p.add_argument("--release", default="latest", help="latest (default), current or an id")
    p.add_argument("--download", action="store_true", help="fetch the model files if missing")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO)
    engine = make_engine()
    try:
        with Session(engine, expire_on_commit=False) as session:
            rid = {
                "latest": session.scalar(select(func.max(m.DatasetRelease.id))),
                "current": current_release_id(session),
            }.get(args.release) or (int(args.release) if args.release.isdecimal() else None)
            if rid is None:
                print("no such release")
                return 1
            result = embed_candidate(session, rid, download=args.download)
    finally:
        engine.dispose()
    if result is None:
        print("no embedding model: run with --download (or `just fetch-model`)")
        return 1
    print(f"release {rid}: {result.model}: computed {result.computed}, reused {result.reused}")
    print("a running api reloads only when the published release changes: publish a new release")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
