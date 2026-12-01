"""PIPE-04: a crashed fetch run is resumed by running it again. Mocked transport, no network."""

import os
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from dtuca.pipeline.fetch import Fetcher, RawStore, run_fetch
from dtuca.pipeline.fetch.sources import course_page

YEAR = "2026-2027"
CODES = [f"0{n}000" for n in range(1, 7)]


class Crash(Exception):
    """Not an httpx error, so the fetcher does not swallow it: stands in for a killed process."""


def fetcher(root: Path, handler: object) -> Fetcher:
    # one request at a time so "crash after k pages" is deterministic
    return Fetcher(RawStore(root), max_per_host=1, transport=httpx.MockTransport(handler))  # type: ignore[arg-type]


async def test_rerun_after_a_crash_skips_stored_pages_and_finishes_the_rest(tmp_path: Path) -> None:
    k = 3
    first: list[str] = []

    def crashing(req: httpx.Request) -> httpx.Response:
        if len(first) == k:
            raise Crash
        first.append(req.url.path)
        return httpx.Response(200, text=f"page {req.url.path}", headers={"etag": '"v1"'})

    with pytest.raises(Crash):
        async with fetcher(tmp_path, crashing) as f:
            await run_fetch(f, [YEAR], srcs=("info",), codes=CODES)
    assert len(first) == k
    assert len(list(RawStore(tmp_path).iter_latest())) == k  # checkpointed one by one

    second: list[str] = []

    def healthy(req: httpx.Request) -> httpx.Response:
        second.append(req.url.path)
        return httpx.Response(200, text=f"page {req.url.path}", headers={"etag": '"v1"'})

    async with fetcher(tmp_path, healthy) as f:
        summary = await run_fetch(f, [YEAR], srcs=("info",), codes=CODES)

    # every page requested exactly once across both runs: none refetched
    assert sorted(first + second) == sorted(f"/course/{YEAR}/{c}" for c in CODES)
    assert dict(summary.by_source["info"]) == {"cached": k, "fetched": len(CODES) - k}
    store = RawStore(tmp_path)
    for c in CODES:
        doc = store.latest(course_page(YEAR, c).key)
        assert doc is not None and doc.text() == f"page /course/{YEAR}/{c}"


async def test_crash_between_body_and_sidecar_is_not_a_complete_document(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    req = course_page(YEAR, CODES[0])
    real_replace = os.replace
    replaced: list[str] = []

    def die_on_sidecar(src: str, dst: str) -> None:
        if str(dst).endswith(".json"):
            raise OSError("killed between body and sidecar")
        replaced.append(str(dst))
        real_replace(src, dst)

    monkeypatch.setattr(os, "replace", die_on_sidecar)
    with pytest.raises(OSError, match="killed"):
        RawStore(tmp_path).save(req.key, req.url, b"body", 200, fetched_at=datetime.now(UTC))
    monkeypatch.undo()
    assert len(replaced) == 1  # the body landed, the sidecar did not
    assert RawStore(tmp_path).latest(req.key) is None
    assert list(RawStore(tmp_path).iter_latest()) == []

    calls = 0

    def handler(r: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, text="whole")

    async with fetcher(tmp_path, handler) as f:
        out = await f.fetch(req)
    assert calls == 1 and out.doc is not None and not out.from_cache and out.doc.text() == "whole"
