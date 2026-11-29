"""``python -m dtuca.pipeline fetch|parse|run|publish|rollback|export|import|parity|...``.

``templates`` and ``feedback`` (``dtuca.pipeline.admin``) are added at the end of the parser."""

import argparse
import asyncio
import os
from collections import Counter
from datetime import timedelta
from pathlib import Path

from dtuca.pipeline import admin
from dtuca.pipeline.fetch import Fetcher, RawStore, run_fetch
from dtuca.pipeline.fetch.run import ALL_SOURCES
from dtuca.pipeline.fetch.sources import classify
from dtuca.pipeline.sources import v1
from dtuca.pipeline.validate import ValidationReport

PARITY_DIR = Path(__file__).parents[3] / "docs" / "parity"
V1_SOURCE = "v1"  # the historical dataset (dtuca.pipeline.sources.v1), next to info,grades,evals
_UNITS = {"s": 1, "m": 60, "h": 3600, "d": 86400}


def _age(text: str) -> timedelta:
    """``7d``, ``12h``, ``30m``, ``45s``; ``0s`` refetches everything."""
    if not text or text[-1] not in _UNITS or not text[:-1].isdecimal():
        raise argparse.ArgumentTypeError(f"bad age {text!r}, expected e.g. 7d, 12h, 30m")
    return timedelta(seconds=int(text[:-1]) * _UNITS[text[-1]])


def _csv(text: str) -> list[str]:
    return [t.strip() for t in text.split(",") if t.strip()]


def _years(text: str) -> list[str]:
    """``2025-2026,2026-2027`` and ranges ``2020-2021..2026-2027`` (any mix)."""
    out: list[str] = []
    for token in _csv(text):
        first, sep, last = token.partition("..")
        try:
            lo, hi = int(first[:4]), int((last if sep else first)[:4])
        except ValueError:
            raise argparse.ArgumentTypeError(f"bad year {token!r}, expected 2026-2027") from None
        if hi < lo or not all(len(y) == 9 and y[4] == "-" for y in (first, last or first)):
            raise argparse.ArgumentTypeError(f"bad year range {token!r}")
        out += [f"{y}-{y + 1}" for y in range(lo, hi + 1)]
    return list(dict.fromkeys(out))


_SOURCES_HELP = "info,grades,evals fetch from DTU; v1 adds the cached v1 dataset (fetched once)"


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
    f.add_argument(
        "--years", type=_years, required=True, help="e.g. 2026-2027 or 2020-2021..2026-2027"
    )
    f.add_argument("--sources", type=_csv, default=list(ALL_SOURCES), help=_SOURCES_HELP)
    f.add_argument("--limit", type=int, help="number of courses per year (spread over the list)")
    f.add_argument("--codes", type=_csv, help="explicit course codes instead of the archive list")
    f.add_argument("--max-age", type=_age, default=timedelta(days=7), help="skip fresher copies")
    f.add_argument("--concurrency", type=int, default=4, help="requests in flight per host")
    f.add_argument("--v1-commit", default=v1.COMMIT, help="40-hex commit of v1 (needs a manifest)")
    sub.add_parser("parse", help="parse the raw store, print ok/failed per source")
    r = sub.add_parser("run", help="fetch, parse, normalise, validate, optionally publish")
    r.add_argument("--years", type=_years, required=True, help="e.g. 2020-2021..2026-2027")
    r.add_argument("--sources", type=_csv, default=list(ALL_SOURCES), help=_SOURCES_HELP)
    r.add_argument("--limit", type=int, help="number of courses per year (spread over the list)")
    r.add_argument("--codes", type=_csv, help="explicit course codes instead of the archive list")
    r.add_argument("--max-age", type=_age, default=timedelta(days=7), help="skip fresher copies")
    r.add_argument("--concurrency", type=int, default=4, help="requests in flight per host")
    r.add_argument("--v1-commit", default=v1.COMMIT, help="40-hex commit of v1 (needs a manifest)")
    r.add_argument("--no-fetch", action="store_true", help="normalise what the raw store has")
    r.add_argument(
        "--no-v1",
        action="store_true",
        help="do not continue with v1 although the live release was built with it",
    )
    r.add_argument("--publish", action="store_true", help="switch the live release if valid")
    pub = sub.add_parser("publish", help="publish a candidate release")
    pub.add_argument("release_id", type=int)
    pub.add_argument("--force", action="store_true", help="publish although validation failed")
    sub.add_parser("rollback", help="point back at the previous published release")
    ex = sub.add_parser("export", help="write one release to a gzipped JSON-lines file")
    ex.add_argument(
        "--release",
        default="current",
        help="'current' (default), 'latest' (newest, any status) or an id",
    )
    ex.add_argument("--out", type=Path, required=True)
    im = sub.add_parser("import", help="load an exported release (idempotent), optionally publish")
    im.add_argument("--in", dest="source", type=Path, required=True, help="file from `export`")
    im.add_argument("--publish", action="store_true", help="switch the live release to it")
    im.add_argument("--if-empty", action="store_true", help="do nothing if a release is published")
    im.add_argument("--force", action="store_true", help="publish although validation failed")
    od = sub.add_parser(
        "opendata", help="write the public CC BY 4.0 dataset (CSV, JSONL, datapackage)"
    )
    od.add_argument("--release", default="current", help="'current' (default) or a release id")
    od.add_argument("--out", type=Path, required=True, help="output directory")
    od.add_argument(
        "--for-publish",
        action="store_true",
        help="refuse a release with v1-derived rows unless OPENDATA_PUBLISH_V1=true (issue #58)",
    )
    pa = sub.add_parser(
        "parity", help="compare our metrics for 50 courses with v1's table (DQ-02), write a report"
    )
    pa.add_argument("--release", default="current", help="'current' (default) or a release id")
    pa.add_argument("--reference", type=Path, help="v1's course_df.csv (default: the pinned one)")
    pa.add_argument(
        "--out-dir", type=Path, default=PARITY_DIR, help="report.md and report.json go here"
    )
    pa.add_argument("--write-fixture", type=Path, help="also write the CI fixture to this folder")
    admin.add_commands(sub)
    return p


async def _fetch(args: argparse.Namespace) -> int:
    known = (*ALL_SOURCES, V1_SOURCE)
    unknown = set(args.sources) - set(known)
    if unknown:
        print(f"unknown sources: {sorted(unknown)} (known: {', '.join(known)})")
        return 2
    store = RawStore(args.raw_store)
    by_source: dict[str, Counter[str]] = {}
    dtu = tuple(s for s in args.sources if s != V1_SOURCE)
    if dtu:
        async with Fetcher(store, max_per_host=args.concurrency, max_age=args.max_age) as fetcher:
            summary = await run_fetch(fetcher, args.years, dtu, limit=args.limit, codes=args.codes)
        by_source = summary.by_source
    if V1_SOURCE in args.sources:
        try:
            pin = v1.pin_for(args.v1_commit)
        except ValueError as e:
            print(e)
            return 2
        by_source[V1_SOURCE] = await v1.fetch_v1(
            store, args.years, pin, concurrency=args.concurrency
        )
    print(f"raw store: {args.raw_store.resolve()}")
    print(f"{'source':<10}{'fetched':>9}{'cached':>9}{'http>=400':>11}{'failed':>8}")
    for source, c in sorted(by_source.items()):
        print(f"{source:<10}{c['fetched']:>9}{c['cached']:>9}{c['http_error']:>11}{c['failed']:>8}")
    if by_source.get(V1_SOURCE, Counter())["failed"]:
        print("some v1 files could not be fetched or do not match the manifest")
        return 1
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


def _print_report(report: ValidationReport) -> None:
    c = report.counts
    print("counts: " + ", ".join(f"{k}={v}" for k, v in c.items()))
    if report.previous:
        print(f"previous release {report.previous['release_id']}: lost {report.lost_offerings}")
    for source, counts in sorted(report.parse.items()):
        print(f"parse {source}: " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    print(f"validation: {'OK' if report.ok else 'FAILED'}")
    for line in report.errors[:20]:
        print(f"  error: {line}")
    for line in report.warnings[:20]:
        print(f"  warning: {line}")


async def _run(args: argparse.Namespace) -> int:
    if args.no_v1 and V1_SOURCE in args.sources:
        print("--no-v1 contradicts --sources v1")
        return 2
    from sqlalchemy.orm import Session

    from dtuca.db.session import make_engine
    from dtuca.pipeline.publish import RunInProgress, run_lock
    from dtuca.pipeline.run import normalise_and_store, resolve_v1

    engine = make_engine()
    try:
        with run_lock(engine):
            if not args.no_fetch:
                code = await _fetch(args)
                if code:
                    return code
            with Session(engine, expire_on_commit=False) as session:
                pin, note = resolve_v1(
                    session, V1_SOURCE in args.sources, args.v1_commit, disabled=args.no_v1
                )
                if note:
                    print(note)
                result = normalise_and_store(
                    session,
                    RawStore(args.raw_store),
                    args.years,
                    publish_if_valid=args.publish,
                    v1=pin,
                )
    except RunInProgress as e:
        print(f"{e}; try again when it has finished")
        return 3
    except (v1.V1Missing, ValueError) as e:
        print(e)
        return 2
    finally:
        engine.dispose()
    print(f"release {result.release_id}: vocabulary rows added {result.vocabulary_added}")
    _print_report(result.report)
    if result.published:
        print(f"release {result.release_id} is now live")
    elif result.report.ok:
        print(f"release {result.release_id} is a candidate (not published: pass --publish)")
    else:
        print(f"release {result.release_id} stays a candidate; fix the errors or publish --force")
    return 0 if result.report.ok else 1


def _switch(args: argparse.Namespace) -> int:
    from sqlalchemy.orm import Session

    from dtuca.db.session import make_engine
    from dtuca.pipeline.publish import PublishError, publish, rollback

    engine = make_engine()
    try:
        with Session(engine, expire_on_commit=False) as session:
            if args.command == "publish":
                publish(session, args.release_id, force=args.force)
                print(f"release {args.release_id} is now live")
            else:
                old, new = rollback(session)
                print(f"rolled back: release {new} is live again, {old} is marked rolled_back")
    except PublishError as e:
        print(e)
        return 1
    finally:
        engine.dispose()
    return 0


def _transfer(args: argparse.Namespace) -> int:
    from sqlalchemy import func, select
    from sqlalchemy.orm import Session

    from dtuca.db.models import DatasetRelease
    from dtuca.db.session import make_engine
    from dtuca.pipeline.export import ExportError, export_release, import_release
    from dtuca.pipeline.publish import (
        PublishError,
        RunInProgress,
        current_release_id,
        run_lock,
    )

    release = getattr(args, "release", "current")
    if release not in ("current", "latest") and not release.isdecimal():
        print(f"bad --release {release!r}: expected current, latest or a release id")
        return 2
    engine = make_engine()
    try:
        with run_lock(engine), Session(engine, expire_on_commit=False) as session:
            if args.command == "export":
                if release == "latest":  # newest of any status, e.g. the candidate a run wrote
                    newest = session.scalar(select(func.max(DatasetRelease.id)))
                    if newest is None:
                        raise ExportError("the database has no releases")
                    release = str(newest)
                rid, counts = export_release(
                    session, None if release == "current" else int(release), args.out
                )
                rows = sum(counts.values())
                print(f"exported release {rid} to {args.out} ({args.out.stat().st_size} bytes)")
                print(f"{rows} rows: " + ", ".join(f"{k}={v}" for k, v in counts.items()))
            elif args.if_empty and current_release_id(session) is not None:
                print("a release is already published: nothing imported (--if-empty)")
            else:
                rid, created = import_release(
                    session, args.source, publish_it=args.publish, force=args.force
                )
                state = session.scalar(
                    select(DatasetRelease.status).where(DatasetRelease.id == rid)
                )
                live = current_release_id(session)
                print(
                    f"release {rid}: {'imported' if created else 'already imported'}, "
                    f"{state}{' (live)' if live == rid else ''}"
                )
    except RunInProgress as e:
        print(f"{e}; try again when it has finished")
        return 3
    except (ExportError, PublishError) as e:
        print(e)
        return 1
    finally:
        engine.dispose()
    return 0


def _opendata(args: argparse.Namespace) -> int:
    from sqlalchemy.orm import Session

    from dtuca.catalogue.snapshot import load_data
    from dtuca.db import models as m
    from dtuca.db.session import make_engine
    from dtuca.pipeline.opendata import PublishBlocked, check_publishable, write_opendata
    from dtuca.pipeline.publish import current_release_id

    if args.release != "current" and not args.release.isdecimal():
        print(f"bad --release {args.release!r}: expected current or a release id")
        return 2
    engine = make_engine()
    try:
        with Session(engine) as session:
            rid = current_release_id(session) if args.release == "current" else int(args.release)
            release = None if rid is None else session.get(m.DatasetRelease, rid)
            if rid is None or release is None:
                print("no such release (nothing published?); pass --release ID")
                return 1
            if args.for_publish:
                check_publishable(release.sources_json)
            written = write_opendata(
                load_data(session, rid), release.sources_json, args.out, cleared=args.for_publish
            )
    except PublishBlocked as e:
        print(e)
        return 1
    finally:
        engine.dispose()
    print(f"open dataset of release {rid} in {args.out}")
    for name, size in written.items():
        print(f"  {name:<28}{size:>10} bytes")
    return 0


def _parity(args: argparse.Namespace) -> int:
    from sqlalchemy.orm import Session

    from dtuca.db.session import make_engine
    from dtuca.pipeline import parity

    if args.release != "current" and not args.release.isdecimal():
        print(f"bad --release {args.release!r}: expected current or a release id")
        return 2
    engine = make_engine()
    try:
        with Session(engine) as session:
            data, info, v1_input = parity.load_release(session, args.release)
        path = args.reference or parity.fetch_reference(
            args.raw_store / "v1-reference" / "course_df.csv"
        )
        report = parity.make_report(data, path, info, v1_input)
    except (parity.ParityError, ValueError, OSError) as e:
        print(e)
        return 2
    finally:
        engine.dispose()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "report.md").write_text(parity.report_markdown(report), encoding="utf-8")
    (args.out_dir / "report.json").write_text(parity.report_json(report), encoding="utf-8")
    if args.write_fixture:
        parity.write_fixture(args.write_fixture, data, path, report)
    n = {s: report.count(s) for s in (parity.EQUAL, parity.EXPLAINED, parity.UNEXPLAINED)}
    print(
        f"parity of {len(report.courses)} courses: " + ", ".join(f"{k}={v}" for k, v in n.items())
    )
    print(f"report: {args.out_dir}")
    for code, m in report.unexplained[:20]:
        print(f"  unexplained: {code} {m.metric}: ours {m.ours}, v1 {m.reference}")
    return 1 if n[parity.UNEXPLAINED] else 0


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    if args.command in ("fetch",):
        return asyncio.run(_fetch(args))
    if args.command == "run":
        return asyncio.run(_run(args))
    if args.command in ("publish", "rollback"):
        return _switch(args)
    if args.command in ("export", "import"):
        return _transfer(args)
    if args.command == "opendata":
        return _opendata(args)
    if args.command == "parity":
        return _parity(args)
    if args.command in admin.COMMANDS:
        return admin.run(args)
    return _parse(args)
