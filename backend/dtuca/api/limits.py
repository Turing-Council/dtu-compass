"""Request body cap for the REST tools (SEC-03: 64 KB, as on ``/mcp/public``).

A pure ASGI middleware, so the body is counted as it streams in and nothing over the cap is read
into memory: a declared ``Content-Length`` over the cap is refused at once, and a chunked body is
cut off when it passes the cap. Both answer 413 with the usual ``{code, message, fix}`` JSON.
"""

import json
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

MAX_BODY_BYTES = 64 * 1024
_BODY = json.dumps(
    {
        "code": "request_too_large",
        "message": f"The request body is over {MAX_BODY_BYTES // 1024} KB.",
        "fix": "Send less: a plan has at most 100 items, and a note at most 4 KB.",
    }
).encode()


class _TooLarge(Exception):
    pass


class BodyLimit:
    def __init__(self, app: ASGIApp, max_bytes: int = MAX_BODY_BYTES) -> None:
        self.app, self.max_bytes = app, max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > self.max_bytes:
            await self._refuse(send)
            return
        seen = 0
        cut = False

        async def counted() -> Message:
            nonlocal seen, cut
            msg = await receive()
            seen += len(msg.get("body", b"")) if msg["type"] == "http.request" else 0
            if seen > self.max_bytes:
                cut = True
                raise _TooLarge
            return msg

        async def quiet(msg: Message) -> None:
            if not cut:  # after a cut the framework's own 4xx/5xx is replaced by ours
                await send(msg)

        try:
            await self.app(scope, counted, quiet)
        except _TooLarge:
            pass
        if cut:
            await self._refuse(send)

    async def _refuse(self, send: Send) -> None:
        headers: list[Any] = [
            (b"content-type", b"application/json"),
            (b"content-length", str(len(_BODY)).encode()),
            (b"cache-control", b"no-store"),
            (b"connection", b"close"),
        ]
        await send({"type": "http.response.start", "status": 413, "headers": headers})
        await send({"type": "http.response.body", "body": _BODY})
