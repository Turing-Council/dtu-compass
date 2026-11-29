import json
from datetime import UTC, datetime
from pathlib import Path

from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.fetch.store import request_key


def test_save_latest_and_history(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    url = "https://kurser.dtu.dk/course/2026-2027/02105"
    assert store.latest(url) is None
    store.save(url, url, b"one", 200, fetched_at=datetime(2026, 1, 1, tzinfo=UTC))
    doc = store.save(url, url, b"two", 200, etag="e", fetched_at=datetime(2026, 2, 1, tzinfo=UTC))
    latest = store.latest(url)
    assert latest == doc and latest.text() == "two" and latest.etag == "e"
    assert (tmp_path / "kurser.dtu.dk").is_dir()
    sidecar = json.loads(doc.body_path.with_suffix(".json").read_text())
    assert sidecar["url"] == url and sidecar["status"] == 200 and len(sidecar["sha256"]) == 64
    assert [d.text() for d in store.iter_latest()] == ["two"]  # only the newest copy per key


def test_post_requests_with_different_bodies_do_not_collide(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    url = "https://evaluering.dtu.dk/CourseSearch"
    a, b = request_key(url, {"courseNumber": "02105"}), request_key(url, {"courseNumber": "02002"})
    store.save(a, url, b"A", 200)
    store.save(b, url, b"B", 200)
    assert store.latest(a) is not None and store.latest(a).text() == "A"  # type: ignore[union-attr]
    assert store.latest(b) is not None and store.latest(b).text() == "B"  # type: ignore[union-attr]
    assert sorted(d.text() for d in store.iter_latest()) == ["A", "B"]
