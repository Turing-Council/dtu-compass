"""Copy the raw-store pages of a list of course codes (plus the archive index pages) to a new store.

    uv run python subset_raw_store.py SRC_STORE DST_STORE CODES_FILE

Used by `just seed-demo-build`. Reads SRC_STORE, never writes to it.
"""

import shutil
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from dtuca.pipeline.fetch import RawStore


def course_code(url: str, key: str) -> str | None:
    """Course code a stored page belongs to; None for pages that are not about one course."""
    parts = urlsplit(url)
    segs = [s for s in parts.path.split("/") if s]
    match (parts.hostname, segs):
        case ("kurser.dtu.dk", ["course", _, code]) | ("karakterer.dtu.dk", ["Histogram", "1", code, _]):
            return code
        case ("evaluering.dtu.dk", ["kursus", code, _]):
            return code
        case ("evaluering.dtu.dk", ["CourseSearch"]):  # a POST: the course is in the cache key
            return parse_qs(key.partition("#POST:")[2]).get("courseNumber", [""])[0] or None
    return None


def main(src: Path, dst: Path, codes_file: Path) -> None:
    codes = {
        line.split("#")[0].strip()
        for line in codes_file.read_text().splitlines()
        if line.split("#")[0].strip()
    }
    kept = 0
    for doc in RawStore(src).iter_latest():
        archive = urlsplit(doc.url).path.startswith("/archive/")
        if archive or course_code(doc.url, doc.key) in codes:
            for path in (doc.body_path, doc.body_path.with_suffix(".json")):
                target = dst / path.relative_to(src)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, target)
            kept += 0 if archive else 1
    print(f"copied {kept} pages of {len(codes)} courses to {dst}")


if __name__ == "__main__":
    main(*(Path(a) for a in sys.argv[1:4]))
