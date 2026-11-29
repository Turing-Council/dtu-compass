"""Embedding text, the LRU cache, snapshot vectors and the checksum-pinned model download."""

import base64
import hashlib
from pathlib import Path

import numpy as np
import pytest
import respx
from httpx import Response

from dtuca.catalogue import embeddings as E
from dtuca.catalogue.payloads import CourseText
from dtuca.catalogue.snapshot import (
    EmbeddingRecs,
    Snapshot,
    SnapshotData,
    read_cache,
    write_cache,
)

from .factories import offering, snapshot
from .fake_embedder import FakeEmbedder, recs_for


def test_bug14_embedding_text_keeps_digits_danish_letters_and_mandatory_prereqs() -> None:
    text = CourseText(
        description="<p>Algoritmer &amp; datastrukturer<br>i 2 uger</p>",
        objectives="<ul><li>Analysér</li><li>æøå</li></ul>",
        content="Sorting,  graphs",
        remarks="not embedded",
    )
    doc = E.course_text(
        "Algorithms", "Algoritmer", text, ["02101 Programming or 02102 Algo", "Good skills"]
    )
    assert doc.splitlines()[0] == "Algorithms / Algoritmer"
    assert "Algoritmer & datastrukturer i 2 uger" in doc  # tags gone, digits kept
    assert "Analysér" in doc and "æøå" in doc
    assert "Sorting, graphs" in doc and "not embedded" not in doc
    assert doc.splitlines()[-1] == (
        "Mandatory prerequisites: 02101 Programming or 02102 Algo; Good skills"
    )
    assert E.course_text("Same", "Same", CourseText()) == "Same"  # equal titles once, no empties


def test_cached_embedder_embeds_a_repeated_query_once() -> None:
    fake = FakeEmbedder()
    cache = E.CachedEmbedder(fake, size=2)
    a = cache.embed_one("Hello  World", "query", 128)
    assert cache.embed_one("Hello World", "query", 128) is a  # runs of whitespace do not matter
    assert len(fake.calls) == 1
    cache.embed_one("Hello World", "query", 256)  # another truncation is another vector
    cache.embed_one("third", "query", 128)  # evicts the least recently used
    cache.embed_one("Hello World", "query", 128)
    assert len(fake.calls) == 4
    assert not a.flags.writeable


def test_snapshot_holds_normalised_vectors_aligned_with_codes() -> None:
    fake = FakeEmbedder()
    offs = (offering("B1"), offering("A1"), offering("C1"))
    recs = recs_for(fake, offs)
    scaled = np.frombuffer(base64.b64decode(recs.vectors_b64), dtype=np.float32).reshape(3, -1)
    snap = snapshot(
        *offs,
        embeddings=recs.model_copy(
            update={"vectors_b64": base64.b64encode((scaled * 5).tobytes()).decode()}
        ),
    )
    emb = snap.embeddings
    assert emb is not None and emb.codes == ("A1", "B1", "C1")
    assert emb.index["B1"] == 1 and emb.matrix.shape == (3, fake.dim)
    assert np.allclose(np.linalg.norm(emb.matrix, axis=1), 1.0, atol=1e-5)
    assert not emb.matrix.flags.writeable
    assert snapshot(offering("A1")).embeddings is None


def test_vectors_survive_the_fallback_file(tmp_path: Path) -> None:
    fake = FakeEmbedder()
    offs = (offering("A1"), offering("B1"))
    snap = snapshot(*offs, embeddings=recs_for(fake, offs))
    write_cache(snap.data, tmp_path / "snap.msgpack")
    data = read_cache(tmp_path / "snap.msgpack")
    assert isinstance(data, SnapshotData) and isinstance(data.embeddings, EmbeddingRecs)
    again = Snapshot.build(data)
    assert again.embeddings is not None and snap.embeddings is not None
    assert again.embeddings.model == fake.model
    assert np.array_equal(again.embeddings.matrix, snap.embeddings.matrix)


# --- model download --------------------------------------------------------------------------

BODY = b"onnx bytes"
SPEC = E.ModelSpec(
    key="tiny",
    repo="org/tiny",
    revision="a" * 40,
    files={
        "model.onnx": ("onnx/m.onnx", hashlib.sha256(BODY).hexdigest()),
        "tokenizer.json": ("tokenizer.json", hashlib.sha256(b"{}").hexdigest()),
    },
    query_prefix="",
    passage_prefix="",
    dim=4,
    passage_tokens=8,
    min_cosine=0.0,
    duplicate_cosine=0.99,
)
URL = "https://huggingface.co/org/tiny/resolve/" + "a" * 40


@respx.mock
def test_ensure_model_downloads_pinned_files_once(tmp_path: Path) -> None:
    onnx = respx.get(f"{URL}/onnx/m.onnx").mock(return_value=Response(200, content=BODY))
    respx.get(f"{URL}/tokenizer.json").mock(return_value=Response(200, content=b"{}"))
    assert not E.has_model(SPEC, tmp_path)
    d = E.ensure_model(SPEC, tmp_path)
    assert d == tmp_path / SPEC.dir_name and E.has_model(SPEC, tmp_path)
    assert (d / "model.onnx").read_bytes() == BODY
    E.ensure_model(SPEC, tmp_path)
    assert onnx.call_count == 1  # present files are not fetched again
    (d / "model.onnx").write_bytes(b"corrupt")
    E.ensure_model(SPEC, tmp_path)
    assert (
        onnx.call_count == 2 and (d / "model.onnx").read_bytes() == BODY
    )  # a bad file is not kept


@respx.mock
def test_ensure_model_refuses_a_file_with_the_wrong_checksum(tmp_path: Path) -> None:
    respx.get(f"{URL}/onnx/m.onnx").mock(return_value=Response(200, content=b"tampered"))
    with pytest.raises(RuntimeError, match="sha256"):
        E.ensure_model(SPEC, tmp_path)
    assert not E.has_model(SPEC, tmp_path)
    assert list((tmp_path / SPEC.dir_name).iterdir()) == []  # no partial file left behind


def test_pinned_specs_are_revisions_and_hashes_not_branches() -> None:
    for spec in E.SPECS.values():
        assert len(spec.revision) == 40 and all(len(h) == 64 for _, h in spec.files.values())
        assert E.spec_for(spec.label) is spec


def test_every_supported_model_has_calibrated_thresholds() -> None:
    labels = {s.label for s in E.SPECS.values()}
    assert len(labels) == len(E.SPECS)  # a label names exactly one set of weights
    for spec in E.SPECS.values():
        assert 0 < spec.min_cosine < spec.duplicate_cosine <= 1, spec.key  # none left uncalibrated


def test_missing_model_files_mean_no_embedder(monkeypatch: pytest.MonkeyPatch) -> None:
    assert E.load_embedder() is None  # the autouse fixture points at an empty directory
    assert E.get_embedder() is None
    assert E.embedder_for("any-model") is None


def test_verify_model_hashes_once_per_file_state_and_catches_a_swapped_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    d = tmp_path / SPEC.dir_name
    d.mkdir()
    (d / "model.onnx").write_bytes(BODY)
    (d / "tokenizer.json").write_bytes(b"{}")
    hashed: list[Path] = []
    real = E._sha256_of

    def counting(p: Path) -> str:
        hashed.append(p)
        return real(p)

    monkeypatch.setattr(E, "_sha256_of", counting)
    E.verify_model(SPEC, tmp_path)
    E.verify_model(SPEC, tmp_path)
    assert len(hashed) == 2  # each file once, not again while its mtime and size are unchanged
    (d / "model.onnx").write_bytes(b"swapped file")
    with pytest.raises(RuntimeError, match="sha256"):
        E.verify_model(SPEC, tmp_path)


def test_the_model_is_loaded_only_for_a_release_made_with_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    loads: list[int] = []

    def no_model(download: bool = False) -> None:
        loads.append(1)

    monkeypatch.setattr(E, "load_embedder", no_model)
    assert E.embedder_for(None) is None  # a release without vectors
    assert E.embedder_for("another-model") is None  # vectors of a model this server is not set to
    assert loads == []  # no 420 MB for either
    assert E.embedder_for(E.selected_spec().label) is None  # (the stub finds no model)
    assert loads == [1]


def test_embedder_for_needs_the_model_that_made_the_vectors() -> None:
    E.set_embedder(FakeEmbedder("m1"))
    assert E.embedder_for("m1") is not None
    assert E.embedder_for("m2") is None and E.embedder_for(None) is None
