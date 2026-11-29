"""URLs of the three sources (docs/rebuild/extraction/extract_pipeline.md section 1) and the
mapping from a stored URL back to the parser that reads it."""

from collections.abc import Callable
from typing import Any
from urllib.parse import quote, urlsplit

from dtuca.pipeline import parse
from dtuca.pipeline.fetch.client import FetchRequest
from dtuca.pipeline.records import ParseResult

KURSER = "https://kurser.dtu.dk"
KARAKTERER = "https://karakterer.dtu.dk"
EVALUERING = "https://evaluering.dtu.dk"


def archive_index(year: str) -> FetchRequest:
    return FetchRequest(f"{KURSER}/archive/{quote(year, safe='')}")


def archive_code_page(year: str, prefix: str) -> FetchRequest:
    return FetchRequest(
        f"{KURSER}/archive/{quote(year, safe='')}/coursecode/{quote(prefix, safe='')}"
    )


def course_page(year: str, code: str) -> FetchRequest:
    return FetchRequest(f"{KURSER}/course/{quote(year, safe='')}/{quote(code, safe='')}")


def grades_periods(year: str) -> list[str]:
    """Exam periods of an academic year, e.g. ``2026-2027`` -> Winter-2026, Summer-2027."""
    start, _, end = year.partition("-")
    return [f"Winter-{start}", f"Summer-{end}"]


def grades_page(code: str, period: str) -> FetchRequest:
    return FetchRequest(f"{KARAKTERER}/Histogram/1/{quote(code, safe='')}/{quote(period, safe='')}")


def eval_search(code: str) -> FetchRequest:
    form = {"courseNumber": code, "termUid": "", "SearchButton": "Søg"}
    return FetchRequest(f"{EVALUERING}/CourseSearch", form)


def eval_result(path: str) -> FetchRequest:
    """``path`` is the ``/kursus/{code}/{id}`` link from a search page. Anything else is
    refused: the host is a constant and scraped text only fills the path."""
    if not parse.EVAL_RESULT_PATH.fullmatch(path):
        raise ValueError(f"not an evaluation result path: {path!r}")
    return FetchRequest(f"{EVALUERING}{path}")


Parser = Callable[[str], ParseResult[Any]]


def classify(url: str) -> tuple[str, Parser] | None:
    """``(source name, parser)`` for a stored URL; None when we do not parse it."""
    parts = urlsplit(url)
    segs = [s for s in parts.path.split("/") if s]
    match (parts.hostname, segs):
        case ("kurser.dtu.dk", ["archive", _]):
            return "archive", parse.parse_archive_index
        case ("kurser.dtu.dk", ["archive", _, "coursecode", _]):
            return "archive", parse.parse_archive_code_page
        case ("kurser.dtu.dk", ["course", _, _]):
            return "info", parse.parse_course_page
        case ("karakterer.dtu.dk", ["Histogram", "1", _, _]):
            return "grades", parse.parse_grades_page
        case ("evaluering.dtu.dk", ["CourseSearch"]):
            return "evals", parse.parse_eval_search
        case ("evaluering.dtu.dk", ["kursus", _, _]):
            return "evals", parse.parse_eval_result
    return None
