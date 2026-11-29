"""Helpers shared by the parsers. Pure: no I/O."""

import nh3
from selectolax.lexbor import LexborHTMLParser, LexborNode

_BREAK = "\x00"  # stands in for <br> while whitespace is collapsed

# SEC-01: the only markup that survives from scraped free text.
_ALLOWED_TAGS = {"p", "br", "ul", "ol", "li", "b", "strong", "i", "em", "a"}


def parse_html(html: str) -> LexborHTMLParser:
    return LexborHTMLParser(html)


def collapse(text: str) -> str:
    """Collapse whitespace (incl. NBSP) to single spaces; drop soft hyphens, zero-width spaces."""
    return " ".join(text.replace("\xad", "").replace("\u200b", "").split())


def node_text(node: LexborNode) -> str | None:
    """Text of a node; ``<br>`` and block boundaries become newlines, other whitespace is
    collapsed.

    Mutates the node (it only ever belongs to a parse tree we own). ``None`` when empty.
    """
    for br in node.css("br"):
        br.replace_with(_BREAK)
    for block in node.css("div, p, li"):
        block.insert_after(_BREAK)
    lines = [collapse(line) for line in node.text(deep=True, separator="").split(_BREAK)]
    return "\n".join(line for line in lines if line) or None


def sanitize_html(html: str) -> str | None:
    """nh3 allow-list: p, br, ul, ol, li, b, strong, i, em, a[href] (rel=noopener)."""
    cleaned = nh3.clean(
        html,
        tags=_ALLOWED_TAGS,
        attributes={"a": {"href"}},
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener",
    ).strip()
    return cleaned or None
