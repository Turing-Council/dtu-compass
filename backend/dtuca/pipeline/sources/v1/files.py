"""The v1 dataset: ``JonatanRasmussen/dtu-course-browser``, folder ``scraped_data/`` at a pinned
commit (issue #46). Only CSV and JSON are ever read: the binary pandas copies next to them run
code when loaded, so ``url`` refuses any other extension.

``manifest.json`` is the list of files a run expects and the sha256 of each at the pinned
commit. Every file is checked against it when it is downloaded and again when it is loaded, so a
moved branch, a rewritten history or a damaged cache can never change a release unnoticed. To
bump the commit: fetch the files, hash them (``load_v1(...).file_sha256``) and replace the
manifest together with ``COMMIT``.
"""

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote

REPO = "JonatanRasmussen/dtu-course-browser"
HOST = "https://raw.githubusercontent.com"
_ALLOWED_EXTENSIONS = (".csv", ".json")
_SHA1 = re.compile(r"[0-9a-f]{40}")
_MANIFEST = Path(__file__).with_name("manifest.json")


def check_commit(commit: str) -> str:
    """A full commit SHA: a branch or tag name could move under a cache that never expires."""
    if not _SHA1.fullmatch(commit):
        raise ValueError(f"not a 40-character commit SHA: {commit!r}")
    return commit


def url(name: str, commit: str) -> str:
    if not name.endswith(_ALLOWED_EXTENSIONS) or "/" in name:
        raise ValueError(f"not a v1 CSV/JSON file name: {name!r}")
    return f"{HOST}/{REPO}/{check_commit(commit)}/scraped_data/{quote(name, safe='')}"


@dataclass(frozen=True)
class Pin:
    """A commit and the sha256 of every file we expect from it."""

    commit: str
    files: Mapping[str, str]

    def __post_init__(self) -> None:
        check_commit(self.commit)

    def url(self, name: str) -> str:
        return url(name, self.commit)

    def expected(self, years: list[str]) -> list[str]:
        """The files of ``years`` that v1 has (the manifest lists exactly those)."""
        return [n for n in names_for(years) if n in self.files]


# v1's final website table (all derived metrics per course), the reference of the parity report
# (DQ-02). Not part of the manifest (that lists ``scraped_data/``): downloaded by
# ``pipeline parity`` and checked against this hash, which belongs to ``COMMIT``.
REFERENCE_PATH = "website/static/csv_files/course_df.csv"
REFERENCE_SHA256 = "72e07b9f79ad29fccd53f826f532d52c9c2a89dbe4b2a060be38c23cf8f53447"


def reference_url(commit: str) -> str:
    return f"{HOST}/{REPO}/{check_commit(commit)}/{REFERENCE_PATH}"


def pinned() -> Pin:
    data = json.loads(_MANIFEST.read_text(encoding="utf-8"))
    return Pin(data["commit"], data["files"])


def pin_for(commit: str) -> Pin:
    """The pin of ``commit``; only the commit of the committed manifest can be verified."""
    pin = pinned()
    if check_commit(commit) != pin.commit:
        raise ValueError(
            f"no manifest for commit {commit}: only {pin.commit} can be verified "
            "(update sources/v1/manifest.json to change the commit)"
        )
    return pin


COMMIT = pinned().commit


def semesters(year: str) -> list[str]:
    """``2020-2021`` -> ``E20``, ``F21`` (v1 names semesters like this)."""
    start = int(year[:4])
    return [f"E{start % 100:02d}", f"F{(start + 1) % 100:02d}"]


def _under(year: str) -> str:
    return year.replace("-", "_")


def info_name(year: str) -> str:
    return f"scraped_info_{_under(year)}.csv"


def archive_name(year: str) -> str:
    return f"archived_courses_{_under(year)}.json"


def orbit_name(year: str) -> str:
    return f"scraped_orbit_{_under(year)}.json"


def grades_name(semester: str) -> str:
    return f"scraped_grades_{semester}.csv"


def evals_name(semester: str) -> str:
    return f"scraped_evals_{semester}.csv"


def names_for(years: list[str]) -> list[str]:
    """Every file a run over ``years`` could read."""
    out: list[str] = []
    for year in years:
        out += [info_name(year), archive_name(year), orbit_name(year)]
        for sem in semesters(year):
            out += [grades_name(sem), evals_name(sem)]
    return out
