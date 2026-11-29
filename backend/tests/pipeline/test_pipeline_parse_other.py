from collections.abc import Callable
from typing import Any

import pytest

from dtuca.pipeline import parse
from dtuca.pipeline.parse.evals import COUNT_TOLERANCE
from dtuca.pipeline.records import ParseResult

Fx = Callable[[str], str]


def test_archive_index_lists_prefixes_including_letters(fx: Fx) -> None:
    r = parse.parse_archive_index(fx("archive_index_2026-2027.html")).record
    assert r is not None
    assert r.prefixes[:3] == ["01", "02", "10"]
    assert {"KU", "LY", "MA"} <= set(r.prefixes)
    assert len(r.prefixes) == len(set(r.prefixes))


def test_archive_code_page(fx: Fx) -> None:
    r = parse.parse_archive_code_page(fx("archive_coursecode_KU_2026-2027.html")).record
    assert r is not None
    assert r.courses[0].code == "KU002" and r.courses[0].title == "Human Biology"
    first = parse.parse_archive_code_page(fx("archive_coursecode_01_2026-2027.html")).record
    assert first is not None and first.courses[0].code == "01001" and len(first.courses) > 20


def test_grades_seven_step_scale(fx: Fx) -> None:
    r = parse.parse_grades_page(fx("grades_02105_Summer-2025.html")).record
    assert r is not None and not r.hidden
    assert r.counts == {
        "12": 102,
        "10": 84,
        "7": 119,
        "4": 73,
        "02": 26,
        "00": 51,
        "-3": 1,
        "Ej mødt": 32,
    }
    assert r.summary["Antal tilmeldte"] == "488"
    assert r.summary["Eksamensgennemsnit"].startswith("7,1")


def test_grades_pass_fail_course(fx: Fx) -> None:
    r = parse.parse_grades_page(fx("grades_62024_Summer-2025_pass_fail.html")).record
    assert r is not None
    assert r.counts == {"Bestået": 57, "Ikke bestået": 0}
    assert r.summary["Eksamensgennemsnit"] == "Intet eksamensgennemsnit"


def test_grades_mixed_labels_keep_raw_labels(fx: Fx) -> None:
    r = parse.parse_grades_page(fx("grades_KU002_Winter-2025_mixed_labels.html")).record
    assert r is not None
    assert r.counts["Ikke bestået"] == 1 and r.counts["Bestået"] == 0 and r.counts["-3"] == 1
    assert list(r.counts)[-1] == "Ej mødt"


def test_grades_hidden_when_three_or_fewer_students(fx: Fx) -> None:
    r = parse.parse_grades_page(fx("grades_01005_Winter-2024_hidden.html")).record
    assert r is not None and r.hidden and r.counts == {}
    assert r.summary["Antal tilmeldte"] == "2"


def test_grades_404_page_is_a_failure_value(fx: Fx) -> None:
    result = parse.parse_grades_page(fx("grades_02105_Summer-2027_404.html"))
    assert not result.ok and result.error is not None and "not found" in result.error


def test_eval_search_with_results(fx: Fx) -> None:
    r = parse.parse_eval_search(fx("evals_search_02105.html")).record
    assert r is not None and not r.no_results and r.course_code == "02105"
    assert [(e.term_raw, e.evaluation_id) for e in r.entries][-1] == ("F-26-13", "361181")
    assert r.entries[0].path == "/kursus/02105/256615"


def test_eval_search_without_evaluations(fx: Fx) -> None:
    r = parse.parse_eval_search(fx("evals_search_KU002_no_results.html")).record
    assert r is not None and r.no_results and r.entries == []


def test_eval_search_for_a_course_with_a_single_evaluation_returns_the_result_inline(
    fx: Fx,
) -> None:
    r = parse.parse_eval_search(fx("evals_search_27030_single_result.html")).record
    assert r is not None and not r.no_results and r.entries == []
    assert r.course_code == "27030"
    assert r.inline_result is not None and r.inline_result.term_raw == "F-26-13"
    assert len(r.inline_result.questions) >= 5


def test_eval_result_questions(fx: Fx) -> None:
    r = parse.parse_eval_result(fx("evals_02105_361181_F26.html")).record
    assert r is not None
    assert (r.title_raw, r.term_raw) == ("02105 Algoritmer og datastrukturer 1 F26", "F-26-13")
    assert [q.position for q in r.questions] == ["1.1", "1.2", "1.3", "1.4", "1.5", "2.1"]
    q = r.questions[0]
    assert q.text == "jeg har lært meget i dette kursus."
    assert [(a.label, a.count) for a in q.answers] == [
        ("Helt uenig", 1),
        ("Uenig", 1),
        ("Hverken eller", 10),
        ("Enig", 41),
        ("Helt enig", 33),
    ]
    assert q.responses == 86
    assert r.questions[-1].answers[0].label == "Meget mindre"


def test_eval_result_tolerates_off_by_two_but_drops_the_term_beyond(fx: Fx) -> None:
    html = fx("evals_02105_361181_F26.html")
    marker = "<span>1</span>\n            </div>"  # first answer count of 1.1
    assert marker in html
    ok = html.replace(marker, f"<span>{1 + COUNT_TOLERANCE}</span>\n            </div>", 1)
    assert parse.parse_eval_result(ok).ok
    bad = html.replace(marker, f"<span>{1 + COUNT_TOLERANCE + 1}</span>\n            </div>", 1)
    result = parse.parse_eval_result(bad)
    assert not result.ok and result.error is not None and "counts sum to" in result.error


def test_eval_result_drops_the_term_on_label_mismatch(fx: Fx) -> None:
    html = fx("evals_02105_361181_F26.html").replace("Hverken eller", "Maaske", 1)
    result = parse.parse_eval_result(html)
    assert not result.ok and result.error is not None and "labels" in result.error


@pytest.mark.parametrize(
    "parser",
    [
        parse.parse_archive_index,
        parse.parse_archive_code_page,
        parse.parse_course_page,
        parse.parse_grades_page,
        parse.parse_eval_search,
        parse.parse_eval_result,
    ],
)
@pytest.mark.parametrize(
    "junk", ["", "not html at all", "<html><body><table></table></body>", "<<<>>>"]
)
def test_parsers_return_failure_values_on_junk(
    parser: Callable[[str], ParseResult[Any]], junk: str
) -> None:
    result = parser(junk)
    assert not result.ok and result.error


def test_eval_result_term_keeps_the_full_period_code_and_falls_back_to_the_title(fx: Fx) -> None:
    r22 = parse.parse_eval_result(fx("evals_02105_256615_F22.html")).record
    assert r22 is not None and r22.term_raw == "F-22-13"
    html = fx("evals_02105_361181_F26.html").replace(" selected>", ">")
    fallback = parse.parse_eval_result(html).record
    assert fallback is not None and fallback.term_raw == "F26"


@pytest.mark.parametrize(
    "href",
    [
        "@evil.example/kursus/1/2",
        "@../kursus/1/2",
        "https://evaluering.dtu.dk/kursus/02105/1",
        "//evil.example/kursus/02105/1",
        "/kursus/02105/1/../../x",
        "/kursus/02105/12abc",
        "/other/02105/1",
    ],
)
def test_eval_search_ignores_result_links_that_are_not_plain_kursus_paths(href: str) -> None:
    html = (
        '<div class="ResultsPublicRow"><a href="/kursus/02105/256615">'
        '<div class="Term">F-22-13</div>'
        '<div class="CourseNumber">02105</div></a></div>'
        f'<div class="ResultsPublicRow"><a href="{href}"><div class="Term">F-23-13</div></a></div>'
    )
    r = parse.parse_eval_search(html).record
    assert r is not None
    assert [e.path for e in r.entries] == ["/kursus/02105/256615"]


def test_eval_search_with_only_bad_links_is_a_failure_value() -> None:
    html = (
        '<div class="ResultsPublicRow"><a href="@evil.example/kursus/1/2">'
        '<div class="Term">F</div></a></div>'
    )
    assert not parse.parse_eval_search(html).ok


def test_rule_drops_are_marked_separately_from_parser_failures(fx: Fx) -> None:
    mismatch = fx("evals_02105_361181_F26.html").replace("Hverken eller", "Maaske", 1)
    assert parse.parse_eval_result(mismatch).dropped
    assert not parse.parse_eval_result("<html></html>").dropped
    assert not parse.parse_grades_page("").dropped


def test_archive_ignores_codes_and_prefixes_that_could_alter_a_url() -> None:
    page = (
        '<table class="table"><tr><td>../x</td><td>bad</td></tr>'
        "<tr><td>01001</td><td>ok</td></tr><tr><td>a/b</td><td>bad</td></tr></table>"
    )
    r = parse.parse_archive_code_page(page).record
    assert r is not None and [c.code for c in r.courses] == ["01001"]
    index = (
        '<a href="/archive/2026-2027/coursecode/01">1</a>'
        '<a href="/archive/2026-2027/coursecode/..%2Fx">x</a>'
    )
    idx = parse.parse_archive_index(index).record
    assert idx is not None and idx.prefixes == ["01"]
