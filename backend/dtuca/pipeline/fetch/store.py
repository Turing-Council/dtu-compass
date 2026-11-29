"""On-disk raw store (PIPE-02): every response, keyed by URL + fetch date.

Layout: ``{root}/{host}/{sha256(key)[:16]}/{YYYY-MM-DD}.html`` plus a ``.json`` sidecar with
``url, fetched_at, status, etag, sha256`` (and ``key``, the POST-aware cache key).
Same key and same day overwrites; older days are kept so history can be diffed.
"""

import hashlib
import json
from collections.abc import Iterator
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlencode, urlsplit


def request_key(url: str, form: dict[str, str] | None = None) -> str:
    """Cache key: the URL, plus the form body for POSTs (the eval search is a POST)."""
    return url if not form else f"{url}#POST:{urlencode(sorted(form.items()))}"


@dataclass(frozen=True)
class StoredDoc:
    key: str
    url: str
    fetched_at: datetime
    status: int
    etag: str | None
    sha256: str
    body_path: Path

    def text(self) -> str:
        return self.body_path.read_bytes().decode("utf-8", errors="replace")


class RawStore:
    def __init__(self, root: Path) -> None:
        self.root = root

    def _dir(self, key: str) -> Path:
        host = urlsplit(key).hostname or "unknown"
        return self.root / host / hashlib.sha256(key.encode()).hexdigest()[:16]

    def save(
        self,
        key: str,
        url: str,
        body: bytes,
        status: int,
        etag: str | None = None,
        fetched_at: datetime | None = None,
    ) -> StoredDoc:
        at = fetched_at or datetime.now(UTC)
        d = self._dir(key)
        d.mkdir(parents=True, exist_ok=True)
        body_path = d / f"{at:%Y-%m-%d}.html"
        doc = StoredDoc(key, url, at, status, etag, hashlib.sha256(body).hexdigest(), body_path)
        # Write the body first: a sidecar always points at a complete body.
        body_path.write_bytes(body)
        meta = {**asdict(doc), "fetched_at": at.isoformat()}
        del meta["body_path"]
        body_path.with_suffix(".json").write_text(json.dumps(meta, indent=2))
        return doc

    def latest(self, key: str) -> StoredDoc | None:
        sidecars = sorted(self._dir(key).glob("*.json"))
        return _load(sidecars[-1]) if sidecars else None

    def iter_latest(self) -> Iterator[StoredDoc]:
        """Newest copy of every key in the store."""
        for d in sorted(p for host in self.root.glob("*") for p in host.glob("*") if p.is_dir()):
            sidecars = sorted(d.glob("*.json"))
            if sidecars:
                yield _load(sidecars[-1])


def _load(sidecar: Path) -> StoredDoc:
    m = json.loads(sidecar.read_text())
    return StoredDoc(
        key=m["key"],
        url=m["url"],
        fetched_at=datetime.fromisoformat(m["fetched_at"]),
        status=m["status"],
        etag=m["etag"],
        sha256=m["sha256"],
        body_path=sidecar.with_suffix(".html"),
    )
