"""Purge the CDN tag ``release`` after publish or rollback (02-architecture §4.6, PERF-03).

Cloudflare caches course pages and catalogue GETs for up to 5 minutes (1 hour backstop) under
the tag ``release``. After the live pointer moves, wait until the api reports the new release id,
then purge the tag, so the next request caches the new release and not the old one.

Inert unless ``CLOUDFLARE_PURGE_TOKEN``, ``CLOUDFLARE_ZONE_ID`` and ``API_READYZ_URL`` are all
set. It never raises: a failed wait or purge is logged and the publish or rollback still
succeeds (the 5 minute ``s-maxage`` is the backstop). The token is never logged.
"""

import logging
import math
import os
import time
from collections.abc import Callable

import httpx

from dtuca.catalogue.snapshot import POLL_SECONDS

log = logging.getLogger(__name__)

# Each api worker (API_WORKERS) swaps its snapshot on its own POLL_SECONDS timer and /readyz hits a
# random one, so the new id must be the only answer for longer than one timer period (plus slack).
POLL_S = 2.0
NEEDED_OK = math.ceil((POLL_SECONDS + 10) / POLL_S)  # consecutive polls with the new id
TIMEOUT_S = 120.0


def _wait_for_release(
    client: httpx.Client, url: str, release_id: int, sleep: Callable[[float], None]
) -> tuple[bool, object]:
    """``(steady, last_seen_id)``; equality is the test, so a rollback (smaller id) works too."""
    ok, seen, deadline = 0, None, time.monotonic() + TIMEOUT_S
    while time.monotonic() < deadline:
        try:
            # Connection: close, so each answer comes from a randomly chosen uvicorn worker and
            # not always from the one a kept-alive connection is pinned to.
            r = client.get(url, headers={"Connection": "close"}, timeout=5)
            seen = r.json().get("release_id") if r.status_code == 200 else None
        except httpx.HTTPError, ValueError, AttributeError:  # AttributeError: body not an object
            seen = None
        ok = ok + 1 if seen == release_id else 0
        if ok >= NEEDED_OK:
            return True, seen
        sleep(POLL_S)
    return False, seen


def purge_release_tag(
    release_id: int,
    *,
    client: httpx.Client | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    token = os.environ.get("CLOUDFLARE_PURGE_TOKEN")
    zone = os.environ.get("CLOUDFLARE_ZONE_ID")
    readyz = os.environ.get("API_READYZ_URL")
    if not (token and zone and readyz):
        log.info(
            "CDN purge skipped: CLOUDFLARE_PURGE_TOKEN, CLOUDFLARE_ZONE_ID or API_READYZ_URL unset"
        )
        return
    try:
        with client or httpx.Client() as c:
            steady, seen = _wait_for_release(c, readyz, release_id, sleep)
            if not steady:
                log.warning(
                    "api did not steadily report release %s within %ss (last answer: %s); "
                    "purging anyway",
                    release_id,
                    TIMEOUT_S,
                    seen,
                )
            r = c.post(
                f"https://api.cloudflare.com/client/v4/zones/{zone}/purge_cache",
                headers={"Authorization": f"Bearer {token}"},
                json={"tags": ["release"]},
                timeout=30,
            )
            r.raise_for_status()
            if not r.json().get("success"):
                raise ValueError("Cloudflare answered success=false")
        log.info("purged CDN tag 'release' for release %s", release_id)
    except Exception as e:  # a purge problem must never fail a publish
        log.warning("CDN purge failed (pages refresh within s-maxage): %s: %s", type(e).__name__, e)
