"""``python -m dtuca.pipeline fetch|parse``."""

import argparse
import asyncio
import os
from collections import Counter
from datetime import timedelta
from pathlib import Path

from dtuca.pipeline.fetch import Fetcher, RawStore, run_fetch
from dtuca.pipeline.fetch.run import ALL_SOURCES
from dtuca.pipeline.fetch.sources import classify

_UNITS = {"s": 1, "m": 60, "h": 3600, "d": 86400}


def _age(text: str) -> timedelta:
    """``7d``, ``12h``, ``30m``, ``45s``; ``0s`` refetches everything."""
    if not text or text[-1] not in _UNITS or not text[:-1].isdecimal():
        raise argparse.ArgumentTypeError(f"bad age {text!r}, expected e.g. 7d, 12h, 30m")
    return timedelta(seconds=int(text[:-1]) * _UNITS[text[-1]])


def _csv(text: str) -> list[str]:
    return [t.strip() for t in text.split(",") if t.strip()]


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="python -m dtuca.pipeline")
    p.add_argument(
        "--raw-store",
        type=Path,
        default=Path(os.environ.get("RAW_STORE_DIR", "./.raw-store")),
        help="raw store directory (default: $RAW_STORE_DIR or ./.raw-store)",
    )
    sub = p.add_subparsers(dest="command", required=True)
    f = sub.add_parser("fetch", help="fetch pages into the raw store")
    f.add_argument("--years", type=_csv, required=True, help="e.g. 2026-2027[,2025-2026]")
    f.add_argument("--sources", type=_csv, default=list(ALL_SOURCES), help="info,grades,evals")
    f.add_argument("--limit", type=int, help="number of courses per year (spread over the list)")
    f.add_argument("--codes", type=_csv, help="explicit course codes instead of the archive list")
    f.add_argument("--max-age", type=_age, default=timedelta(days=7), help="skip fresher copies")
    f.add_argument("--concurrency", type=int, default=4, help="requests in flight per host")
    sub.add_parser("parse", help="parse the raw store, print ok/failed per source")
    return p


async def _fetch(args: argparse.Namespace) -> int:
    unknown = set(args.sources) - set(ALL_SOURCES)
    if unknown:
        print(f"unknown sources: {sorted(unknown)} (known: {', '.join(ALL_SOURCES)})")
        return 2
    store = RawStore(args.raw_store)
    async with Fetcher(store, max_per_host=args.concurrency, max_age=args.max_age) as fetcher:
        summary = await run_fetch(
            fetcher, args.years, tuple(args.sources), limit=args.limit, codes=args.codes
        )
    print(f"raw store: {args.raw_store.resolve()}")
    print(f"{'source':<10}{'fetched':>9}{'cached':>9}{'http>=400':>11}{'failed':>8}")
    for source, c in sorted(summary.by_source.items()):
        print(f"{source:<10}{c['fetched']:>9}{c['cached']:>9}{c['http_error']:>11}{c['failed']:>8}")
    return 0


def _parse(args: argparse.Namespace) -> int:
    ok: Counter[str] = Counter()
    failed: Counter[str] = Counter()
    dropped: Counter[str] = Counter()  # PIPE-05(a) rejections, not parser failures
    skipped: Counter[str] = Counter()  # stored HTTP errors (e.g. 404), nothing to parse
    reasons: Counter[tuple[str, str]] = Counter()
    for doc in RawStore(args.raw_store).iter_latest():
        found = classify(doc.url)
        if found is None:
            continue
        source, parser = found
        if doc.status >= 400:
            skipped[source] += 1
            continue
        result = parser(doc.text())
        if result.ok:
            ok[source] += 1
        else:
            (dropped if result.dropped else failed)[source] += 1
            reasons[(source, result.error or "?")] += 1
    print(f"{'source':<10}{'ok':>7}{'failed':>8}{'dropped':>9}{'http>=400':>11}")
    for source in sorted(ok.keys() | failed.keys() | dropped.keys() | skipped.keys()):
        print(
            f"{source:<10}{ok[source]:>7}{failed[source]:>8}{dropped[source]:>9}{skipped[source]:>11}"
        )
    for (source, reason), n in reasons.most_common(10):
        print(f"  {n:>4} x {source}: {reason}")
    return 0


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    if args.command == "fetch":
        return asyncio.run(_fetch(args))
    return _parse(args)
