"""Per-client limit on tool calls (SEC-03), checked in ``registry.invoke`` so REST, MCP and the
calls behind ``/v1/tools`` all share it (AGT-05).

Off unless ``API_RATE_LIMIT_PER_MINUTE`` is a positive number: then each client address (the
``ToolCtx.client_ip`` of ADR-006; IPv6 per /64) has a token bucket of that many cost units that
refills over a minute, and a call spends ``ToolDef.cost_for(input)`` units (a cached-style lookup 1,
free-text ``recommend_courses`` 3+). DTU egress ranges (``API_RATE_ALLOWLIST_CIDRS``, else
``FEEDBACK_ALLOWLIST_CIDRS``) are never limited. Turn it on only once the client IP is resolved per
visitor (``TRUSTED_PROXY_CIDRS`` and ``INTERNAL_API_SECRET``): otherwise every visitor shares the
proxy's or the web's bucket. See docs/runbook.md.
"""

import logging
import math
import os
import threading
import time
from collections import OrderedDict
from collections.abc import Mapping

from dtuca.api.clientip import ConfigError, bucket, cidrs_from_env, in_cidrs

log = logging.getLogger(__name__)

LIMIT_VAR = "API_RATE_LIMIT_PER_MINUTE"
ALLOW_VARS = ("API_RATE_ALLOWLIST_CIDRS", "FEEDBACK_ALLOWLIST_CIDRS")
_MAX_TRACKED = 10_000  # buckets kept; the least recently used go first

# shortcut: per-process counts, so each api worker/replica allows the limit on its own; upgrade
# to a shared store (Postgres or Redis) when replicas x workers make that too loose.
_buckets: OrderedDict[str, tuple[float, float]] = OrderedDict()  # key -> (tokens, last seen)
_lock = threading.Lock()


def reset() -> None:
    with _lock:
        _buckets.clear()


def _per_minute(env: Mapping[str, str]) -> int:
    try:
        n = int(env.get(LIMIT_VAR, "").strip() or "0")
    except ValueError:
        n = -1
    if n < 0:
        raise ConfigError(f"{LIMIT_VAR} must be a whole number, 0 (off) or more")
    return n


def check_env(env: Mapping[str, str] = os.environ) -> None:
    """Startup check: a bad value stops the server; logs whether the limit is on."""
    cidrs_from_env(ALLOW_VARS, env)
    if n := _per_minute(env):
        log.info("per-client tool rate limit on: %d cost units a minute", n)
    else:
        log.info("per-client tool rate limit off (%s unset or 0)", LIMIT_VAR)


def retry_after(
    ip: str | None, cost: int, now: float | None = None, env: Mapping[str, str] = os.environ
) -> int | None:
    """Seconds until ``ip`` may make this call; ``None`` when it is allowed (and counted)."""
    per_minute = _per_minute(env)
    if not per_minute or ip is None or in_cidrs(ip, cidrs_from_env(ALLOW_VARS, env)):
        return None
    cost = min(cost, per_minute)  # a call dearer than the whole bucket still gets through once
    rate = per_minute / 60.0
    t = time.monotonic() if now is None else now
    key = bucket(ip)
    with _lock:
        tokens, last = _buckets.pop(key, (float(per_minute), t))
        tokens = min(float(per_minute), tokens + (t - last) * rate)
        wait = None if tokens >= cost else math.ceil((cost - tokens) / rate)
        _buckets[key] = (tokens if wait else tokens - cost, t)
        while len(_buckets) > _MAX_TRACKED:
            _buckets.popitem(last=False)
    return wait
