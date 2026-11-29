"""Fetcher behaviour against httpx.MockTransport. No network."""

import asyncio
import hashlib
import json
import ssl
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

from dtuca.pipeline.fetch import Fetcher, FetchRequest, RawStore
from dtuca.pipeline.fetch.client import TIMEOUT_S, USER_AGENT, _tls_context

Handler = Callable[[httpx.Request], httpx.Response | None]


class Recorder:
    """Collects the backoff delays the fetcher asks for instead of really sleeping."""

    def __init__(self) -> None:
        self.delays: list[float] = []

    async def __call__(self, seconds: float) -> None:
        self.delays.append(seconds)


def make(
    tmp_path: Path, handler: Callable[[httpx.Request], httpx.Response] | Handler, **kw: object
) -> tuple[Fetcher, Recorder]:
    rec = Recorder()
    f = Fetcher(
        RawStore(tmp_path),
        transport=httpx.MockTransport(handler),  # type: ignore[arg-type]
        sleep=rec,
        **kw,  # type: ignore[arg-type]
    )
    return f, rec


async def test_saves_response_with_metadata_and_identifying_headers(tmp_path: Path) -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(200, text="<html>hi æ</html>", headers={"etag": '"abc"'})

    f, _ = make(tmp_path, handler)
    async with f:
        out = await f.fetch(FetchRequest("https://karakterer.dtu.dk/Histogram/1/02105/Summer-2025"))
    assert out.ok and not out.from_cache and out.doc is not None
    assert seen[0].headers["user-agent"] == USER_AGENT
    assert seen[0].headers["accept-language"] == "en"
    body = "<html>hi æ</html>".encode()
    assert out.doc.sha256 == hashlib.sha256(body).hexdigest()
    assert out.doc.text() == "<html>hi æ</html>"
    meta = json.loads(out.doc.body_path.with_suffix(".json").read_text())
    assert {"url", "fetched_at", "status", "etag", "sha256"} <= meta.keys()
    assert (meta["status"], meta["etag"]) == (200, '"abc"')
    assert out.doc.body_path.name == f"{datetime.now(UTC):%Y-%m-%d}.html"


async def test_every_request_has_a_15_second_timeout(tmp_path: Path) -> None:
    f, _ = make(tmp_path, lambda r: httpx.Response(200, text="x"))
    async with f:
        assert TIMEOUT_S == 15.0
        assert f._client.timeout == httpx.Timeout(15.0)


async def test_concurrency_is_capped_per_host(tmp_path: Path) -> None:
    in_flight = {"a.test": 0, "b.test": 0}
    peak = {"a.test": 0, "b.test": 0}

    class Slow(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            host = request.url.host
            in_flight[host] += 1
            peak[host] = max(peak[host], in_flight[host])
            await asyncio.sleep(0.01)
            in_flight[host] -= 1
            return httpx.Response(200, text="ok")

    f = Fetcher(RawStore(tmp_path), max_per_host=2, transport=Slow())
    reqs = [FetchRequest(f"https://{h}/p/{i}") for i in range(8) for h in ("a.test", "b.test")]
    async with f:
        outs = await f.fetch_many(reqs)
    assert all(o.ok for o in outs)
    assert peak == {"a.test": 2, "b.test": 2}  # capped per host, hosts do not block each other


def test_tls_is_capped_at_1_2_for_dtu_servers() -> None:
    assert _tls_context().maximum_version == ssl.TLSVersion.TLSv1_2


async def test_default_is_four_per_host(tmp_path: Path) -> None:
    assert Fetcher(RawStore(tmp_path)).max_per_host == 4


async def test_retries_5xx_with_exponential_backoff_then_succeeds(tmp_path: Path) -> None:
    calls = 0

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(503) if calls < 3 else httpx.Response(200, text="finally")

    f, rec = make(tmp_path, handler, backoff_s=1.0, retries=3)
    async with f:
        out = await f.fetch(FetchRequest("https://x.test/a"))
    assert out.ok and out.doc is not None and out.doc.text() == "finally"
    assert calls == 3 and rec.delays == [1.0, 2.0]


async def test_retries_timeouts_and_gives_up_without_raising(tmp_path: Path) -> None:
    calls = 0

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        raise httpx.ReadTimeout("slow", request=req)

    f, rec = make(tmp_path, handler, backoff_s=0.5, retries=3)
    async with f:
        out = await f.fetch(FetchRequest("https://x.test/a"))
    assert not out.ok and out.doc is None and out.error is not None
    assert "ReadTimeout" in out.error
    assert calls == 4  # first try + 3 retries
    assert rec.delays == [0.5, 1.0, 2.0]
    assert f.store.latest("https://x.test/a") is None  # nothing half-saved


async def test_persistent_5xx_is_reported_not_stored(tmp_path: Path) -> None:
    f, _ = make(tmp_path, lambda r: httpx.Response(502), retries=1)
    async with f:
        out = await f.fetch(FetchRequest("https://x.test/a"))
    assert out.doc is None and out.error == "HTTP 502"


async def test_4xx_is_stored_as_is_and_not_retried(tmp_path: Path) -> None:
    calls = 0

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(404, text="nope")

    f, rec = make(tmp_path, handler)
    async with f:
        out = await f.fetch(FetchRequest("https://x.test/a"))
    assert calls == 1 and rec.delays == []
    assert out.doc is not None and out.doc.status == 404 and not out.ok


async def test_kurser_cookie_priming_page_is_refetched_once_cookie_is_set(tmp_path: Path) -> None:
    reload_page = (
        "<html><script>setTimeout(function(){window.location.reload();}, 500);</script></html>"
    )
    cookies_seen: list[str | None] = []

    def handler(req: httpx.Request) -> httpx.Response:
        cookies_seen.append(req.headers.get("cookie"))
        if "cookie" not in req.headers:
            return httpx.Response(200, text=reload_page, headers={"set-cookie": "SRV_ID=2; path=/"})
        return httpx.Response(200, text="<html>real page</html>")

    f, rec = make(tmp_path, handler)
    async with f:
        out = await f.fetch(FetchRequest("https://kurser.dtu.dk/course/2026-2027/02105"))
        again = await f.fetch(FetchRequest("https://kurser.dtu.dk/course/2026-2027/02002"))
    assert out.doc is not None and out.doc.text() == "<html>real page</html>"
    assert again.doc is not None and again.doc.text() == "<html>real page</html>"
    assert cookies_seen == [None, "SRV_ID=2", "SRV_ID=2"]  # primed once, then reused
    assert rec.delays == []  # no backoff for the priming round trip


async def test_fresh_copy_is_not_fetched_again(tmp_path: Path) -> None:
    calls = 0

    def handler(req: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, text="v1")

    f, _ = make(tmp_path, handler, max_age=timedelta(days=7))
    req = FetchRequest("https://x.test/a")
    async with f:
        first = await f.fetch(req)
        second = await f.fetch(req)
    assert calls == 1 and not first.from_cache and second.from_cache


async def test_stale_copy_is_fetched_again_and_old_copy_kept(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    key = "https://x.test/a"
    old = datetime.now(UTC) - timedelta(days=30)
    store.save(key, key, b"old", 200, fetched_at=old)
    f, _ = make(tmp_path, lambda r: httpx.Response(200, text="new"), max_age=timedelta(days=7))
    async with f:
        out = await f.fetch(FetchRequest(key))
    assert out.doc is not None and not out.from_cache and out.doc.text() == "new"
    assert len(list((tmp_path / "x.test").glob("*/*.html"))) == 2  # history is kept


async def test_stale_copy_with_etag_gets_304_and_is_refreshed(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    key = "https://x.test/a"
    store.save(
        key, key, b"kept", 200, etag='"v1"', fetched_at=datetime.now(UTC) - timedelta(days=30)
    )
    sent: list[str | None] = []

    def handler(req: httpx.Request) -> httpx.Response:
        sent.append(req.headers.get("if-none-match"))
        return httpx.Response(304)

    f, _ = make(tmp_path, handler, max_age=timedelta(days=7))
    async with f:
        out = await f.fetch(FetchRequest(key))
    assert sent == ['"v1"']
    assert out.doc is not None and out.doc.text() == "kept" and out.doc.etag == '"v1"'
    assert datetime.now(UTC) - out.doc.fetched_at < timedelta(minutes=1)


async def test_form_requests_are_posted_and_keyed_by_body(tmp_path: Path) -> None:
    seen: list[tuple[str, bytes]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append((req.method, req.content))
        return httpx.Response(200, text="results")

    f, _ = make(tmp_path, handler)
    url = "https://evaluering.dtu.dk/CourseSearch"
    async with f:
        a = await f.fetch(FetchRequest(url, {"courseNumber": "02105"}))
        b = await f.fetch(FetchRequest(url, {"courseNumber": "02002"}))
    assert [m for m, _ in seen] == ["POST", "POST"]
    assert b"courseNumber=02105" in seen[0][1]
    assert a.doc is not None and b.doc is not None and a.doc.key != b.doc.key
