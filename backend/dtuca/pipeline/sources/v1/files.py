"""The v1 dataset: ``JonatanRasmussen/dtu-course-browser``, folder ``scraped_data/`` at a pinned
commit (issue #46). Only CSV and JSON are ever read: the binary pandas copies next to them run
code when loaded, so ``url`` refuses any other extension."""

from urllib.parse import quote

REPO = "JonatanRasmussen/dtu-course-browser"
# main at the time of import (2026-10-06). Bump on purpose; the raw store keeps older copies.
COMMIT = "8e71e43c768b61b4347f734dd4d1a636081a3b8e"
HOST = "https://raw.githubusercontent.com"
_ALLOWED_EXTENSIONS = (".csv", ".json")


def url(name: str, commit: str = COMMIT) -> str:
    if not name.endswith(_ALLOWED_EXTENSIONS) or "/" in name:
        raise ValueError(f"not a v1 CSV/JSON file name: {name!r}")
    return f"{HOST}/{REPO}/{quote(commit, safe='')}/scraped_data/{quote(name, safe='')}"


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
    """Every file a run over ``years`` reads."""
    out: list[str] = []
    for year in years:
        out += [info_name(year), archive_name(year), orbit_name(year)]
        for sem in semesters(year):
            out += [grades_name(sem), evals_name(sem)]
    return out
