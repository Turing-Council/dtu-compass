import json
import os
from datetime import UTC, datetime
from pathlib import Path

import pytest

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


@pytest.mark.parametrize(
    "key",
    [
        "https://evaluering.dtu.dk@evil.example/kursus/1/2",
        "https://evaluering.dtu.dk@../kursus/1/2",
        "https://../kursus/1/2",
        "https://evaluering.dtu.dkhttps/kursus/1/2",
        "http://kurser.dtu.dk/x",
        "https://example.org/x",
        "kursus/1/2",
    ],
)
def test_keys_outside_the_dtu_hosts_are_refused(tmp_path: Path, key: str) -> None:
    store = RawStore(tmp_path / "store")
    with pytest.raises(ValueError, match="refusing"):
        store.save(key, key, b"x", 200)
    with pytest.raises(ValueError, match="refusing"):
        store.latest(key)
    assert not (tmp_path / "store").exists() and list(tmp_path.iterdir()) == []


def test_writes_are_atomic_and_leave_no_temp_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = RawStore(tmp_path)
    key = "https://kurser.dtu.dk/course/2026-2027/02105"
    when = datetime(2026, 1, 1, tzinfo=UTC)
    doc = store.save(key, key, b"complete", 200, fetched_at=when)
    assert sorted(p.name for p in doc.body_path.parent.iterdir()) == [
        "2026-01-01.html",
        "2026-01-01.json",
    ]

    def boom(src: object, dst: object) -> None:
        raise OSError("killed mid-write")

    monkeypatch.setattr(os, "replace", boom)
    with pytest.raises(OSError, match="killed"):
        store.save(key, key, b"truncated!", 200, fetched_at=when)  # same day: overwrite attempt
    monkeypatch.undo()
    latest = store.latest(key)
    assert latest is not None and latest.text() == "complete"  # old body + sidecar intact
    assert [p.name for p in doc.body_path.parent.iterdir() if p.name.startswith(".tmp")] == []
