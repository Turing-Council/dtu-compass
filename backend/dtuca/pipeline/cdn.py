"""Purge the CDN tag ``release`` after publish or rollback (02-architecture §4.6, PERF-03).

Cloudflare caches course pages and catalogue GETs for up to 5 minutes (1 hour backstop) under
the tag ``release``. After the live pointer moves, wait until the api reports the new release id,
then purge the tag, so the next request caches the new release and not the old one.

Inert unless ``CLOUDFLARE_PURGE_TOKEN``, ``CLOUDFLARE_ZONE_ID`` and ``API_READYZ_URL`` are all
set. It never raises: a failed wait or purge is logged and the publish or rollback still
succeeds (the 5 minute ``s-maxage`` is the backstop). The token is never logged.
"""

import logging
import os
import time
from collections.abc import Callable

import httpx

log = logging.getLogger(__name__)

NEEDED_OK = 4  # consecutive /readyz answers with the new id (random worker each time)
TIMEOUT_S = 120.0  # the api snapshots poll the database about every 30 s
POLL_S = 2.0


def _wait_for_release(
    client: httpx.Client, url: str, release_id: int, sleep: Callable[[float], None]
) -> bool:
    ok, deadline = 0, time.monotonic() + TIMEOUT_S
    while time.monotonic() < deadline:
        try:
            # Connection: close, so each answer comes from a randomly chosen uvicorn worker and
            # not always from the one a kept-alive connection is pinned to.
            r = client.get(url, headers={"Connection": "close"}, timeout=5)
            seen = r.json().get("release_id") if r.status_code == 200 else None
        except httpx.HTTPError, ValueError:
            seen = None
        ok = ok + 1 if seen == release_id else 0
        if ok >= NEEDED_OK:
            return True
        sleep(POLL_S)
    return False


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
            if not _wait_for_release(c, readyz, release_id, sleep):
                log.warning(
                    "api did not report release %s within %ss; purging anyway",
                    release_id,
                    TIMEOUT_S,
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
