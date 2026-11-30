"""The caller's IP for rate limits (SEC-03).

Deployment (02-architecture §9.1): visitors reach Cloudflare, a tunnel brings the request to
Traefik, and Traefik forwards it to the api. The api's socket peer is therefore Traefik's address
on the Docker network, never Cloudflare's. ``TRUSTED_PROXY_CIDRS`` (comma-separated) must list the
network of that hop. Only from a peer inside it is the client address read from ``CF-Connecting-IP``
(the CDN's header), else the last entry of ``X-Forwarded-For`` (the one the trusted proxy added).
From any other peer both headers are ignored and the peer is the client. ``CDN_CIDRS`` is the old
name of the same setting. Unset, every client shares the proxy's address (``check_env`` warns).

Calls the web server makes for a browser request (server functions, SSR) reach the api directly, so
the peer is the web container. The web adds ``X-Client-IP`` (the visitor's address) and
``X-Internal-Auth``; when that equals ``INTERNAL_API_SECRET`` (constant-time compare) the api
believes ``X-Client-IP`` (issue #74). Without the env var, or on a mismatch, both headers are
ignored. The secret is never logged. ``INTERNAL_PEER_CIDRS`` (optional) additionally requires the
peer to be inside it. See ADR-006.

The CIDR variables are parsed at startup (``check_env`` in the app lifespan), so a typo stops the
server with a message instead of failing every request.
"""

import hmac
import ipaddress
import logging
import os
from collections.abc import Mapping
from functools import lru_cache
from typing import Any

log = logging.getLogger(__name__)

CDN_HEADER = "cf-connecting-ip"
FORWARDED_HEADER = "x-forwarded-for"
CLIENT_IP_HEADER = "x-client-ip"  # set by the web server, believed only with the shared secret
INTERNAL_AUTH_HEADER = "x-internal-auth"
SECRET_VAR = "INTERNAL_API_SECRET"  # noqa: S105 (the variable's name, not a secret)
PEER_VAR = "INTERNAL_PEER_CIDRS"  # optional: with the secret, the peer must be inside these too
MIN_SECRET_LEN = 32
PROXY_VARS = ("TRUSTED_PROXY_CIDRS", "CDN_CIDRS")  # the second is the deprecated name

Network = ipaddress.IPv4Network | ipaddress.IPv6Network


class ConfigError(RuntimeError):
    """A bad environment value; raised at startup."""


@lru_cache(maxsize=16)
def parse_cidrs(text: str) -> tuple[Network, ...]:
    """``"10.0.0.0/8, 2001:db8::/32"`` -> networks; a bad entry raises ``ValueError``."""
    return tuple(
        ipaddress.ip_network(t.strip(), strict=False) for t in text.split(",") if t.strip()
    )


def cidrs_from_env(
    names: tuple[str, ...], env: Mapping[str, str] = os.environ
) -> tuple[Network, ...]:
    """Networks of the first of ``names`` that is set; ``ConfigError`` naming the variable."""
    for name in names:
        if text := env.get(name, "").strip():
            try:
                return parse_cidrs(text)
            except ValueError as e:
                raise ConfigError(f"{name} is not a comma-separated list of CIDRs: {e}") from e
    return ()


def in_cidrs(ip: str, cidrs: tuple[Network, ...]) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(addr in n for n in cidrs if n.version == addr.version)


def bucket(ip: str | None) -> str:
    """The address a limit is counted for: an IPv6 /64 (one subscriber holds the whole range),
    an IPv4 address as is, ``unknown`` when there is none."""
    try:
        addr = ipaddress.ip_address(ip or "")
    except ValueError:
        return "unknown"
    if isinstance(addr, ipaddress.IPv6Address):
        if addr.ipv4_mapped:
            return str(addr.ipv4_mapped)
        return str(ipaddress.ip_network(f"{addr}/64", strict=False))
    return str(addr)


def check_env(env: Mapping[str, str] = os.environ) -> None:
    """Fail fast on a bad ``TRUSTED_PROXY_CIDRS``; warn when none is set."""
    if not cidrs_from_env(PROXY_VARS, env):
        log.warning(
            "TRUSTED_PROXY_CIDRS is not set: every client counts as the proxy's address, so "
            "per-IP limits are shared by all visitors. Set it to the reverse proxy's network."
        )
    elif not env.get(PROXY_VARS[0]):
        log.warning("CDN_CIDRS is deprecated: rename it to TRUSTED_PROXY_CIDRS")
    cidrs_from_env((PEER_VAR,), env)  # a bad INTERNAL_PEER_CIDRS stops startup too
    if secret := env.get(SECRET_VAR, "").strip():
        if len(secret) < MIN_SECRET_LEN:
            raise ConfigError(
                f"{SECRET_VAR} is too short ({len(secret)} chars): use at least {MIN_SECRET_LEN}, "
                "e.g. `openssl rand -hex 32`"
            )
        log.info("web-forwarded client IPs (X-Client-IP) are trusted: shared secret configured")
    else:
        log.info("no shared secret configured: X-Client-IP from the web is ignored")


def _valid(text: str) -> str | None:
    try:
        return str(ipaddress.ip_address(text.strip()))
    except ValueError:
        return None


_warned_untrusted_proxy = False


def _warn_untrusted_proxy(peer: str) -> None:
    """Once per process: a request carrying CF-Connecting-IP came from a peer outside
    ``TRUSTED_PROXY_CIDRS``. Usually the proxy's network isn't the configured subnet (e.g. the
    Dokploy edge network was created without its pinned subnet), so every visitor shares one IP."""
    global _warned_untrusted_proxy
    if not _warned_untrusted_proxy:
        _warned_untrusted_proxy = True
        log.warning(
            "a request with CF-Connecting-IP came from %s, outside TRUSTED_PROXY_CIDRS: the header "
            "is ignored. If that peer is the reverse proxy, fix its network or the setting.",
            peer,
        )


def client_ip(request: Any, env: Mapping[str, str] = os.environ) -> str | None:
    peer: str | None = request.client.host if request.client else None
    headers = request.headers
    secret = env.get(SECRET_VAR, "").strip()
    given = headers.get(INTERNAL_AUTH_HEADER, "").strip().encode()
    if secret and hmac.compare_digest(given, secret.encode()):
        peers = cidrs_from_env(
            (PEER_VAR,), env
        )  # optional: the caller must also be a known address
        if not peers or (peer and in_cidrs(peer, peers)):
            if ip := _valid(headers.get(CLIENT_IP_HEADER, "")):
                return ip
    proxies = cidrs_from_env(PROXY_VARS, env)
    if not peer or not in_cidrs(peer, proxies):
        if proxies and peer and headers.get(CDN_HEADER):
            _warn_untrusted_proxy(peer)
        return peer
    forwarded = headers.get(FORWARDED_HEADER, "").rpartition(",")[2]
    return _valid(headers.get(CDN_HEADER, "")) or _valid(forwarded) or peer
