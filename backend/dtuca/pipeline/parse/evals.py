"""evaluering.dtu.dk search and result pages."""

import re

from dtuca.pipeline.parse.common import collapse, node_text, parse_html
from dtuca.pipeline.records import (
    EvalAnswer,
    EvalQuestion,
    EvalResultRecord,
    EvalSearchEntry,
    EvalSearchRecord,
    ParseResult,
)

_NO_RESULTS_MARKER = "Ingen kurser matchede"
# PIPE-05(a): the only answer scales the post-2019 questionnaire uses (page order).
_SCALES = (
    ("helt uenig", "uenig", "hverken eller", "enig", "helt enig"),
    ("meget mindre", "noget mindre", "det samme", "noget mere", "meget mere"),
)
# Scraped hrefs never choose host or path: only this exact shape is accepted and the URL is
# built from a constant base (fetch/sources.py).
EVAL_RESULT_PATH = re.compile(r"/kursus/[A-Za-z0-9]+/[0-9]+")
COUNT_TOLERANCE = 2  # PIPE-05(a): sums may differ from the stated responses by up to 2


def parse_eval_search(html: str) -> ParseResult[EvalSearchRecord]:
    tree = parse_html(html)
    entries: list[EvalSearchEntry] = []
    code: str | None = None
    for row in tree.css("div.ResultsPublicRow"):
        a = row.css_first("a[href]")
        term = row.css_first("div.Term")
        if a is None or term is None:
            continue
        path = a.attributes.get("href") or ""
        if not EVAL_RESULT_PATH.fullmatch(path):
            continue
        evaluation_id = path.rstrip("/").rsplit("/", 1)[-1]
        number = row.css_first("div.CourseNumber")
        code = code or (node_text(number) if number else None)
        title = row.css_first("div.CourseTitle")
        entries.append(
            EvalSearchEntry(
                term_raw=collapse(term.text()),
                evaluation_id=evaluation_id,
                path=path,
                title=node_text(title) if title else None,
            )
        )
    if entries:
        return ParseResult(EvalSearchRecord(course_code=code, no_results=False, entries=entries))
    if tree.css_first("#Results") is not None:  # single evaluation: the result page itself
        inline = parse_eval_result(html)
        if inline.record is None:
            return ParseResult(
                error=f"single-result search page: {inline.error}", dropped=inline.dropped
            )
        return ParseResult(
            EvalSearchRecord(
                course_code=inline.record.title_raw.partition(" ")[0] or None,
                no_results=False,
                entries=[],
                inline_result=inline.record,
            )
        )
    if _NO_RESULTS_MARKER in tree.text():
        return ParseResult(EvalSearchRecord(course_code=None, no_results=True, entries=[]))
    return ParseResult(error="unrecognised search page (neither results nor 'no match' notice)")


def parse_eval_result(html: str) -> ParseResult[EvalResultRecord]:
    tree = parse_html(html)
    results = tree.css_first("#Results")
    if results is None:
        return ParseResult(error="no #Results block")
    heading = results.css_first("h2")
    title = collapse(heading.text()).removeprefix("Resultater :").strip() if heading else ""
    questions: list[EvalQuestion] = []
    for wrap in results.css("div.ResultCourseModelWrapper"):
        position = wrap.css_first("div.FinalEvaluation_Result_QuestionPositionColumn")
        text = wrap.css_first("div.FinalEvaluation_QuestionText")
        footer = wrap.css_first("div.CourseSchemaResultFooter")
        labels = [collapse(o.text()) for o in wrap.css("div.FinalEvaluation_Result_OptionColumn")]
        raw_counts = [collapse(c.text()) for c in wrap.css("div.Answer_Result_Background")]
        responses = (collapse(footer.text()).split(" ")[0] if footer else "").replace(".", "")
        if position is None or text is None or not responses.isdecimal():
            return ParseResult(error="question block without position, text or response total")
        if len(labels) != len(raw_counts) or not all(c.isdecimal() for c in raw_counts):
            return ParseResult(error=f"question {collapse(position.text())}: unreadable counts")
        questions.append(
            EvalQuestion(
                position=collapse(position.text()),
                text=collapse(text.text()),
                answers=[
                    EvalAnswer(label=lb, count=int(c))
                    for lb, c in zip(labels, raw_counts, strict=True)
                ],
                responses=int(responses),
            )
        )
    if not questions:
        return ParseResult(error="no questions")
    for q in questions:  # PIPE-05(a): drop the whole term on a mismatch
        if tuple(a.label.lower() for a in q.answers) not in _SCALES:
            return ParseResult(
                error=f"question {q.position}: answer labels do not match", dropped=True
            )
        total = sum(a.count for a in q.answers)
        if abs(total - q.responses) > COUNT_TOLERANCE:
            return ParseResult(
                error=f"question {q.position}: counts sum to {total}, page says {q.responses}",
                dropped=True,
            )
    selected = tree.css_first("option[selected]")
    period = collapse(selected.attributes.get("value") or "") if selected else ""
    return ParseResult(
        EvalResultRecord(
            title_raw=title,
            # the exact period code ("F-26-13"); the title word ("F26") loses the 13/3-week split
            term_raw=period or (title.rsplit(" ", 1)[-1] if " " in title else None),
            questions=questions,
        )
    )
