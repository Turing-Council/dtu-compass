"""The caller's IP for rate limits (SEC-03).

Deployment (02-architecture §9.1): visitors reach Cloudflare, a tunnel brings the request to
Traefik, and Traefik forwards it to the api. The api's socket peer is therefore Traefik's address
on the Docker network, never Cloudflare's. ``TRUSTED_PROXY_CIDRS`` (comma-separated) must list the
network of that hop. Only from a peer inside it is the client address read from ``CF-Connecting-IP``
(the CDN's header), else the last entry of ``X-Forwarded-For`` (the one the trusted proxy added).
From any other peer both headers are ignored and the peer is the client. ``CDN_CIDRS`` is the old
name of the same setting. Unset, every client shares the proxy's address (``check_env`` warns).

The CIDR variables are parsed at startup (``check_env`` in the app lifespan), so a typo stops the
server with a message instead of failing every request.
"""

import ipaddress
import logging
import os
from collections.abc import Mapping
from functools import lru_cache
from typing import Any

log = logging.getLogger(__name__)

CDN_HEADER = "cf-connecting-ip"
FORWARDED_HEADER = "x-forwarded-for"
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


def check_env(env: Mapping[str, str] = os.environ) -> None:
    """Fail fast on a bad ``TRUSTED_PROXY_CIDRS``; warn when none is set."""
    if not cidrs_from_env(PROXY_VARS, env):
        log.warning(
            "TRUSTED_PROXY_CIDRS is not set: every client counts as the proxy's address, so "
            "per-IP limits are shared by all visitors. Set it to the reverse proxy's network."
        )
    elif not env.get(PROXY_VARS[0]):
        log.warning("CDN_CIDRS is deprecated: rename it to TRUSTED_PROXY_CIDRS")


def _valid(text: str) -> str | None:
    try:
        return str(ipaddress.ip_address(text.strip()))
    except ValueError:
        return None


def client_ip(request: Any, env: Mapping[str, str] = os.environ) -> str | None:
    peer: str | None = request.client.host if request.client else None
    if not peer or not in_cidrs(peer, cidrs_from_env(PROXY_VARS, env)):
        return peer
    headers = request.headers
    forwarded = headers.get(FORWARDED_HEADER, "").rpartition(",")[2]
    return _valid(headers.get(CDN_HEADER, "")) or _valid(forwarded) or peer
