"""Pure parsers: ``html: str -> ParseResult[Record]``. Failure is a value, never an exception."""

from dtuca.pipeline.parse.archive import parse_archive_code_page, parse_archive_index
from dtuca.pipeline.parse.course import parse_course_page
from dtuca.pipeline.parse.evals import EVAL_RESULT_PATH, parse_eval_result, parse_eval_search
from dtuca.pipeline.parse.grades import parse_grades_page

__all__ = [
    "EVAL_RESULT_PATH",
    "parse_archive_code_page",
    "parse_archive_index",
    "parse_course_page",
    "parse_eval_result",
    "parse_eval_search",
    "parse_grades_page",
]
