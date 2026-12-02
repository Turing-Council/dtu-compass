"""Sentry errors and tracing (OPS-03), off without ``SENTRY_DSN``. PRIV-02, FDB-04, ADR-009.

Call ``init()`` before ``create_app()`` so the FastAPI integration sees the app being built."""

import logging
import os
import re
from collections.abc import Mapping
from typing import Any

import sentry_sdk

from dtuca.api.clientip import ConfigError

log = logging.getLogger(__name__)

# Terms matched against header and query-parameter names (the SDK's own denylist covers secrets).
_IP = ["forwarded", "-ip", "remote-", "via", "-user"]
# Plan links, share slugs and webhook tokens: secrets inside URLs and messages (FDB-04).
_SECRETS = re.compile(r"((?:#|%23)v1\.)[\w-]+|(/s/)(?!\[)[^/?#\"\s]+|(/api/webhooks/)[^?#\"\s]+")
# Query values (names stay) can hold free text; matches a bare query string or a URL's.
_QUERY = re.compile(r"(^|[?&])([^=&?#\s]+=)[^&#\s]*")
INTERNAL_ORIGINS = r"^https?://(?:localhost|127\.0\.0\.1|\[::1\]|[^./:?#]+)(?::\d+)?(?:[/?#]|$)"
_QUERY_KEYS = {"query_string", "http.query", "url.full", "url", "http.url"}


def scrub(value: Any) -> Any:
    """Redact every string in an event or span."""
    if isinstance(value, str):
        return _SECRETS.sub(lambda m: next(g for g in m.groups() if g) + "[redacted]", value)
    if isinstance(value, dict):
        return {k: _query(k, scrub(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [scrub(v) for v in value]
    return value


def _query(key: str, value: Any) -> Any:
    if key in _QUERY_KEYS:
        if isinstance(value, str):
            return _QUERY.sub(r"\1\2[Filtered]", value)
        if isinstance(value, dict):  # span attributes are {"value": ..., "type": ...}
            return {k: _query(key, v) if k == "value" else v for k, v in value.items()}
    return value


def options(env: Mapping[str, str] = os.environ) -> dict[str, Any] | None:
    """``sentry_sdk.init`` arguments, or None without a DSN (Sentry stays off)."""
    dsn = env.get("SENTRY_DSN", "").strip()
    if not dsn:
        return None
    raw = env.get("SENTRY_TRACES_SAMPLE_RATE", "").strip() or "0.01"
    try:
        rate = float(raw)
    except ValueError:
        rate = -1.0
    if not 0 <= rate <= 1:
        raise ConfigError("SENTRY_TRACES_SAMPLE_RATE must be a number from 0 to 1")
    return dict(
        dsn=dsn,
        environment=env.get("SENTRY_ENVIRONMENT") or None,
        release=env.get("SENTRY_RELEASE") or None,
        traces_sample_rate=rate,
        ignore_spans=[re.compile(r".*/(?:healthz|readyz)$")],  # end-anchored: a plain string fails
        # Trace headers only to our own services (loopback, Docker names without a dot), never to
        # the LLM provider, Discord or Cloudflare.
        trace_propagation_targets=[INTERNAL_ORIGINS],
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_bodies": [],
            "http_headers": {"request": {"mode": "denylist", "terms": _IP}},
            "url_query_params": {"mode": "denylist", "terms": _IP},
            "mcp": {"inputs": False, "outputs": False},
            "gen_ai": {"inputs": False, "outputs": False},
            "stack_frame_variables": False,
        },
        before_send=lambda e, h: scrub(e),
        before_send_span=lambda s, h: scrub(s),
    )


def init() -> None:
    if (opts := options()) is None:
        return
    sentry_sdk.init(**opts)
    log.info("Sentry on (environment %s)", opts["environment"] or "production")
