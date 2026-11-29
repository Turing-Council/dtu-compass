"""kurser.dtu.dk archive pages."""

import re
from urllib.parse import unquote

from dtuca.pipeline.parse.common import node_text, parse_html
from dtuca.pipeline.records import (
    ArchiveCodePageRecord,
    ArchiveCourse,
    ArchiveIndexRecord,
    ParseResult,
)

_SAFE = re.compile(r"[A-Za-z0-9]+")  # prefixes and codes end up in URLs


def parse_archive_index(html: str) -> ParseResult[ArchiveIndexRecord]:
    """``/archive/{year}``: prefixes from the ``.../coursecode/{prefix}`` links."""
    prefixes: list[str] = []
    for a in parse_html(html).css("a[href*='/coursecode/']"):
        prefix = unquote((a.attributes.get("href") or "").rsplit("/coursecode/", 1)[-1]).strip("/")
        if _SAFE.fullmatch(prefix) and prefix not in prefixes:
            prefixes.append(prefix)
    if not prefixes:
        return ParseResult(error="no coursecode links")
    return ParseResult(ArchiveIndexRecord(prefixes=prefixes))


def parse_archive_code_page(html: str) -> ParseResult[ArchiveCodePageRecord]:
    """``/archive/{year}/coursecode/{prefix}``: rows of ``table.table`` (code, title)."""
    courses: list[ArchiveCourse] = []
    for tr in parse_html(html).css("table.table tr"):
        tds = tr.css("td")
        if len(tds) != 2:  # header row has <th>
            continue
        code = node_text(tds[0])
        if code and _SAFE.fullmatch(code):
            courses.append(ArchiveCourse(code=code, title=node_text(tds[1])))
    if not courses:
        return ParseResult(error="no course rows")
    return ParseResult(ArchiveCodePageRecord(courses=courses))
