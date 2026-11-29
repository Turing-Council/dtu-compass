"""karakterer.dtu.dk histogram page ``/Histogram/1/{code}/{Summer|Winter}-{year}``."""

from dtuca.pipeline.parse.common import collapse, node_text, parse_html
from dtuca.pipeline.records import GradesRecord, ParseResult

_HIDDEN_MARKER = "Fordelingen vises ikke"  # "the distribution is not shown ..." (<= 3 students)
_NOT_FOUND_MARKER = "404 - File or directory not found"


def parse_grades_page(html: str) -> ParseResult[GradesRecord]:
    tree = parse_html(html)
    summary: dict[str, str] = {}
    counts: dict[str, int] = {}
    found_table = False
    for table in tree.css("table"):
        if len(table.css("table")) > 1:  # layout wrapper around the real tables
            continue
        rows = [[node_text(c) or "" for c in tr.css("td, th")] for tr in table.css("tr")]
        rows = [r for r in rows if r]
        if any(r[:2] == ["Karakter", "Antal"] for r in rows):
            # The page repeats the histogram table; the last occurrence wins, they are identical.
            found_table = True
            counts = {}
            for r in rows:
                if len(r) >= 2 and r[0] != "Karakter":
                    n = _count(r[1])
                    if n is None:
                        return ParseResult(error=f"bad grade count {r[1]!r} for {r[0]!r}")
                    counts[r[0]] = n
        elif not summary and rows and all(len(r) == 2 for r in rows):
            summary = {r[0]: r[1] for r in rows}
    if found_table:
        return ParseResult(GradesRecord(counts=counts, hidden=False, summary=summary))
    text = collapse(tree.text())
    if _HIDDEN_MARKER in text:
        return ParseResult(GradesRecord(counts={}, hidden=True, summary=summary))
    if _NOT_FOUND_MARKER in text:
        return ParseResult(error="not found (no grades for this course and period)")
    return ParseResult(error="no grade table")


def _count(text: str) -> int | None:
    digits = text.replace(".", "").replace(" ", "")  # Danish thousands separator
    return int(digits) if digits.isdecimal() else None
