"""The real ONNX model on real course text (``pytest -m model``; skipped without model files).

Fetch them with ``just fetch-model`` (or set ``EMBEDDING_MODEL_DIR``). The corpus is the committed
demo seed; point ``EMBEDDING_EVAL_RELEASE`` at a full ``pipeline export`` file (``just seed-full``)
to measure the whole catalogue. Prints recall@10 and MRR of ``fixtures/relevance.jsonl`` (run with
``-s``); the floors below are well under the measured numbers and catch a broken pipeline.
"""

import gzip
import json
import os
import statistics
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from dtuca.catalogue.embeddings import (
    QUERY_TOKENS_SEARCH,
    OnnxEmbedder,
    course_text,
    has_model,
    model_dir,
    selected_spec,
)
from dtuca.catalogue.payloads import CourseText

pytestmark = pytest.mark.model

REPO = Path(__file__).parents[3]
RELEVANCE = Path(__file__).parents[1] / "fixtures" / "relevance.jsonl"


@pytest.fixture(scope="module")
def embedder() -> OnnxEmbedder:
    spec = selected_spec()
    if not has_model(spec):
        pytest.skip("no model files: run `just fetch-model` or set EMBEDDING_MODEL_DIR")
    return OnnxEmbedder(spec, model_dir(spec))


def course_texts(release: Path) -> dict[str, str]:
    """Code -> embedding document of the latest offering of every current course in an export."""
    latest: dict[str, dict[str, Any]] = {}
    with gzip.open(release, "rt", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if row.get("t") == "course":
                r = row["r"]
                if (
                    r["code"] not in latest
                    or r["academic_year"] > latest[r["code"]]["academic_year"]
                ):
                    latest[r["code"]] = r
    return {
        c: course_text(r["title_en"], r["title_da"], CourseText.model_validate(r["text_json"]))
        for c, r in latest.items()
        if not r["discontinued"]
    }


def test_vectors_are_unit_length_and_understand_danish_and_english(embedder: OnnxEmbedder) -> None:
    q = embedder.embed(
        ["brandsikring af bygninger", "fire safety of buildings", "baking sourdough bread"],
        "query",
        QUERY_TOKENS_SEARCH,
    )
    assert q.shape == (3, embedder.dim) and q.dtype == np.float32
    assert np.allclose(np.linalg.norm(q, axis=1), 1.0, atol=1e-4)
    assert q[0] @ q[1] > q[0] @ q[2] + 0.02  # the same topic across languages is closer
    long = embedder.embed(["word " * 5000], "passage", embedder.passage_tokens)
    assert np.isfinite(long).all()  # truncated, not an error


def test_relevance_of_the_pinned_model(embedder: OnnxEmbedder) -> None:
    release = Path(
        os.environ.get("EMBEDDING_EVAL_RELEASE", REPO / "infra/seed/demo-release.jsonl.gz")
    )
    texts = course_texts(release)
    codes = sorted(texts)
    docs = embedder.embed([texts[c] for c in codes], "passage", embedder.passage_tokens)
    recall, rr = [], []
    for line in RELEVANCE.read_text().splitlines():
        item = json.loads(line)
        expected = [c for c in item["expected"] if c in texts]
        if not expected:
            continue
        q = embedder.embed([item["query"]], "query", QUERY_TOKENS_SEARCH)[0]
        top = [codes[i] for i in np.argsort(-(docs @ q))[:10]]
        recall.append(sum(c in top for c in expected) / len(expected))
        ranks = [top.index(c) + 1 for c in expected if c in top]
        rr.append(1 / min(ranks) if ranks else 0.0)
    print(
        f"\n{embedder.model} on {release.name}: {len(texts)} courses, {len(recall)} queries: "
        f"recall@10 {statistics.fmean(recall):.3f}, MRR {statistics.fmean(rr):.3f}"
    )
    small = len(texts) < 500
    assert len(recall) >= (20 if small else 30)
    assert statistics.fmean(recall) >= (0.9 if small else 0.8)
    assert statistics.fmean(rr) >= (0.85 if small else 0.7)
