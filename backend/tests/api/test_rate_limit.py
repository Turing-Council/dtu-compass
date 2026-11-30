"""Per-client tool rate limit (SEC-03, issue #74): keyed on the resolved client IP (ADR-006)."""

import json
from collections.abc import Iterator

import pytest
from catalogue.course_fixtures import FixedSnapshot, mcp_client
from fastapi.testclient import TestClient

from dtuca.api import clientip
from dtuca.api.app import create_app
from dtuca.tools import ratelimit

SECRET = "s" * 32
WEB = ("172.18.0.9", 50000)  # the web container calling the api
INFO = "/api/v1/get_dataset_info"  # cost 1


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    ratelimit.reset()
    yield
    ratelimit.reset()


@pytest.fixture
def limited(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("API_RATE_LIMIT_PER_MINUTE", "3")
    monkeypatch.setenv("INTERNAL_API_SECRET", SECRET)


def visitor(ip: str, secret: str | None = SECRET) -> dict[str, str]:
    return {"x-client-ip": ip} | ({"x-internal-auth": secret} if secret else {})


def test_off_when_unset(source: FixedSnapshot, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("API_RATE_LIMIT_PER_MINUTE", raising=False)
    client = TestClient(create_app(source), client=WEB)
    assert all(client.get(INFO).status_code == 200 for _ in range(50))


@pytest.mark.usefixtures("limited")
def test_two_web_visitors_get_separate_buckets(source: FixedSnapshot) -> None:
    client = TestClient(create_app(source), client=WEB)
    a, b = visitor("198.51.100.1"), visitor("198.51.100.2")
    assert [client.get(INFO, headers=a).status_code for _ in range(3)] == [200] * 3
    r = client.get(INFO, headers=a)
    assert r.status_code == 429 and r.json()["code"] == "rate_limited"
    assert int(r.headers["retry-after"]) == r.json()["retry_after_seconds"] >= 1
    assert r.headers["cache-control"] == "no-store"
    assert client.get(INFO, headers=b).status_code == 200  # another visitor: own bucket


@pytest.mark.usefixtures("limited")
@pytest.mark.parametrize("secret", [None, "w" * 32])
def test_a_forged_client_ip_is_ignored(source: FixedSnapshot, secret: str | None) -> None:
    """Without the shared secret every forged X-Client-IP counts against the connecting address."""
    client = TestClient(create_app(source), client=("203.0.113.7", 50000))
    codes = [
        client.get(INFO, headers=visitor(f"198.51.100.{n}", secret)).status_code for n in range(4)
    ]
    assert codes == [200, 200, 200, 429]
    assert TestClient(create_app(source), client=("203.0.113.8", 1)).get(INFO).status_code == 200


@pytest.mark.usefixtures("limited")
def test_allow_listed_addresses_are_never_limited(
    source: FixedSnapshot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FEEDBACK_ALLOWLIST_CIDRS", "192.0.2.0/24")
    client = TestClient(create_app(source), client=WEB)
    dtu = visitor("192.0.2.44")
    assert all(client.get(INFO, headers=dtu).status_code == 200 for _ in range(20))
    monkeypatch.setenv("API_RATE_ALLOWLIST_CIDRS", "10.0.0.0/8")  # the api's own list wins
    assert client.get(INFO, headers=dtu).status_code == 200  # 192.0.2.44 now has a fresh bucket
    assert [client.get(INFO, headers=dtu).status_code for _ in range(3)][-1] == 429


@pytest.mark.usefixtures("limited")
def test_calls_are_cost_weighted(source: FixedSnapshot) -> None:
    client = TestClient(create_app(source), client=WEB)
    a = visitor("198.51.100.1")
    semantic = {"query": "programming", "mode": "semantic"}  # may embed: cost 3
    assert client.get("/api/v1/search_courses", params=semantic, headers=a).status_code != 429
    assert client.get(INFO, headers=a).status_code == 429  # the bucket of 3 is spent
    b = visitor("198.51.100.2")
    cheap = {"query": "programming", "mode": "submit"}  # one word: no embedding, cost 1
    assert [
        client.get("/api/v1/search_courses", params=cheap, headers=b).status_code for _ in range(3)
    ] == [200] * 3


def test_bucket_refills_and_caps() -> None:
    env = {"API_RATE_LIMIT_PER_MINUTE": "60"}  # one unit a second
    ip = "198.51.100.9"
    assert ratelimit.retry_after(ip, 60, now=0.0, env=env) is None
    assert ratelimit.retry_after(ip, 3, now=0.0, env=env) == 3
    assert ratelimit.retry_after(ip, 3, now=3.0, env=env) is None  # refilled three units
    assert ratelimit.retry_after(ip, 500, now=100.0, env=env) is None  # capped at the bucket
    assert ratelimit.retry_after(None, 1, env=env) is None  # no address: nothing to key on


def test_startup_check() -> None:
    for bad in ("-1", "ten"):
        with pytest.raises(clientip.ConfigError, match="API_RATE_LIMIT_PER_MINUTE"):
            ratelimit.check_env({"API_RATE_LIMIT_PER_MINUTE": bad})
    with pytest.raises(clientip.ConfigError, match="API_RATE_ALLOWLIST_CIDRS"):
        ratelimit.check_env({"API_RATE_ALLOWLIST_CIDRS": "x"})
    ratelimit.check_env({})


async def test_mcp_gets_a_rate_limited_tool_error(
    source: FixedSnapshot, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("API_RATE_LIMIT_PER_MINUTE", "1")
    async with mcp_client(source) as c:
        assert not (await c.call_tool("get_dataset_info", {})).is_error
        r = await c.call_tool("get_dataset_info", {})
    assert r.is_error
    body = json.loads(r.content[0].text)  # type: ignore[union-attr]
    assert body["code"] == "rate_limited" and body["retry_after_seconds"] >= 1
