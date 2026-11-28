from fastapi.testclient import TestClient

from dtuca.api.app import app

client = TestClient(app)


def test_healthz() -> None:
    r = client.get("/healthz")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_readyz_not_ready_without_snapshot() -> None:
    r = client.get("/readyz")
    assert r.status_code == 503
    assert r.json() == {"ready": False, "release_id": None}
