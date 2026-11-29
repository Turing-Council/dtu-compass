"""Polite async fetcher (PIPE-03): per-host concurrency cap, timeout on every request, retries
with exponential backoff, kurser.dtu.dk cookie priming, raw store with a max-age skip."""

import asyncio
import random
import ssl
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from types import TracebackType
from typing import Self
from urllib.parse import urlsplit

import httpx

from dtuca.pipeline.fetch.store import RawStore, StoredDoc, request_key

USER_AGENT = "dtu-compass-pipeline/0.1 (+https://github.com/Turing-Council/dtu-compass)"
TIMEOUT_S = 15.0


TLS12_ONLY_HOSTS = ("kurser.dtu.dk", "evaluering.dtu.dk")
TRANSIENT = frozenset({408, 429})  # retried like 5xx and never served from cache
MAX_RETRY_AFTER_S = 60.0


def _tls_context() -> ssl.SSLContext:
    """kurser.dtu.dk and evaluering.dtu.dk answer a TLS 1.3 ClientHello from OpenSSL 4 with a
    ``decode_error`` alert (karakterer.dtu.dk is fine), so those two hosts get a context capped
    at TLS 1.2. Certificate verification stays on."""
    ctx = ssl.create_default_context()
    ctx.maximum_version = ssl.TLSVersion.TLSv1_2
    return ctx


def _retry_after(resp: httpx.Response) -> float | None:
    """Seconds from a numeric ``Retry-After`` header, capped; None if absent or not a number."""
    value = resp.headers.get("retry-after", "").strip()
    return min(float(value), MAX_RETRY_AFTER_S) if value.isdecimal() else None


_RELOAD_MARKER = b"window.location.reload()"  # kurser.dtu.dk's cookie-priming page


@dataclass(frozen=True)
class FetchRequest:
    url: str
    form: dict[str, str] | None = None  # set -> POST (evaluering.dtu.dk course search)

    @property
    def key(self) -> str:
        return request_key(self.url, self.form)


@dataclass(frozen=True)
class FetchOutcome:
    request: FetchRequest
    doc: StoredDoc | None  # None when every attempt failed
    from_cache: bool = False
    error: str | None = None

    @property
    def ok(self) -> bool:
        return self.doc is not None and self.doc.status < 400


class Fetcher:
    def __init__(
        self,
        store: RawStore,
        *,
        max_per_host: int = 4,
        max_age: timedelta = timedelta(days=7),
        retries: int = 3,
        backoff_s: float = 1.0,
        transport: httpx.AsyncBaseTransport | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        follow_redirects: bool = True,
        accept: Callable[[FetchRequest, bytes], str | None] | None = None,
    ) -> None:
        self.store = store
        self.max_per_host = max_per_host
        self.max_age = max_age
        self.retries = retries  # extra attempts after the first
        self.backoff_s = backoff_s
        self._sleep = sleep
        # ``accept(request, body)`` returns an error to refuse a response: nothing is stored
        self._accept = accept
        self._sems: dict[str, asyncio.Semaphore] = {}
        # One client = one cookie jar, so the kurser.dtu.dk session cookie is primed once.
        mounts: dict[str, httpx.AsyncBaseTransport] = {}
        if transport is None:
            tls12 = httpx.AsyncHTTPTransport(verify=_tls_context())
            mounts = {f"https://{h}": tls12 for h in TLS12_ONLY_HOSTS}
        self._client = httpx.AsyncClient(
            headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
            timeout=TIMEOUT_S,
            follow_redirects=follow_redirects,
            transport=transport,
            mounts=mounts,
        )

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        await self._client.aclose()

    async def fetch_many(self, requests: Iterable[FetchRequest]) -> list[FetchOutcome]:
        return list(await asyncio.gather(*(self.fetch(r) for r in requests)))

    async def fetch(self, req: FetchRequest) -> FetchOutcome:
        """Never raises for network trouble: a failed fetch is an outcome with ``error`` set."""
        try:
            cached = self.store.latest(req.key)
        except ValueError as exc:  # host not on the allow-list: nothing is requested
            return FetchOutcome(req, None, error=str(exc))
        if (
            cached
            and cached.status < 500
            and cached.status not in TRANSIENT
            and self._fresh(cached)
        ):
            return FetchOutcome(req, cached, from_cache=True)
        host = urlsplit(req.url).hostname or ""
        sem = self._sems.setdefault(host, asyncio.Semaphore(self.max_per_host))
        error = "no attempt"
        primed = False  # last answer was the cookie page: retry at once, no backoff
        retry_after: float | None = None
        for attempt in range(self.retries + 1):
            if attempt and not primed:
                # jitter only our own backoff; a server's Retry-After is honoured as sent
                jitter = random.uniform(0.5, 1.5)  # noqa: S311
                await self._sleep(retry_after or self.backoff_s * 2 ** (attempt - 1) * jitter)
            primed, retry_after = False, None
            async with sem:
                try:
                    resp = await self._request(req, cached)
                except httpx.HTTPError as exc:  # timeouts, connection errors
                    error = f"{type(exc).__name__}: {exc}"
                    continue
            if resp.status_code >= 500 or resp.status_code in TRANSIENT:
                error, retry_after = f"HTTP {resp.status_code}", _retry_after(resp)
                continue
            if resp.status_code == 304 and cached:
                body, status, etag = cached.body_path.read_bytes(), cached.status, cached.etag
            else:
                body, status, etag = resp.content, resp.status_code, resp.headers.get("etag")
            if host == "kurser.dtu.dk" and _RELOAD_MARKER in body and len(body) < 2000:
                error, primed = "cookie priming page", True  # cookie is set now; ask again
                continue
            if self._accept and (refused := self._accept(req, body)):
                return FetchOutcome(req, None, error=refused)
            doc = self.store.save(req.key, req.url, body, status, etag)
            return FetchOutcome(req, doc)
        return FetchOutcome(req, None, error=error)

    def _fresh(self, doc: StoredDoc) -> bool:
        return datetime.now(UTC) - doc.fetched_at < self.max_age

    async def _request(self, req: FetchRequest, cached: StoredDoc | None) -> httpx.Response:
        headers = {"If-None-Match": cached.etag} if cached and cached.etag else {}
        if req.form is None:
            return await self._client.get(req.url, headers=headers)
        return await self._client.post(req.url, data=req.form, headers=headers)
