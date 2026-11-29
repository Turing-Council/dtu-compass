"""The plan link payload, shared by ``make_plan_link`` (encode) and ``validate_plan`` (decode).

``v1.<base64url(deflate(json))>``: a zlib container, as the browser's
``CompressionStream("deflate")`` writes it (raw deflate is accepted when decoding). Caps from
02-architecture §5.1: 4 KB compressed, 64 KB inflated. Only bytes in and out here; the plan JSON
model and its limits live in ``dtuca.tools.plans``.
"""

import base64
import binascii
import zlib

MAX_LINK_CHARS = 8192
MAX_COMPRESSED_BYTES = 4 * 1024
MAX_INFLATED_BYTES = 64 * 1024
PREFIX = "v1."


class PlanLinkError(ValueError):
    """The payload is malformed or over a cap; the message says which."""


def pack(raw: bytes) -> str:
    """``v1.<payload>`` for ``raw`` JSON bytes."""
    if len(raw) > MAX_INFLATED_BYTES:
        raise PlanLinkError(f"The plan is over {MAX_INFLATED_BYTES // 1024} KB as JSON.")
    packed = zlib.compress(raw, 9)
    if len(packed) > MAX_COMPRESSED_BYTES:
        raise PlanLinkError(f"The plan is over {MAX_COMPRESSED_BYTES // 1024} KB compressed.")
    return PREFIX + base64.urlsafe_b64encode(packed).rstrip(b"=").decode("ascii")


def unpack(link: str) -> bytes:
    """JSON bytes of a plan link (a full URL, or just ``v1.<payload>``)."""
    payload = link.strip().rpartition("#")[2]
    if not payload.startswith(PREFIX):
        raise PlanLinkError("The link has no `#v1.<payload>` fragment.")
    try:
        body = payload.removeprefix(PREFIX).rstrip("=")
        packed = base64.b64decode(body + "=" * (-len(body) % 4), altchars=b"-_", validate=True)
    except (binascii.Error, ValueError) as e:
        raise PlanLinkError("The payload is not base64url.") from e
    if len(packed) > MAX_COMPRESSED_BYTES:
        raise PlanLinkError(f"The payload is over {MAX_COMPRESSED_BYTES // 1024} KB compressed.")
    raw = b""
    for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS):  # zlib container, then raw deflate
        try:
            raw = zlib.decompressobj(wbits).decompress(packed, MAX_INFLATED_BYTES + 1)
            break
        except zlib.error:
            continue
    else:
        raise PlanLinkError("The payload is not deflate-compressed.")
    if len(raw) > MAX_INFLATED_BYTES:
        raise PlanLinkError(f"The plan is over {MAX_INFLATED_BYTES // 1024} KB when inflated.")
    return raw
