"""End-to-end fetch run and the CLI, served entirely from saved fixtures."""

from collections.abc import Callable
from datetime import timedelta
from pathlib import Path

import httpx
import pytest

from dtuca.pipeline import cli
from dtuca.pipeline.fetch import Fetcher, RawStore, run_fetch
from dtuca.pipeline.fetch.run import spread
from dtuca.pipeline.fetch.sources import classify, eval_search, grades_periods
from dtuca.pipeline.fetch.store import request_key

Fx = Callable[[str], str]


def site(fx: Fx) -> Callable[[httpx.Request], httpx.Response]:
    """A pretend DTU: archive index + two code pages, three course pages, grades, evaluations."""
    k, g = "https://kurser.dtu.dk", "https://karakterer.dtu.dk"
    pages = {
        f"{k}/archive/2026-2027": "archive_index_2026-2027.html",
        f"{k}/archive/2026-2027/coursecode/01": "archive_coursecode_01_2026-2027.html",
        f"{k}/archive/2026-2027/coursecode/KU": "archive_coursecode_KU_2026-2027.html",
        f"{k}/course/2026-2027/KU002": "course_KU002_2026-2027_danish_notice.html",
        f"{k}/course/2026-2027/01005": "course_01005_2026-2027_not_offered.html",
        f"{g}/Histogram/1/KU002/Winter-2026": "grades_KU002_Winter-2025_mixed_labels.html",
    }

    def handler(req: httpx.Request) -> httpx.Response:
        if req.method == "POST":
            return httpx.Response(200, text=fx("evals_search_02105.html"))
        url = str(req.url)
        if url in pages:
            return httpx.Response(200, text=fx(pages[url]))
        if url.endswith("/kursus/02105/361181"):
            return httpx.Response(200, text=fx("evals_02105_361181_F26.html"))
        return httpx.Response(404, text="404 - File or directory not found.")

    return handler


async def test_run_fetch_end_to_end_offline(tmp_path: Path, fx: Fx) -> None:
    store = RawStore(tmp_path)
    f = Fetcher(store, transport=httpx.MockTransport(site(fx)))
    async with f:
        summary = await run_fetch(f, ["2026-2027"], codes=["KU002", "01005"])
    by = {s: dict(c) for s, c in summary.by_source.items()}
    assert by["info"] == {"fetched": 2}
    assert by["grades"] == {"fetched": 4, "http_error": 3}  # only KU002/Winter-2026 exists here
    assert by["evals"]["fetched"] == 2 + 5  # two searches + five evaluation links on the page
    assert by["evals"]["http_error"] == 4  # only 361181 is served
    # everything fetched is in the store and classifiable
    sources = {classify(d.url)[0] for d in store.iter_latest() if classify(d.url)}  # type: ignore[index]
    assert sources == {"info", "grades", "evals"}


async def test_run_fetch_discovers_courses_from_the_archive_and_limits_them(
    tmp_path: Path, fx: Fx
) -> None:
    requested: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        requested.append(str(req.url))
        return site(fx)(req)

    f = Fetcher(RawStore(tmp_path), transport=httpx.MockTransport(handler))
    async with f:
        summary = await run_fetch(f, ["2026-2027"], srcs=("info",), limit=3)
    assert summary.by_source["info"]["fetched"] == 3
    assert summary.by_source["archive"]["fetched"] == 1 + 25  # index + one page per prefix
    assert not any("karakterer" in u or "evaluering" in u for u in requested)


async def test_second_run_is_served_from_the_raw_store(tmp_path: Path, fx: Fx) -> None:
    for expected in ("fetched", "cached"):
        f = Fetcher(
            RawStore(tmp_path), transport=httpx.MockTransport(site(fx)), max_age=timedelta(days=1)
        )
        async with f:
            summary = await run_fetch(f, ["2026-2027"], srcs=("info",), codes=["KU002"])
        assert summary.by_source["info"][expected] == 1


def test_spread_picks_evenly_and_deterministically() -> None:
    codes = [f"{i:05d}" for i in range(100)]
    assert spread(codes, None) == codes and spread(codes, 500) == codes
    picked = spread(codes, 20)
    assert len(picked) == 20 and picked == spread(codes, 20)
    assert picked[0] == "00000" and picked[-1] > "00090"


def test_sources_urls() -> None:
    assert grades_periods("2026-2027") == ["Winter-2026", "Summer-2027"]
    req = eval_search("02105")
    assert req.form == {"courseNumber": "02105", "termUid": "", "SearchButton": "Søg"}
    assert request_key(req.url, req.form) == req.key and "#POST:" in req.key
    assert classify("https://kurser.dtu.dk/course/2026-2027/KU002") is not None
    assert classify("https://example.org/x") is None


def test_parse_command_counts_ok_and_failed_per_source(
    tmp_path: Path, fx: Fx, capsys: pytest.CaptureFixture[str]
) -> None:
    store = RawStore(tmp_path)
    for url, name, status in [
        ("https://kurser.dtu.dk/course/2026-2027/02105", "course_02105_2026-2027.html", 200),
        (
            "https://kurser.dtu.dk/course/2026-2027/01005",
            "course_01005_2026-2027_not_offered.html",
            200,
        ),
        (
            "https://karakterer.dtu.dk/Histogram/1/02105/Summer-2025",
            "grades_02105_Summer-2025.html",
            200,
        ),
        (
            "https://karakterer.dtu.dk/Histogram/1/02105/Summer-2027",
            "grades_02105_Summer-2027_404.html",
            404,
        ),
        ("https://evaluering.dtu.dk/kursus/02105/361181", "evals_02105_361181_F26.html", 200),
        ("https://evaluering.dtu.dk/unrelated", "evals_search_02105.html", 200),
    ]:
        store.save(url, url, fx(name).encode(), status)
    dropped = fx("evals_02105_256615_F22.html").replace("Hverken eller", "Maaske", 1)
    store.save(
        "https://evaluering.dtu.dk/kursus/02105/1",
        "https://evaluering.dtu.dk/kursus/02105/1",
        dropped.encode(),
        200,
    )
    assert cli.main(["--raw-store", str(tmp_path), "parse"]) == 0
    rows = {
        line.split()[0]: line.split()[1:]
        for line in capsys.readouterr().out.splitlines()
        if line.split() and line.split()[0] in {"info", "grades", "evals"}
    }
    # columns: ok, failed, dropped (PIPE-05a), http>=400
    assert rows == {
        "info": ["1", "1", "0", "0"],
        "grades": ["1", "0", "0", "1"],
        "evals": ["1", "0", "1", "0"],
    }


def test_fetch_command_rejects_unknown_source(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = cli.main(
        ["--raw-store", str(tmp_path), "fetch", "--years", "2026-2027", "--sources", "bogus"]
    )
    assert code == 2 and "unknown sources" in capsys.readouterr().out


def test_age_argument() -> None:
    assert cli._age("7d") == timedelta(days=7)
    assert cli._age("90m") == timedelta(minutes=90)
    with pytest.raises(Exception, match="bad age"):
        cli._age("soon")


def test_eval_result_url_is_built_from_a_constant_base() -> None:
    from dtuca.pipeline.fetch.sources import eval_result

    assert (
        eval_result("/kursus/02105/361181").url == "https://evaluering.dtu.dk/kursus/02105/361181"
    )
    for bad in (
        "@evil.example/kursus/1/2",
        "@../kursus/1/2",
        "https://evaluering.dtu.dk/kursus/1/2",
        "//evil.example/kursus/1/2",
    ):
        with pytest.raises(ValueError, match="not an evaluation result path"):
            eval_result(bad)
