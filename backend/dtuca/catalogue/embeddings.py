"""Local CPU text embeddings (COST-03, PIPE-09, 02-architecture §4.5).

A small ONNX sentence encoder run with ``onnxruntime`` + ``tokenizers`` (no torch, no
transformers), one intra-op thread per worker. Vectors are mean-pooled and L2-normalised, so a
cosine is a dot product. Course vectors (pipeline) and query vectors (api) must come from the same
model: ``Embedder.model`` is the label stored on ``dataset_release.embedding_model`` and on every
``course_embedding`` row, and the api only uses an embedder whose label matches the release.

Model files are never committed. ``ensure_model`` downloads them from Hugging Face at a pinned
revision and refuses a file whose sha256 differs; the api image does that at build time
(``python -m dtuca.catalogue.embeddings fetch``). They live in ``$EMBEDDING_MODEL_DIR`` (default
``~/.cache/dtuca/models``). Without them ``get_embedder`` returns ``None`` (logged once) and the
callers degrade: search stays fuzzy, ``recommend_courses`` answers 503.

``course_text`` is the document a course is embedded as; it is pure, so the pipeline and the tests
share it. Unlike v1 (02-requirements §5 #14) it keeps digits and Danish letters and includes the
mandatory prerequisites.
"""

import hashlib
import logging
import os
import re
import sys
import threading
from collections import OrderedDict
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

import httpx
import numpy as np
from numpy.typing import NDArray
from selectolax.lexbor import LexborHTMLParser

from dtuca.catalogue.payloads import CourseText

log = logging.getLogger(__name__)

Vector = NDArray[np.float32]
Kind = Literal["query", "passage"]

QUERY_TOKENS_SEARCH = 128  # REC-08: bounded inference cost
QUERY_TOKENS_RECOMMEND = 256
CACHE_SIZE = 512


@dataclass(frozen=True, slots=True)
class ModelSpec:
    key: str  # EMBEDDING_MODEL value
    repo: str
    revision: str  # a commit, never a branch
    files: dict[str, tuple[str, str]]  # local name -> (path in the repo, sha256)
    query_prefix: str
    passage_prefix: str
    dim: int
    passage_tokens: int  # truncation of course documents
    min_cosine: float  # semantic search drops courses below it (0: only negative cosines)
    duplicate_cosine: float  # recommendations drop courses at or above it from every basket course

    @property
    def label(self) -> str:
        """Stored with every release and vector (PIPE-09): model, revision and weights format."""
        return f"{self.repo}@{self.revision[:12]}+{self.files['model.onnx'][1][:8]}"

    @property
    def dir_name(self) -> str:
        return f"{self.key}-{self.revision[:12]}"


MINILM = ModelSpec(
    key="all-MiniLM-L6-v2",
    repo="sentence-transformers/all-MiniLM-L6-v2",
    revision="1110a243fdf4706b3f48f1d95db1a4f5529b4d41",
    files={
        "model.onnx": (
            "onnx/model_quint8_avx2.onnx",
            "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
        ),
        "tokenizer.json": (
            "tokenizer.json",
            "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
        ),
    },
    query_prefix="",
    passage_prefix="",
    dim=384,
    passage_tokens=256,
    # Calibrated like e5 below: cosines spread wide (nonsense queries top out at 0.37, the best
    # course of a real English query is mostly >= 0.42); variants of one course sit down to 0.97.
    min_cosine=0.38,
    duplicate_cosine=0.97,
)
E5_SMALL = ModelSpec(
    key="multilingual-e5-small",
    repo="intfloat/multilingual-e5-small",
    revision="614241f622f53c4eeff9890bdc4f31cfecc418b3",
    files={
        "model.onnx": (
            "onnx/model_qint8_avx512_vnni.onnx",
            "dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88",
        ),
        "tokenizer.json": (
            "onnx/tokenizer.json",
            "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
        ),
    },
    query_prefix="query: ",
    passage_prefix="passage: ",
    dim=384,
    passage_tokens=512,
    # Calibrated on the full catalogue and tests/fixtures/relevance.jsonl (ADR-004): nonsense
    # queries top out at cosine 0.82, the best course of a real query is >= 0.86; pairs >= 0.985
    # are the same course under two codes (programme or summer-school variants), below 0.97 they
    # are related but distinct. e5 cosines are compressed, hence thresholds this high.
    min_cosine=0.83,
    duplicate_cosine=0.985,
)
SPECS = {s.key: s for s in (MINILM, E5_SMALL)}
DEFAULT_MODEL = E5_SMALL.key


def spec_for(label: str) -> ModelSpec | None:
    return next((s for s in SPECS.values() if s.label == label), None)


class Embedder(Protocol):
    """What the api, the pipeline and the tests need; tests supply a fake."""

    model: str
    dim: int
    passage_tokens: int  # how much of a course document to encode

    def embed(self, texts: Sequence[str], kind: Kind, max_tokens: int) -> Vector:
        """``(len(texts), dim)`` float32, L2-normalised; each text cut to ``max_tokens`` tokens."""
        ...


# --- document text -------------------------------------------------------------------------


def plain_text(html: str | None) -> str:
    """Visible text of sanitised course HTML, whitespace collapsed (digits and æøå kept)."""
    if not html:
        return ""
    return re.sub(r"\s+", " ", LexborHTMLParser(html).text(separator=" ")).strip()


def course_text(
    title_en: str | None,
    title_da: str | None,
    text: CourseText,
    mandatory_prereqs: Sequence[str] = (),
) -> str:
    """Title, description, learning objectives, content and mandatory prerequisites (§5 #14).

    ``mandatory_prereqs`` are display strings such as ``"02105 Algorithms and Data Structures 1"``
    or the text of an unparsed mandatory clause.
    """
    titles = [t for t in dict.fromkeys((title_en, title_da)) if t]
    parts = [
        " / ".join(titles),
        plain_text(text.description),
        plain_text(text.objectives),
        plain_text(text.content),
    ]
    if mandatory_prereqs:
        parts.append("Mandatory prerequisites: " + "; ".join(mandatory_prereqs))
    return "\n".join(p for p in parts if p)


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


# --- the ONNX encoder ----------------------------------------------------------------------


class OnnxEmbedder:
    """``Embedder`` over one ONNX file and its ``tokenizer.json``."""

    def __init__(self, spec: ModelSpec, model_dir: Path) -> None:
        import onnxruntime as ort
        from tokenizers import Tokenizer, Truncation

        ort.set_default_logger_severity(3)  # errors only: no telemetry-id warning per worker
        opts = ort.SessionOptions()
        opts.log_severity_level = 3
        opts.intra_op_num_threads = 1
        opts.inter_op_num_threads = 1
        opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        self._session = ort.InferenceSession(
            str(model_dir / "model.onnx"), opts, providers=["CPUExecutionProvider"]
        )
        self._inputs = {i.name for i in self._session.get_inputs()}
        tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        tokenizer.padding = None
        tokenizer.truncation = Truncation(max_length=512)
        self._tok = tokenizer.compile()
        self._spec = spec
        self.model, self.dim, self.passage_tokens = spec.label, spec.dim, spec.passage_tokens

    def embed(self, texts: Sequence[str], kind: Kind, max_tokens: int, batch: int = 16) -> Vector:
        prefix = self._spec.query_prefix if kind == "query" else self._spec.passage_prefix
        encoded = self._tok.encode_batch([prefix + t for t in texts])
        ids = []
        for e in encoded:
            row = e.ids
            ids.append(row if len(row) <= max_tokens else [*row[: max_tokens - 1], row[-1]])
        out = np.zeros((len(ids), self.dim), dtype=np.float32)
        order = sorted(range(len(ids)), key=lambda i: len(ids[i]))  # similar lengths per batch
        for s in range(0, len(order), batch):
            chunk = order[s : s + batch]
            width = max(len(ids[i]) for i in chunk)
            input_ids = np.zeros((len(chunk), width), dtype=np.int64)
            mask = np.zeros((len(chunk), width), dtype=np.int64)
            for r, i in enumerate(chunk):
                input_ids[r, : len(ids[i])] = ids[i]
                mask[r, : len(ids[i])] = 1
            feeds = {"input_ids": input_ids, "attention_mask": mask}
            if "token_type_ids" in self._inputs:
                feeds["token_type_ids"] = np.zeros_like(input_ids)
            hidden = self._session.run(None, feeds)[0]  # (batch, width, dim)
            m = mask[:, :, None].astype(np.float32)
            pooled = (hidden * m).sum(axis=1) / np.maximum(m.sum(axis=1), 1.0)
            out[chunk] = pooled
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
        return out


# --- model files ---------------------------------------------------------------------------


def model_root() -> Path:
    env = os.environ.get("EMBEDDING_MODEL_DIR")
    return Path(env) if env else Path.home() / ".cache" / "dtuca" / "models"


def selected_spec() -> ModelSpec:
    key = os.environ.get("EMBEDDING_MODEL", DEFAULT_MODEL)
    if key not in SPECS:
        raise ValueError(f"EMBEDDING_MODEL {key!r} is not one of {sorted(SPECS)}")
    return SPECS[key]


def model_dir(spec: ModelSpec, root: Path | None = None) -> Path:
    return (root or model_root()) / spec.dir_name


def has_model(spec: ModelSpec, root: Path | None = None) -> bool:
    d = model_dir(spec, root)
    return all((d / name).is_file() for name in spec.files)


def _sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


_verified: set[tuple[str, int, int]] = set()  # (path, mtime_ns, size) of files that matched


def verify_model(spec: ModelSpec, root: Path | None = None) -> None:
    """Raise if a model file does not match its pinned sha256. A file is hashed once per
    (path, mtime, size), so a later load costs nothing and a swapped file is still caught."""
    d = model_dir(spec, root)
    for name, (_, sha256) in spec.files.items():
        st = (d / name).stat()
        key = (str(d / name), st.st_mtime_ns, st.st_size)
        if key in _verified:
            continue
        if _sha256_of(d / name) != sha256:
            raise RuntimeError(f"{d / name} does not match its pinned sha256; `just fetch-model`")
        _verified.add(key)


def ensure_model(spec: ModelSpec, root: Path | None = None) -> Path:
    """Download what is missing or has the wrong sha256 (verified, written atomically); returns
    the model dir. Run by ``fetch`` and ``--download``, never on a request."""
    d = model_dir(spec, root)
    d.mkdir(parents=True, exist_ok=True)
    for name, (path, sha256) in spec.files.items():
        target = d / name
        if target.is_file() and _sha256_of(target) == sha256:
            continue
        url = f"https://huggingface.co/{spec.repo}/resolve/{spec.revision}/{path}"
        tmp = target.with_name(f"{name}.{os.getpid()}.part")
        digest = hashlib.sha256()
        log.info("downloading %s", url)
        try:
            with (
                httpx.stream("GET", url, follow_redirects=True, timeout=60) as r,
                tmp.open("wb") as f,
            ):
                r.raise_for_status()
                for chunk in r.iter_bytes(1 << 20):
                    digest.update(chunk)
                    f.write(chunk)
            if digest.hexdigest() != sha256:
                raise RuntimeError(f"{url}: sha256 {digest.hexdigest()} != pinned {sha256}")
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
    return d


def load_embedder(*, download: bool = False) -> Embedder | None:
    """The configured model, or ``None`` when its files are not there (never raises for that)."""
    try:
        spec = selected_spec()
        if download:
            ensure_model(spec)
        if not has_model(spec):
            log.warning("embedding model %s not found in %s", spec.key, model_dir(spec))
            return None
        verify_model(spec)
        return OnnxEmbedder(spec, model_dir(spec))
    except Exception:
        log.exception("embedding model could not be loaded")
        return None


# --- the process-wide query embedder -------------------------------------------------------


class CachedEmbedder:
    """LRU cache of single-text embeddings in front of an ``Embedder`` (queries repeat)."""

    def __init__(self, inner: Embedder, size: int = CACHE_SIZE) -> None:
        self.inner, self.model, self.dim, self._size = inner, inner.model, inner.dim, size
        self._cache: OrderedDict[tuple[Kind, int, str], Vector] = OrderedDict()
        self._lock = threading.Lock()

    def embed_one(self, text: str, kind: Kind, max_tokens: int) -> Vector:
        key = (kind, max_tokens, " ".join(text.split()))
        with self._lock:
            if (hit := self._cache.get(key)) is not None:
                self._cache.move_to_end(key)
                return hit
        vec: Vector = self.inner.embed([text], kind, max_tokens)[0]
        vec.flags.writeable = False
        with self._lock:
            self._cache[key] = vec
            while len(self._cache) > self._size:
                self._cache.popitem(last=False)
        return vec


class _Shared:
    embedder: CachedEmbedder | None = None
    loaded = False
    lock = threading.Lock()


def get_embedder() -> CachedEmbedder | None:
    """The shared query embedder; loaded on first use (``warm_up`` does it at startup)."""
    with _Shared.lock:
        if not _Shared.loaded:
            inner = load_embedder()
            _Shared.embedder = CachedEmbedder(inner) if inner else None
            _Shared.loaded = True
        return _Shared.embedder


def set_embedder(embedder: Embedder | None) -> None:
    """Install (or clear) the shared embedder; tests use it with a fake."""
    with _Shared.lock:
        _Shared.embedder = CachedEmbedder(embedder) if embedder else None
        _Shared.loaded = True


_warned: set[str] = set()


def embedder_for(release_model: str | None) -> CachedEmbedder | None:
    """The shared embedder if it made the release's vectors; ``None`` (logged once) otherwise.

    The model is loaded here, on first use, and only for a release whose vectors come from the
    configured model: a worker serving a release without vectors, or with another model's (a
    model switch needs a new release, ADR-004), never pays for the model's memory.
    """
    if release_model is None:
        return None
    if not _Shared.loaded and _configured_label() != release_model:
        _warn_mismatch(release_model, _configured_label())
        return None
    emb = get_embedder()
    if emb is None:
        return None
    if emb.model != release_model:
        _warn_mismatch(release_model, emb.model)
        return None
    return emb


def _configured_label() -> str | None:
    try:
        return selected_spec().label
    except ValueError:
        return None


def _warn_mismatch(release_model: str, configured: str | None) -> None:
    if release_model not in _warned:
        _warned.add(release_model)
        log.warning(
            "release vectors are %s but this server uses %s: semantic search and recommend text "
            "stay off until a release made with that model is published",
            release_model,
            configured,
        )


def reset_embedder() -> None:
    with _Shared.lock:
        _Shared.embedder, _Shared.loaded = None, False


if __name__ == "__main__":  # python -m dtuca.catalogue.embeddings fetch [model ...]
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("httpx").setLevel(logging.WARNING)  # its INFO lines carry signed URLs
    if sys.argv[1:2] != ["fetch"]:
        sys.exit("usage: python -m dtuca.catalogue.embeddings fetch [model-key ...]")
    for key in sys.argv[2:] or [selected_spec().key]:
        print(ensure_model(SPECS[key]))
