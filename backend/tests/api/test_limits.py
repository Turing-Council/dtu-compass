"""REST body cap (413) and the client address behind the proxy (no database needed)."""

from collections.abc import Iterator
from types import SimpleNamespace

import pytest
from catalogue.course_fixtures import FixedSnapshot
from fastapi.testclient import TestClient

from dtuca.api import clientip
from dtuca.api.app import create_app
from dtuca.api.limits import MAX_BODY_BYTES

PLAN: dict[str, object] = {"plan_json": {"items": []}}


@pytest.fixture
def client(source: FixedSnapshot) -> TestClient:
    return TestClient(create_app(source))


def test_a_declared_oversize_body_is_refused_with_json(client: TestClient) -> None:
    big = {"plan_json": {"description": "x" * (MAX_BODY_BYTES + 1), "items": []}}
    r = client.post("/api/v1/validate_plan", json=big)
    assert r.status_code == 413 and r.headers["cache-control"] == "no-store"
    assert r.json()["code"] == "request_too_large" and r.json()["fix"]


def test_a_chunked_body_is_cut_off_at_the_cap(client: TestClient) -> None:
    def chunks() -> Iterator[bytes]:
        for _ in range(MAX_BODY_BYTES // 1024 + 8):  # no Content-Length: counted as it arrives
            yield b" " * 1024

    r = client.post("/api/v1/validate_plan", content=chunks(), headers={"x-a": "b"})
    assert r.status_code == 413 and r.json()["code"] == "request_too_large"


def test_normal_requests_and_other_paths_are_untouched(client: TestClient) -> None:
    assert client.post("/api/v1/validate_plan", json=PLAN).status_code == 200
    near = {"plan_json": {"description": "x" * 2000, "items": []}}
    assert client.post("/api/v1/validate_plan", json=near).status_code == 200
    assert client.get("/healthz").status_code == 200
    assert client.get("/api/v1/get_dataset_info").status_code == 200


def req(peer: str | None, **headers: str) -> SimpleNamespace:
    return SimpleNamespace(client=SimpleNamespace(host=peer) if peer else None, headers=headers)


def test_headers_are_believed_only_from_the_trusted_proxy() -> None:
    env = {"TRUSTED_PROXY_CIDRS": "172.18.0.0/16"}
    proxy, other = "172.18.0.5", "203.0.113.7"
    cf = {"cf-connecting-ip": "198.51.100.9"}
    assert clientip.client_ip(req(proxy, **cf), env) == "198.51.100.9"
    assert clientip.client_ip(req(other, **cf), env) == other  # spoofed from outside: ignored
    assert clientip.client_ip(req(proxy), env) == proxy  # no header
    assert clientip.client_ip(req(proxy, **{"cf-connecting-ip": "junk"}), env) == proxy
    xff = {"x-forwarded-for": "6.6.6.6, 198.51.100.10"}  # the client-supplied part is not trusted
    assert clientip.client_ip(req(proxy, **xff), env) == "198.51.100.10"
    assert clientip.client_ip(req(proxy, **cf, **xff), env) == "198.51.100.9"  # CF header first
    assert clientip.client_ip(req(None, **cf), env) is None
    assert clientip.client_ip(req(proxy, **cf), {}) == proxy  # nothing trusted: the peer


def test_the_old_cdn_cidrs_name_still_works_but_the_new_one_wins() -> None:
    cf = {"cf-connecting-ip": "198.51.100.9"}
    assert clientip.client_ip(req("10.0.0.2", **cf), {"CDN_CIDRS": "10.0.0.0/8"}) == "198.51.100.9"
    both = {"CDN_CIDRS": "10.0.0.0/8", "TRUSTED_PROXY_CIDRS": "192.0.2.0/24"}
    assert clientip.client_ip(req("10.0.0.2", **cf), both) == "10.0.0.2"


def test_startup_check_names_the_bad_variable_and_warns_when_unset(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with pytest.raises(clientip.ConfigError, match="TRUSTED_PROXY_CIDRS"):
        clientip.check_env({"TRUSTED_PROXY_CIDRS": "10.0.0.0/8,x"})
    with caplog.at_level("WARNING"):
        clientip.check_env({})
        clientip.check_env({"CDN_CIDRS": "10.0.0.0/8"})
    assert "TRUSTED_PROXY_CIDRS is not set" in caplog.text and "deprecated" in caplog.text


def test_web_forwarded_ip_needs_the_shared_secret() -> None:
    web = "172.18.0.9"  # the web container: not a trusted proxy
    ok = {"x-client-ip": "198.51.100.20", "x-internal-auth": "s3cret"}
    env = {"INTERNAL_API_SECRET": "s3cret"}
    assert clientip.client_ip(req(web, **ok), env) == "198.51.100.20"
    assert clientip.client_ip(req(web, **{**ok, "x-internal-auth": "wrong"}), env) == web
    assert clientip.client_ip(req(web, **{"x-client-ip": ok["x-client-ip"]}), env) == web  # forged
    assert clientip.client_ip(req(web, **ok), {}) == web  # feature off: not configured
    assert clientip.client_ip(req(web, **ok), {"INTERNAL_API_SECRET": ""}) == web
    assert clientip.client_ip(req(web, **{**ok, "x-client-ip": "junk"}), env) == web
