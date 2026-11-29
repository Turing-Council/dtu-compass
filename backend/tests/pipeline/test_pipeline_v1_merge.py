"""Loading the v1 files from the raw store and merging them under our own fetch."""

import hashlib
from collections.abc import Callable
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
from dtuca.pipeline.sources.v1.load import PHONEBOOK_URL, _linked

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]
V1_DIR = Path(__file__).parents[1] / "fixtures" / "v1"


@pytest.fixture
def merged(
    pipeline_store: RawStore, add_v1: Callable[[RawStore], None]
) -> tuple[Corpus, v1.V1Data]:
    """Our saved pages (see conftest ``pipeline_store``) with the v1 excerpts merged under them."""
    add_v1(pipeline_store)
    corpus = load_corpus(pipeline_store, YEARS)
    data = v1.load_v1(pipeline_store, YEARS)
    v1.merge_v1(corpus, data)
    return corpus, data


# --- load ---------------------------------------------------------------------------------


def test_load_v1_parses_the_stored_files_and_keeps_their_hashes(v1_store: RawStore) -> None:
    data = v1.load_v1(v1_store, ["2022-2023"])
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
    for name, digest in data.file_sha256.items():
        assert digest == hashlib.sha256((V1_DIR / name).read_bytes()).hexdigest()
    assert (data.parse["v1_info"]["ok"], data.parse["v1_info"]["failed"]) == (6, 0)
    assert (data.parse["v1_grades"]["ok"], data.parse["v1_grades"]["skipped"]) == (5, 5)
    assert data.parse["v1_evals"]["ok"] == 4
    assert data.missing == []


def test_load_v1_without_any_stored_file_says_what_to_do(tmp_path: Path) -> None:
    with pytest.raises(v1.V1Missing, match="without --no-fetch"):
        v1.load_v1(RawStore(tmp_path), ["2022-2023"])


def test_files_v1_does_not_have_are_listed_not_fatal(v1_store: RawStore) -> None:
    data = v1.load_v1(v1_store, ["2022-2023", "2023-2024"])
    assert "scraped_info_2023_2024.csv" in data.missing and data.courses


def test_a_broken_file_fails_that_source_only(v1_store: RawStore) -> None:
    url = files.url("scraped_grades_F23.csv")
    v1_store.save(url, url, b"COURSE,nothing\n02105,1\n", 200)
    data = v1.load_v1(v1_store, ["2022-2023"])
    assert data.parse["v1_grades"]["failed"] == 1 and data.courses
    assert any("missing columns" in msg for (_, msg) in data.parse_errors)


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
    record = data.courses[("2022-2023", "02105")].model_copy(update={"ects_raw": "15"})
    data.courses[("2022-2023", "02105")] = record
    ours = corpus.courses[("2026-2027", "02105")].model_copy(update={"ects_raw": "1,5"})
    other = Corpus(tuple(YEARS), courses={("2026-2027", "02105"): ours})
    v1.merge_v1(other, data)
    assert other.courses[("2022-2023", "02105")].ects_raw == "1,5"
    assert other.provenance["v1"]["used"]["ects_fixed"] == 1


def test_provenance_names_the_commit_and_every_file(merged: tuple[Corpus, v1.V1Data]) -> None:
    corpus, data = merged
    p = corpus.provenance["v1"]
    assert p["commit"] == files.COMMIT and p["repo"] == "JonatanRasmussen/dtu-course-browser"
    assert p["files"] == dict(sorted(data.file_sha256.items())) and len(p["files"]) == 13
    assert "scraped_info_2021_2022.csv" in p["files_not_in_v1"]
    assert set(p["used"]) >= {"offerings", "grade_terms", "eval_terms"}
    assert corpus.parse["v1_info"]["ok"] == 10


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


async def test_fetch_v1_downloads_once_and_then_serves_from_the_store(tmp_path: Path) -> None:
    requests: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        requests.append(str(req.url))
        path = Path(req.url.path)
        if (V1_DIR / path.name).exists() and req.url.host == "raw.githubusercontent.com":
            return httpx.Response(200, content=(V1_DIR / path.name).read_bytes())
        return httpx.Response(404, text="404: Not Found")

    store = RawStore(tmp_path)
    transport = httpx.MockTransport(handler)
    counts = await v1.fetch_v1(store, ["2022-2023"], transport=transport)
    assert counts == {"fetched": 7}
    assert all(
        u.startswith(
            f"https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/{files.COMMIT}/scraped_data/"
        )
        for u in requests
    )
    assert v1.load_v1(store, ["2022-2023"]).courses
    again = await v1.fetch_v1(store, ["2022-2023"], transport=transport)
    assert again == {"cached": 7} and len(requests) == 7  # --no-fetch behaviour: nothing asked

    counts = await v1.fetch_v1(store, ["2023-2024"], transport=transport)
    assert counts == {"fetched": 7, "http_error": 7}  # v1 has none of them in the fixtures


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


def test_cli_rejects_unknown_sources_and_names_v1(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = cli.main(
        ["--raw-store", str(tmp_path), "fetch", "--years", "2022-2023", "--sources", "v2"]
    )
    assert code == 2 and "v1" in capsys.readouterr().out
