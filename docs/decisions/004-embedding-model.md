# ADR-004: Embedding model for semantic search and recommendations

- **Status:** Accepted (decided by the implementing agent from the measurements below, as `02-architecture.md` §4.5 prescribes: switch from the baseline only if the candidate beats it on the relevance set)
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `#47`, `SRCH-01`, `REC-01`, `REC-02`, `PIPE-09`, `COST-03`

## Context

Semantic search and `recommend_courses` need one local CPU embedding model (COST-03). `02-architecture.md` §4.5 names two candidates: v1's `all-MiniLM-L6-v2` and `multilingual-e5-small`, both as int8 ONNX, and asks for the choice to be measured, not assumed. Course text is English with Danish titles and some Danish-only text, and students type queries in both languages.

## Decision

`intfloat/multilingual-e5-small` (revision `614241f622f5`, `onnx/model_qint8_avx512_vnni.onnx`, 118 MB), run with `onnxruntime` and `tokenizers` on one intra-op thread, `query: ` / `passage: ` prefixes, mean pooling, L2 normalisation. Pins (revision and sha256) are in `dtuca/catalogue/embeddings.py`; the files are downloaded at build or first use, never committed. The model label is stored on `dataset_release.embedding_model` and on every `course_embedding` row, and the api only embeds queries with the model that made the release's vectors.

Measured on the 1,754 current courses of the 2020-2027 catalogue (`backend/tests/fixtures/relevance.jsonl`: 35 natural-language queries, 3 of them Danish, expected courses chosen from real titles and descriptions; recall@10 = share of expected courses in the top 10, MRR over the first expected course):

| | recall@10 | MRR | any hit @10 | encode all courses | RSS of model + tokenizer | query embed p95 |
|---|---|---|---|---|---|---|
| fuzzy title match (before) | 0.24 | 0.22 | 0.34 | n/a | n/a | n/a |
| all-MiniLM-L6-v2 int8 | 0.88 | 0.78 | 0.91 | 52 s | 52 MB | 2.1 ms |
| **multilingual-e5-small int8** | **0.94** | **0.82** | **1.00** | 237 s | 420 MB | 3.5 ms |

On the 59 courses of the committed demo seed (26 of the queries have an expected course there) e5 scores recall 1.00, MRR 0.98 and MiniLM 0.93, 0.90. Times are one thread on an Apple M-series laptop (short queries); RSS is from the api image on Linux. The cost is memory and a slower, one-off full embedding; only courses whose text changed are embedded again (PIPE-09).

Calibrated on the same vectors: semantic search drops courses below cosine 0.83 (nonsense queries top out at 0.82, the best course of every relevance query is at least 0.86); recommendations drop a course whose cosine to a basket course is at least 0.985 (v1 used 0.99 on MiniLM; e5 cosines are compressed, pairs from 0.99 up are the same course under two codes, below 0.97 they are related but distinct courses). The fuzzy-versus-semantic gate is a title score of 99: a title-for-title match needs no embedding.

## Alternatives Considered

- **all-MiniLM-L6-v2 (v1 baseline):** a quarter of the size and four times faster to build, but English only and lower recall and MRR on this set. Kept in `SPECS` (`EMBEDDING_MODEL=all-MiniLM-L6-v2`), with the uncalibrated v1 threshold.
- **fp32 weights:** 90 MB (MiniLM) and 470 MB (e5) per worker; not compared for quality, int8 is what §4.5 names.
- **An embedding API:** rejected by COST-03 (no per-call fees, no data leaving the server).

## Consequences

The api image grows by 130 MB of model files plus about 170 MB of `onnxruntime`, `numpy` and `tokenizers`. Each worker holds about 420 MB for the model (the 250k-token tokenizer alone is 282 MB; the §9 planning figure of 300-400 MB per worker included the model) and a 4 MB matrix, so about 650 MB with the snapshot: size nodes for that, or switch to MiniLM (52 MB) by setting `EMBEDDING_MODEL` for both the pipeline and the api. Embedding a first full release takes about four minutes on one core. The int8 file is quantised for AVX-512 VNNI CPUs; CI runs the real model on a runner without VNNI, so a quality loss there fails `pytest -m model`.

## Revisit Trigger

A relevance set of 50 or more queries (as §4.5 asks) that ranks the candidates differently, a multilingual model that beats e5-small at the same size, measured p95 above the PERF-02 targets, or a production CPU where the int8 file loses quality.
