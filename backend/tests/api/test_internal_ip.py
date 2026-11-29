"""INTERNAL_PEER_CIDRS and the startup check of INTERNAL_API_SECRET (ADR-006)."""

from types import SimpleNamespace

import pytest

from dtuca.api import clientip

SECRET = "s" * 32
OK = {"x-client-ip": "198.51.100.20", "x-internal-auth": SECRET}


def req(peer: str | None, **headers: str) -> SimpleNamespace:
    return SimpleNamespace(client=SimpleNamespace(host=peer) if peer else None, headers=headers)


def test_internal_peer_cidrs_also_binds_the_peer() -> None:
    env = {"INTERNAL_API_SECRET": SECRET, "INTERNAL_PEER_CIDRS": "172.18.0.0/16"}
    assert clientip.client_ip(req("172.18.0.9", **OK), env) == "198.51.100.20"
    assert clientip.client_ip(req("203.0.113.7", **OK), env) == "203.0.113.7"  # wrong peer
    assert clientip.client_ip(req(None, **OK), env) is None
    no_peers = {"INTERNAL_API_SECRET": SECRET}
    assert clientip.client_ip(req("203.0.113.7", **OK), no_peers) == "198.51.100.20"


def test_startup_check_rejects_a_short_secret_and_logs_the_mode(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with pytest.raises(clientip.ConfigError, match="INTERNAL_API_SECRET is too short"):
        clientip.check_env({"INTERNAL_API_SECRET": "  short  "})
    with pytest.raises(clientip.ConfigError, match="INTERNAL_PEER_CIDRS"):
        clientip.check_env({"INTERNAL_PEER_CIDRS": "nope"})
    long = "k" * 40
    with caplog.at_level("INFO"):
        clientip.check_env({"INTERNAL_API_SECRET": f" {long} "})
        clientip.check_env({})
    assert "are trusted" in caplog.text and "is not set" in caplog.text
    assert long not in caplog.text


def test_warns_once_when_a_proxied_request_comes_from_outside_the_proxy_cidrs(
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A forgotten subnet pin (infra/dokploy) shows up in the logs, not only as shared limits."""
    monkeypatch.setattr(clientip, "_warned_untrusted_proxy", False)
    env = {"TRUSTED_PROXY_CIDRS": "10.213.0.0/24"}
    cf = {"cf-connecting-ip": "198.51.100.1"}
    with caplog.at_level("WARNING"):
        assert clientip.client_ip(req("10.213.0.2", **cf), env) == "198.51.100.1"
        assert clientip.client_ip(req("172.18.0.2"), env) == "172.18.0.2"  # not proxied
        assert "TRUSTED_PROXY_CIDRS" not in caplog.text
        assert clientip.client_ip(req("172.18.0.2", **cf), env) == "172.18.0.2"
        clientip.client_ip(req("172.18.0.3", **cf), env)
    assert caplog.text.count("TRUSTED_PROXY_CIDRS") == 1 and "172.18.0.2" in caplog.text
