"""One fetch run: course list from the archive, then info / grades / evaluations per course."""

from collections import Counter

from dtuca.pipeline.fetch import sources
from dtuca.pipeline.fetch.client import Fetcher, FetchOutcome, FetchRequest
from dtuca.pipeline.parse import parse_archive_code_page, parse_archive_index, parse_eval_search
from dtuca.pipeline.records import ArchiveCodePageRecord, ArchiveIndexRecord, EvalSearchRecord

ALL_SOURCES = ("info", "grades", "evals")


class FetchSummary:
    """source -> counts of ``fetched`` (network), ``cached`` (max-age skip), ``http_error``
    (4xx stored as is, e.g. no grades for that period) and ``failed`` (no response)."""

    def __init__(self) -> None:
        self.by_source: dict[str, Counter[str]] = {}

    def add(self, source: str, outcome: FetchOutcome) -> None:
        c = self.by_source.setdefault(source, Counter())
        if outcome.doc is None:
            c["failed"] += 1
        elif outcome.from_cache:
            c["cached"] += 1
        else:
            c["fetched"] += 1
        if outcome.doc is not None and outcome.doc.status >= 400:
            c["http_error"] += 1


async def _fetch(
    fetcher: Fetcher, summary: FetchSummary, source: str, reqs: list[FetchRequest]
) -> list[FetchOutcome]:
    outcomes = await fetcher.fetch_many(reqs)
    for o in outcomes:
        summary.add(source, o)
    return outcomes


async def course_codes(fetcher: Fetcher, summary: FetchSummary, year: str) -> list[str]:
    (idx,) = await _fetch(fetcher, summary, "archive", [sources.archive_index(year)])
    parsed = parse_archive_index(idx.doc.text()) if idx.doc else None
    if parsed is None or not isinstance(parsed.record, ArchiveIndexRecord):
        return []
    pages = await _fetch(
        fetcher,
        summary,
        "archive",
        [sources.archive_code_page(year, p) for p in parsed.record.prefixes],
    )
    codes: set[str] = set()
    for page in pages:
        result = parse_archive_code_page(page.doc.text()) if page.doc else None
        if result and isinstance(result.record, ArchiveCodePageRecord):
            codes.update(c.code for c in result.record.courses)
    return sorted(codes)


def spread(codes: list[str], limit: int | None) -> list[str]:
    """``limit`` codes spread evenly over the sorted list (so a small run covers many prefixes)."""
    if not limit or limit >= len(codes):
        return codes
    return codes[:: len(codes) // limit][:limit]


async def run_fetch(
    fetcher: Fetcher,
    years: list[str],
    srcs: tuple[str, ...] = ALL_SOURCES,
    limit: int | None = None,
    codes: list[str] | None = None,
) -> FetchSummary:
    summary = FetchSummary()
    for year in years:
        year_codes = codes or spread(await course_codes(fetcher, summary, year), limit)
        if "info" in srcs:
            await _fetch(
                fetcher, summary, "info", [sources.course_page(year, c) for c in year_codes]
            )
        if "grades" in srcs:
            reqs = [
                sources.grades_page(c, p) for c in year_codes for p in sources.grades_periods(year)
            ]
            await _fetch(fetcher, summary, "grades", reqs)
        if "evals" in srcs:
            searches = await _fetch(
                fetcher, summary, "evals", [sources.eval_search(c) for c in year_codes]
            )
            paths: list[str] = []
            for s in searches:
                result = parse_eval_search(s.doc.text()) if s.doc else None
                if result and isinstance(result.record, EvalSearchRecord):
                    paths.extend(e.path for e in result.record.entries)
            await _fetch(
                fetcher, summary, "evals", [sources.eval_result(p) for p in dict.fromkeys(paths)]
            )
    return summary
