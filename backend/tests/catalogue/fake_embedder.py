"""A deterministic stand-in for the ONNX model: a hashed bag of words, so texts that share words
are close and CI never downloads a model."""

import base64
import hashlib
import re
from collections.abc import Sequence

import numpy as np

from dtuca.catalogue.embeddings import Kind, Vector, course_text
from dtuca.catalogue.snapshot import EmbeddingRecs, Offering

DIM = 64


def _word_vector(word: str) -> Vector:
    seed = int.from_bytes(hashlib.sha256(word.encode()).digest()[:8], "big")
    return np.random.default_rng(seed).standard_normal(DIM).astype(np.float32)


class FakeEmbedder:
    """``max_tokens`` counts words; ``calls`` records every batch so tests can see inference."""

    def __init__(self, model: str = "fake-model-v1") -> None:
        self.model, self.dim, self.passage_tokens = model, DIM, 32
        self.calls: list[tuple[Kind, int, list[str]]] = []

    def embed(self, texts: Sequence[str], kind: Kind, max_tokens: int) -> Vector:
        self.calls.append((kind, max_tokens, list(texts)))
        out = np.zeros((len(texts), DIM), dtype=np.float32)
        for i, text in enumerate(texts):
            for word in re.findall(r"\w+", text.casefold())[:max_tokens]:
                out[i] += _word_vector(word)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
        return out


def recs_for(embedder: FakeEmbedder, offerings: Sequence[Offering]) -> EmbeddingRecs:
    """Vectors of the latest offering of every code, as a release would store them."""
    latest = {o.code: o for o in sorted(offerings, key=lambda o: o.academic_year)}
    codes = sorted(latest)
    texts = [course_text(latest[c].title_en, latest[c].title_da, latest[c].text) for c in codes]
    vectors = embedder.embed(texts, "passage", embedder.passage_tokens)
    return EmbeddingRecs(
        model=embedder.model,
        dim=DIM,
        codes=tuple(codes),
        vectors_b64=base64.b64encode(vectors.tobytes()).decode(),
    )
