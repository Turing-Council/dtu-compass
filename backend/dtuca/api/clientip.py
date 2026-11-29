"""The caller's IP for rate limits (SEC-03): the CDN's header, trusted only from the CDN's ranges.

``CDN_CIDRS`` (comma-separated, e.g. Cloudflare's published ranges) lists the proxies whose
``CF-Connecting-IP`` header is believed; from anyone else the header is ignored and the socket
peer is used. Without ``CDN_CIDRS`` the peer is always used (no spoofable header).
"""

import ipaddress
import os
from collections.abc import Mapping
from functools import lru_cache
from typing import Any

CDN_HEADER = "cf-connecting-ip"


Network = ipaddress.IPv4Network | ipaddress.IPv6Network


@lru_cache(maxsize=8)
def parse_cidrs(text: str) -> tuple[Network, ...]:
    """``"10.0.0.0/8, 2001:db8::/32"`` -> networks; a bad entry raises ``ValueError``."""
    return tuple(
        ipaddress.ip_network(t.strip(), strict=False) for t in text.split(",") if t.strip()
    )


def in_cidrs(ip: str, cidrs: tuple[Network, ...]) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(addr in n for n in cidrs if n.version == addr.version)


def client_ip(request: Any, env: Mapping[str, str] = os.environ) -> str | None:
    peer: str | None = request.client.host if request.client else None
    forwarded = request.headers.get(CDN_HEADER, "").strip()
    if peer and forwarded and in_cidrs(peer, parse_cidrs(env.get("CDN_CIDRS", ""))):
        try:
            return str(ipaddress.ip_address(forwarded))
        except ValueError:
            return peer
    return peer
