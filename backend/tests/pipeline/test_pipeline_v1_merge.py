"""Loading the v1 files from the raw store and merging them under our own fetch."""

import hashlib
from collections.abc import Callable
from collections.abc import Set as AbstractSet
from pathlib import Path

import httpx
import pytest

from dtuca.pipeline import cli, vocabulary
from dtuca.pipeline.corpus import Corpus, load_corpus
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.normalise import normalise
from dtuca.pipeline.normalise.offering import name_key, person_id
from dtuca.pipeline.records import GradesRecord, Teacher
from dtuca.pipeline.sources import v1
from dtuca.pipeline.sources.v1 import files
from dtuca.pipeline.sources.v1.files import Pin
from dtuca.pipeline.sources.v1.load import PHONEBOOK_URL, _linked, split_glued
from dtuca.pipeline.validate import validate

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]
V1_DIR = Path(__file__).parents[1] / "fixtures" / "v1"


@pytest.fixture
def merged(
    pipeline_store: RawStore, add_v1: Callable[[RawStore], None], v1_pin: Pin
) -> tuple[Corpus, v1.V1Data]:
    """Our saved pages (see conftest ``pipeline_store``) with the v1 excerpts merged under them."""
    add_v1(pipeline_store)
    corpus = load_corpus(pipeline_store, YEARS)
    data = v1.load_v1(pipeline_store, YEARS, v1_pin)
    v1.merge_v1(corpus, data)
    return corpus, data


# --- load ---------------------------------------------------------------------------------


def test_load_v1_parses_the_stored_files_and_keeps_their_hashes(
    v1_store: RawStore, v1_pin: Pin
) -> None:
    data = v1.load_v1(v1_store, ["2022-2023"], v1_pin)
    assert sorted(code for (year, code) in data.courses if year == "2022-2023") == [
        "01005", "01020", "01034", "02105", "02223", "KU002",
    ]  # fmt: skip
    assert data.archive_codes["2022-2023"] >= {"02105", "KU002"}
    assert ("KU002", "2022-autumn") in data.grades and ("02105", "2023-spring") in data.grades
    assert ("KU002", "2023-spring") not in data.grades  # all "No data": unknown, not hidden
    assert ("02105", "2022-autumn") not in data.grades
    assert ("02105", "2023-spring") in data.evals
    assert set(data.photos) == {"philip bille", "inge li gørtz"}
    assert data.commit == files.COMMIT
    assert data.file_sha256 == {n: v1_pin.files[n] for n in v1_pin.expected(["2022-2023"])}
    for name, digest in data.file_sha256.items():
        assert digest == hashlib.sha256((V1_DIR / name).read_bytes()).hexdigest()
    assert (data.parse["v1_info"]["ok"], data.parse["v1_info"]["failed"]) == (6, 0)
    assert (data.parse["v1_grades"]["ok"], data.parse["v1_grades"]["skipped"]) == (5, 5)
    assert data.parse["v1_evals"]["ok"] == 4
    assert data.problems == []


def test_load_v1_without_any_stored_file_says_what_to_do(tmp_path: Path, v1_pin: Pin) -> None:
    with pytest.raises(v1.V1Missing, match="fetch --sources v1"):
        v1.load_v1(RawStore(tmp_path), ["2022-2023"], v1_pin)
    with pytest.raises(v1.V1Missing, match="no data for 2030-2031"):
        v1.load_v1(RawStore(tmp_path), ["2030-2031"], v1_pin)


def test_an_expected_file_that_is_missing_is_a_problem(v1_store: RawStore, v1_pin: Pin) -> None:
    pin = Pin(v1_pin.commit, {**v1_pin.files, "scraped_info_2023_2024.csv": "0" * 64})
    data = v1.load_v1(v1_store, ["2022-2023", "2023-2024"], pin)
    assert data.problems == ["scraped_info_2023_2024.csv: not in the raw store"]
    assert data.courses  # what is there is still used


def test_a_file_with_another_hash_is_refused(v1_store: RawStore, v1_pin: Pin) -> None:
    url = v1_pin.url("scraped_info_2022_2023.csv")
    v1_store.save(url, url, b"<html>Not found</html>", 200)  # e.g. a changed branch or a proxy
    data = v1.load_v1(v1_store, ["2022-2023"], v1_pin)
    assert len(data.problems) == 1 and "is not the manifest's" in data.problems[0]
    assert not any(y == "2022-2023" for (y, _) in data.courses)
    assert "scraped_info_2022_2023.csv" not in data.file_sha256
    bad = v1_pin.url("scraped_orbit_2022_2023.json")
    v1_store.save(bad, bad, b"{}", 404)
    assert (
        "scraped_orbit_2022_2023.json: HTTP 404"
        in v1.load_v1(v1_store, ["2022-2023"], v1_pin).problems
    )


def test_a_damaged_cached_copy_is_noticed_even_when_its_sidecar_says_all_is_well(
    v1_store: RawStore, v1_pin: Pin
) -> None:
    doc = v1_store.latest(v1_pin.url("scraped_grades_F23.csv"))
    assert doc is not None
    doc.body_path.write_bytes(doc.body_path.read_bytes() + b"02105,1,1,1,1,1,1,1,1,1,1\n")
    data = v1.load_v1(v1_store, ["2022-2023"], v1_pin)
    assert data.problems == [data.problems[0]] and "scraped_grades_F23.csv" in data.problems[0]


def _validated(corpus: Corpus) -> list[str]:
    study_lines = {
        r["raw_value"]: r["canonical_value"]
        for r in vocabulary.seed_rows()
        if r["kind"] == vocabulary.STUDY_LINE
    }
    return validate(normalise(corpus, study_lines)).errors


def test_a_missing_wrong_or_unparseable_expected_file_blocks_the_release(
    v1_store: RawStore, v1_pin: Pin
) -> None:
    years = ["2022-2023"]
    clean = Corpus(tuple(years))
    v1.merge_v1(clean, v1.load_v1(v1_store, years, v1_pin))
    assert [e for e in _validated(clean) if e.startswith("v1:")] == []

    junk = b"COURSE,nothing\n02105,1\n"  # right hash for the manifest, but not a grades file
    url = v1_pin.url("scraped_grades_F23.csv")
    v1_store.save(url, url, junk, 200)
    pin = Pin(
        v1_pin.commit, {**v1_pin.files, "scraped_grades_F23.csv": hashlib.sha256(junk).hexdigest()}
    )
    data = v1.load_v1(v1_store, years, pin)
    assert data.parse["v1_grades"]["failed"] == 1 and data.courses
    assert any("missing columns" in msg for (_, msg) in data.parse_errors)
    broken = Corpus(tuple(years))
    v1.merge_v1(broken, data)
    errors = [e for e in _validated(broken) if e.startswith("v1:")]
    assert len(errors) == 1 and "scraped_grades_F23.csv: cannot be parsed" in errors[0]

    gone = Pin(v1_pin.commit, {**v1_pin.files, "scraped_evals_E22.csv": "1" * 64})
    wrong = Corpus(tuple(years))
    v1.merge_v1(wrong, v1.load_v1(v1_store, years, gone))
    assert any("scraped_evals_E22.csv: sha256" in e for e in _validated(wrong))


def test_a_long_cell_parses_and_the_csv_limit_is_left_as_it_was() -> None:
    import csv

    from dtuca.pipeline.sources.v1.parse import parse_info_csv

    before = csv.field_size_limit()
    header = fx_header()
    row = ["02105"] + [""] * (len(header) - 1)
    row[header.index("Content")] = "x" * 300_000
    row[header.index("Point( ECTS )")] = "5"
    row[header.index("Last updated")] = "1. maj, 2022"
    text = ",".join(header) + "\n" + ",".join(row) + "\n"
    assert parse_info_csv(text, "2022-2023").records.courses["02105"].content_untrusted
    assert csv.field_size_limit() == before


def fx_header() -> list[str]:
    return (
        (V1_DIR / "scraped_info_2022_2023.csv")
        .read_text(encoding="utf-8")
        .splitlines()[0]
        .split(",")
    )


# --- merge --------------------------------------------------------------------------------


def test_our_page_wins_per_offering_and_v1_fills_the_rest(
    merged: tuple[Corpus, v1.V1Data],
) -> None:
    corpus, data = merged
    ours = {(y, c) for (y, c) in corpus.courses if y in ("2025-2026", "2026-2027")}
    assert ("2022-2023", "02105") in corpus.courses  # v1 fills
    assert ("2026-2027", "KU101") in corpus.courses  # v1 fills a code we did not fetch

    # per (year, code) the page we fetched is kept: 2025-2026 has other teachers than v1's row
    def names(year: str) -> list[str]:
        return [t.name for t in corpus.courses[(year, "02105")].teachers]

    assert names("2025-2026") == ["Ole Gammel", "Eva Gammel"]
    assert names("2026-2027") == ["Philip Bille", "Inge Li Gørtz"]
    assert [t.name for t in data.courses[("2025-2026", "02105")].teachers] != names("2025-2026")
    assert names("2022-2023") == ["Philip Bille", "Inge Li Gørtz"]
    assert ("2025-2026", "02002") in ours  # ours, although v1 has a row too
    assert corpus.provenance["v1"]["used"]["offerings"] == 7  # six of 2022-2023, and KU101


def test_grades_are_merged_per_code_and_term(merged: tuple[Corpus, v1.V1Data]) -> None:
    corpus, data = merged
    assert corpus.grades[("02105", "2025-spring")].counts  # ours (Summer-2025 page)
    assert ("02105", "2026-spring") in corpus.grades  # v1 F26
    assert ("01005", "2024-autumn") in corpus.grades and corpus.grades[
        ("01005", "2024-autumn")
    ].hidden
    # our hidden marker beats v1's (unknown) all-"No data" row, and our counts beat v1's counts
    ours = GradesRecord(counts={"12": 1}, hidden=False, summary={})
    corpus2 = Corpus(tuple(YEARS), grades={("02105", "2023-spring"): ours})
    v1.merge_v1(corpus2, data)
    assert corpus2.grades[("02105", "2023-spring")] is ours
    assert ("01005", "2023-spring") in corpus2.grades  # the rest is filled


def test_evaluations_are_merged_per_code_and_semester(merged: tuple[Corpus, v1.V1Data]) -> None:
    corpus, data = merged
    # ours: 02105 F26 (2026-spring) -> v1's F26 for 02105 is not added
    assert len(corpus.evals[("02105", "2026-spring")]) == 1
    assert corpus.evals[("02105", "2026-spring")][0].title_raw.startswith("02105 Algoritmer") or (
        corpus.evals[("02105", "2026-spring")][0].term_raw is not None
    )
    # v1 only: the others
    assert ("02105", "2023-spring") in corpus.evals and ("01005", "2022-autumn") in corpus.evals
    # a 3-week period of the same semester counts as ours: v1's F23 of 02105 is skipped
    other = Corpus(tuple(YEARS))
    other.evals[("02105", "2023-jun")].append(corpus.evals[("02105", "2026-spring")][0])
    v1.merge_v1(other, data)
    assert ("02105", "2023-spring") not in other.evals and ("01005", "2023-spring") in other.evals


def test_only_requested_years_are_merged(merged: tuple[Corpus, v1.V1Data]) -> None:
    _, data = merged
    corpus = Corpus(("2025-2026",))
    v1.merge_v1(corpus, data)
    assert {y for (y, _) in corpus.courses} == {"2025-2026"}
    assert all(t.startswith(("2025-", "2026-")) for (_, t) in corpus.grades)


def test_teachers_are_linked_to_one_known_phone_book_id(merged: tuple[Corpus, v1.V1Data]) -> None:
    corpus, _ = merged
    philip = corpus.courses[("2022-2023", "02105")].teachers[0]
    assert philip.profile_url == PHONEBOOK_URL.format("53341")
    assert person_id(philip) == "dtu-53341"
    unknown = corpus.courses[("2022-2023", "01005")].teachers[0]
    assert unknown.profile_url is None and person_id(unknown).startswith("name-")
    two = {"ann": {"http://x/?id=1", "http://x/?id=2"}, "bo": {"http://x/?id=3"}}
    linked = _linked([Teacher(name="Ann", role="main"), Teacher(name="Bo", role="co")], two)
    assert [t.profile_url for t in linked] == [None, "http://x/?id=3"]


def test_one_five_ects_is_not_mistaken_for_fifteen(merged: tuple[Corpus, v1.V1Data]) -> None:
    corpus, data = merged
    data.courses[("2022-2023", "02105")] = data.courses[("2022-2023", "02105")].model_copy(
        update={"ects_raw": "15"}
    )
    ours = corpus.courses[("2026-2027", "02105")]

    def run(ects: str | None) -> Corpus:
        courses = (
            {}
            if ects is None
            else {("2026-2027", "02105"): ours.model_copy(update={"ects_raw": ects})}
        )
        other = Corpus(tuple(YEARS), courses=courses)
        v1.merge_v1(other, data)
        return other

    fixed = run("1,5")  # a page of ours says 1,5
    assert fixed.courses[("2022-2023", "02105")].ects_raw == "1,5"
    assert fixed.provenance["v1"]["used"]["ects_fixed"] == 1 and not ects_warnings(fixed)
    assert run("15").courses[("2022-2023", "02105")].ects_raw == "15"  # ours says 15: resolved
    assert not ects_warnings(run("15"))
    unresolved = run(None)  # no evidence: kept, and counted in a warning
    assert unresolved.courses[("2022-2023", "02105")].ects_raw == "15"
    assert ects_warnings(unresolved)
    assert "ECTS 15" in "".join(_validated_warnings(unresolved))


def ects_warnings(corpus: Corpus) -> list[str]:
    return [w for w in corpus.provenance["v1"]["warnings"] if "ECTS 15 that may be 1,5" in w]


def _validated_warnings(corpus: Corpus) -> list[str]:
    study_lines = {
        r["raw_value"]: r["canonical_value"]
        for r in vocabulary.seed_rows()
        if r["kind"] == vocabulary.STUDY_LINE
    }
    return validate(normalise(corpus, study_lines)).warnings


def test_names_v1_ran_together_are_split_at_known_people_or_kept_whole() -> None:
    glued = Teacher(
        name="Vibeke Rønn Kaj-Åge Henneberg", role="co", email="khen@dtu.dk"
    )  # real v1 cell: Vibeke Rønn had no contact data
    parts, unsure = split_glued(glued, {"kaj-åge henneberg"})
    assert [(t.name, t.email) for t in parts] == [
        ("Vibeke Rønn", None),
        ("Kaj-Åge Henneberg", "khen@dtu.dk"),
    ] and not unsure
    parts, unsure = split_glued(glued, {"vibeke rønn"})  # the first part is the known one
    assert [t.name for t in parts] == ["Vibeke Rønn", "Kaj-Åge Henneberg"] and not unsure
    # nobody known: one name, and no e-mail that might belong to someone else
    parts, unsure = split_glued(glued, set())
    assert [(t.name, t.email) for t in parts] == [
        ("Vibeke Rønn Kaj-Åge Henneberg", None)
    ] and unsure
    # a known whole name, a short name, or a one-word part are left alone
    assert split_glued(glued, {"vibeke rønn kaj-åge henneberg"})[1] is False
    short = Teacher(name="Anne Marie Hansen", role="main", email="a@dtu.dk")
    assert split_glued(short, {"marie hansen"}) == ([short], False)


def test_glued_names_are_counted_in_a_validation_warning(
    merged: tuple[Corpus, v1.V1Data],
) -> None:
    _, data = merged
    row = data.courses[("2022-2023", "01005")]
    data.courses[("2022-2023", "01005")] = row.model_copy(
        update={"teachers": [Teacher(name="Zed Qux Yan Wei", role="main", email="zq@dtu.dk")]}
    )
    corpus = Corpus(tuple(YEARS))
    v1.merge_v1(corpus, data)
    t = corpus.courses[("2022-2023", "01005")].teachers[0]
    assert (t.name, t.email) == ("Zed Qux Yan Wei", None)
    assert any("look like several people" in w for w in _validated_warnings(corpus))


def test_provenance_names_the_commit_every_file_and_the_known_limits(
    merged: tuple[Corpus, v1.V1Data],
) -> None:
    corpus, data = merged
    p = corpus.provenance["v1"]
    assert p["commit"] == files.COMMIT and p["repo"] == "JonatanRasmussen/dtu-course-browser"
    assert p["files"] == dict(sorted(data.file_sha256.items())) and len(p["files"]) == 13
    assert p["problems"] == [] and set(p["used"]) >= {"offerings", "grade_terms", "eval_terms"}
    assert corpus.parse["v1_info"]["ok"] == 10
    limits = " ".join(p["known_limits"])
    for needle in ("hidden", "Ikke godkendt", "January", "ECTS 1,5"):
        assert needle in limits


def test_people_get_the_portrait_url_by_name(merged: tuple[Corpus, v1.V1Data]) -> None:
    corpus, _ = merged
    study_lines = {
        r["raw_value"]: r["canonical_value"]
        for r in vocabulary.seed_rows()
        if r["kind"] == vocabulary.STUDY_LINE
    }
    rows = normalise(corpus, study_lines)
    philip = rows.persons["dtu-53341"]
    assert philip["photo_url"] and philip["photo_url"].startswith("https://orbit.dtu.dk/")
    ole = next(p for p in rows.persons.values() if p["name"] == "Ole Gammel")
    assert ole["photo_url"] is None  # no portrait known: the page falls back to initials
    assert rows.sources["v1"]["commit"] == files.COMMIT
    assert rows.sources["fetched"]["info"]  # our own fetch dates stay
    assert name_key("  Philip  BILLE ") in corpus.photos
    # history from v1, current from ours
    assert {c["academic_year"] for c in rows.courses if c["code"] == "02105"} == {
        "2022-2023", "2025-2026", "2026-2027",
    }  # fmt: skip
    assert {t["term"] for t in rows.term_stats if t["code"] == "02105"} >= {
        "2023-spring", "2025-spring", "2026-spring",
    }  # fmt: skip


# --- fetch --------------------------------------------------------------------------------


def serve(
    requests: list[str],
    tampered: AbstractSet[str] = frozenset(),
    redirect: AbstractSet[str] = frozenset(),
) -> httpx.MockTransport:
    def handler(req: httpx.Request) -> httpx.Response:
        requests.append(str(req.url))
        name = Path(req.url.path).name
        if name in redirect:
            return httpx.Response(302, headers={"location": "https://evil.example/x.csv"})
        if (V1_DIR / name).exists() and req.url.host == "raw.githubusercontent.com":
            body = (V1_DIR / name).read_bytes()
            return httpx.Response(200, content=body + b"\n" if name in tampered else body)
        return httpx.Response(404, text="404: Not Found")

    return httpx.MockTransport(handler)


async def test_fetch_v1_downloads_once_and_then_serves_from_the_store(
    tmp_path: Path, v1_pin: Pin
) -> None:
    requests: list[str] = []
    store, transport = RawStore(tmp_path), serve(requests)
    counts = await v1.fetch_v1(store, ["2022-2023"], v1_pin, transport=transport)
    assert counts == {"fetched": 7}
    assert all(
        u.startswith(
            f"https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/{files.COMMIT}/scraped_data/"
        )
        for u in requests
    )
    assert v1.load_v1(store, ["2022-2023"], v1_pin).courses
    again = await v1.fetch_v1(store, ["2022-2023"], v1_pin, transport=transport)
    assert again == {"cached": 7} and len(requests) == 7  # --no-fetch behaviour: nothing asked
    assert await v1.fetch_v1(store, ["2030-2031"], v1_pin, transport=transport) == {}


async def test_a_download_that_is_not_the_manifests_file_is_refused_and_not_stored(
    tmp_path: Path, v1_pin: Pin
) -> None:
    store = RawStore(tmp_path)
    counts = await v1.fetch_v1(
        store, ["2022-2023"], v1_pin, transport=serve([], tampered={"scraped_info_2022_2023.csv"})
    )
    assert counts == {"fetched": 6, "failed": 1}
    assert store.latest(v1_pin.url("scraped_info_2022_2023.csv")) is None  # never cached


async def test_redirects_are_not_followed(tmp_path: Path, v1_pin: Pin) -> None:
    requests: list[str] = []
    store = RawStore(tmp_path)
    counts = await v1.fetch_v1(
        store,
        ["2022-2023"],
        v1_pin,
        transport=serve(requests, redirect={"scraped_orbit_2022_2023.json"}),
    )
    assert counts == {"fetched": 6, "failed": 1}
    assert not any("evil.example" in u for u in requests)


async def test_a_cached_copy_that_changed_is_reported_by_fetch(tmp_path: Path, v1_pin: Pin) -> None:
    store, transport = RawStore(tmp_path), serve([])
    await v1.fetch_v1(store, ["2022-2023"], v1_pin, transport=transport)
    doc = store.latest(v1_pin.url("scraped_evals_E22.csv"))
    assert doc is not None
    doc.body_path.write_bytes(b"damaged")
    assert await v1.fetch_v1(store, ["2022-2023"], v1_pin, transport=transport) == {
        "cached": 6,
        "failed": 1,
    }


def test_the_raw_store_only_takes_the_v1_repository_from_its_host(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    ok = (
        "https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/"
        + "a" * 40
        + "/x.csv"
    )
    assert store.latest(ok) is None  # allowed: nothing stored yet
    for bad in (
        "https://raw.githubusercontent.com/someone/else/main/x.csv",
        "https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser-fork/x.csv",
        "https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/../../evil/x.csv",
        "http://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/x.csv",
    ):
        with pytest.raises(ValueError, match="refusing key"):
            store.latest(bad)


# --- command line -------------------------------------------------------------------------


def test_cli_takes_v1_as_a_source_and_pins_the_commit() -> None:
    args = cli._build_parser().parse_args(
        [
            "run",
            "--years",
            "2020-2021..2026-2027",
            "--sources",
            "v1,info,grades,evals",
            "--no-fetch",
        ]
    )
    assert args.sources == ["v1", "info", "grades", "evals"] and args.v1_commit == files.COMMIT
    assert len(args.years) == 7 and args.no_fetch


def test_cli_refuses_a_branch_instead_of_a_commit_and_contradicting_flags(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    raw = ["--raw-store", str(tmp_path)]
    code = cli.main(
        [*raw, "fetch", "--years", "2022-2023", "--sources", "v1", "--v1-commit", "main"]
    )
    assert code == 2 and "40-character commit SHA" in capsys.readouterr().out
    code = cli.main([*raw, "run", "--years", "2022-2023", "--sources", "v1", "--no-v1"])
    assert code == 2 and "contradicts" in capsys.readouterr().out
    assert cli._build_parser().parse_args(["run", "--years", "2022-2023", "--no-v1"]).no_v1


def test_cli_rejects_unknown_sources_and_names_v1(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = cli.main(
        ["--raw-store", str(tmp_path), "fetch", "--years", "2022-2023", "--sources", "v2"]
    )
    assert code == 2 and "v1" in capsys.readouterr().out
