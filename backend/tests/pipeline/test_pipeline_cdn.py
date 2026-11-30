"""CDN purge after publish/rollback (02-architecture §4.6): readiness wait, purge, never fails."""

import json
import logging
import time

import httpx
import pytest

from dtuca.pipeline import cdn

READYZ = "http://compass-api-internal:8000/readyz"


def _nap(_: float) -> None:
    time.sleep(0.01)


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CLOUDFLARE_PURGE_TOKEN", "sekret-token")
    monkeypatch.setenv("CLOUDFLARE_ZONE_ID", "zone123")
    monkeypatch.setenv("API_READYZ_URL", READYZ)


def _client(
    seen_ids: list[int | None], purge: httpx.Response | None = None
) -> tuple[httpx.Client, list[httpx.Request]]:
    """readyz answers walk through ``seen_ids`` (then repeat the last); the purge gets ``purge``."""
    calls: list[httpx.Request] = []
    answers = iter(seen_ids)
    last: list[int | None] = [None]

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.method == "GET":
            last[0] = next(answers, last[0])
            return httpx.Response(200, json={"ready": True, "release_id": last[0]})
        return purge or httpx.Response(200, json={"success": True})

    return httpx.Client(transport=httpx.MockTransport(handler)), calls


def test_inert_without_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CLOUDFLARE_PURGE_TOKEN", raising=False)
    client, calls = _client([5])
    cdn.purge_release_tag(5, client=client, sleep=lambda _: None)
    assert calls == []


def test_waits_for_four_consecutive_new_ids_then_purges(configured: None) -> None:
    client, calls = _client([4, 5, 4, 5, 5, 5, 5])  # the lone 4 resets the streak
    cdn.purge_release_tag(5, client=client, sleep=lambda _: None)
    assert len([c for c in calls if c.method == "GET"]) == 7
    post = calls[-1]
    assert post.method == "POST"
    assert str(post.url) == "https://api.cloudflare.com/client/v4/zones/zone123/purge_cache"
    assert json.loads(post.content) == {"tags": ["release"]}
    assert post.headers["authorization"] == "Bearer sekret-token"


def test_timeout_still_purges_and_warns(
    configured: None, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(cdn, "TIMEOUT_S", 0.05)
    client, calls = _client([4])  # never the new id
    with caplog.at_level(logging.WARNING, logger=cdn.log.name):
        cdn.purge_release_tag(5, client=client, sleep=_nap)
    assert calls[-1].method == "POST"
    assert "did not report release 5" in caplog.text


def test_a_failed_purge_is_logged_not_raised_and_hides_the_token(
    configured: None, caplog: pytest.LogCaptureFixture
) -> None:
    client, _ = _client([5] * 4, purge=httpx.Response(403, json={"success": False}))
    with caplog.at_level(logging.INFO, logger=cdn.log.name):
        cdn.purge_release_tag(5, client=client, sleep=lambda _: None)  # must not raise
    assert "CDN purge failed" in caplog.text
    assert "sekret-token" not in caplog.text


def test_unreachable_api_does_not_raise(configured: None, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cdn, "TIMEOUT_S", 0.05)

    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    client = httpx.Client(transport=httpx.MockTransport(boom))
    cdn.purge_release_tag(5, client=client, sleep=_nap)
