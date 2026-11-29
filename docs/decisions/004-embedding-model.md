# ADR-004: Embedding model for semantic search and recommendations

- **Status:** Proposed. The maintainer confirms the memory trade-off below (about 650 MB per worker against the 300-400 MB planned in `02-architecture.md` §9) before merge; until then the implementation defaults to e5 and MiniLM stays available.
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `#47`, `SRCH-01`, `REC-01`, `REC-02`, `PIPE-09`, `COST-03`

## Context

Semantic search and `recommend_courses` need one local CPU embedding model (COST-03). `02-architecture.md` §4.5 names two candidates: v1's `all-MiniLM-L6-v2` and `multilingual-e5-small`, both as int8 ONNX, and asks for the choice to be measured on a 50-query relevance set, not assumed. Course text is English with Danish titles and some Danish-only text; students type queries in both languages.

## Decision

Default `intfloat/multilingual-e5-small` (revision `614241f622f5`, `onnx/model_qint8_avx512_vnni.onnx`, 118 MB), run with `onnxruntime` and `tokenizers` on one intra-op thread, `query: ` / `passage: ` prefixes, mean pooling, L2 normalisation. `all-MiniLM-L6-v2` (`onnx/model_quint8_avx2.onnx`, 23 MB, runs on any x86-64 with AVX2 and on ARM) stays as a supported alternative. Pins (revision, sha256) and every per-model number below are in one place, `ModelSpec` in `dtuca/catalogue/embeddings.py`; files are fetched at build or first use, verified against the sha256 when fetched and when loaded, never committed.

Measured on the 1,754 current courses (`backend/tests/fixtures/relevance.jsonl`: 50 natural-language queries, 8 of them Danish, expected courses chosen from real titles and descriptions; course text built from title, description, objectives and content). recall@10 = share of the expected courses in the top 10, MRR over the first expected course:

| | recall@10 | MRR | any hit @10 | Danish queries recall@10 / any hit | encode all courses | RSS model + tokenizer | query embed p95 |
|---|---|---|---|---|---|---|---|
| fuzzy title match (before) | 0.19 | 0.19 | 0.30 | n/a | n/a | n/a | n/a |
| all-MiniLM-L6-v2 int8 (avx2) | 0.82 | 0.72 | 0.86 | 0.04 / 0.13 | 79 s | 52 MB | about 2 ms |
| **multilingual-e5-small int8** | **0.87** | **0.77** | **0.98** | **0.45 / 0.88** | 261 s | 420 MB | about 3.5 ms |

On the 59 courses of the committed demo seed (28 of the queries have an expected course there) e5 scores recall 0.96, MRR 0.93; MiniLM 0.90, 0.84. Times are one thread on an Apple M-series laptop (short queries); RSS is from the api image on Linux. The relevance set is one author's and fairly easy; the Danish rows are low for both because most course text is English, but e5 still finds a relevant course for 7 of 8 Danish queries and MiniLM for 1 of 8, which is the reason for e5.

Thresholds, calibrated per model on the same vectors:

| | semantic floor (`min_cosine`) | near-duplicate (`duplicate_cosine`) |
|---|---|---|
| e5 | 0.83: nonsense queries top out at 0.82 and the best course of every relevance query is at least 0.86; recall is unchanged up to 0.83 | 0.985: from 0.99 up pairs are one course under two codes; 0.985-0.99 still programme and summer variants; below 0.98 related but distinct courses |
| MiniLM | 0.38: nonsense queries top out at 0.37; recall unchanged up to 0.35 and 0.007 lower at 0.40 | 0.97: variants of one course reach down to 0.97 (`02159`/`02335` Operating Systems sit at 0.95); v1's 0.99 missed a third of them |

The fuzzy-versus-semantic gate is a title score of 99 (WRatio scores 85-90 for long natural-language queries by partial matches): a title-for-title match needs no embedding.

## Switching models

Vectors of two models are never mixed. `dataset_release.embedding_model` and every `course_embedding` row carry a label (repo, revision, hash of the weights), and the api only embeds a query with a model whose label equals the live release's.

To switch: set `EMBEDDING_MODEL` on the pipeline and the api, run the pipeline (it embeds the new release with the new model), publish that release, deploy the api. An api configured for another model than the live release's does not load a model at all (no memory spent), logs the mismatch once, keeps `search_courses` fuzzy and answers `recommend_courses` with text `503 embedding_model_unavailable`; basket-only recommendations keep working from the stored vectors. `python -m dtuca.pipeline.embed --release current` re-embeds the live release in place, but a running api only reloads when the release pointer changes, so publish a new release instead.

## Alternatives Considered

- **all-MiniLM-L6-v2 as the default:** a seventh of the memory and a quarter of the build time, but English only; it fails the Danish queries. Kept as the fallback if memory decides.
- **fp32 weights:** 90 MB (MiniLM) and 470 MB (e5) per worker; not compared for quality, int8 is what §4.5 names.
- **An embedding API:** rejected by COST-03 (no per-call fees, no data leaving the server).

## Consequences

The api image grows by 139 MB of model files plus 175 MB of `onnxruntime`, `numpy` and `tokenizers`. Each worker that serves a release with e5 vectors holds about 420 MB for the model (the 250k-token tokenizer alone is 282 MB) and a 4 MB matrix, about 650 MB with Python and the snapshot, so about 1.3 GB for two workers; `02-architecture.md` §9 is updated with this. Embedding a first full release takes about four to five minutes on one core. The int8 e5 file is quantised for AVX-512 VNNI CPUs; CI runs the real model on a GitHub runner, so a quality loss on a CPU without VNNI fails `pytest -m model` (it passed).

## Revisit Trigger

A relevance set with more than one author that ranks the candidates differently, a multilingual model that beats e5-small at the same size, measured p95 above the PERF-02 targets, memory per worker that no longer fits the node shape, or a production CPU where the int8 file loses quality.
