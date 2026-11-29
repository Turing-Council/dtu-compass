"""v1 parity (DQ-02): the committed reference set, the explainers, the report.

The fixture in tests/fixtures/parity/ is the 50-course reference set (v1's rows and our terms
for them, written by ``pipeline parity --write-fixture`` from a release built from v1's files);
CI compares it without a database or the network. docs/parity/report.* is that same comparison.
"""

import hashlib
import json
import random
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx

from dtuca.catalogue.payloads import build_course_stats as real_stats
from dtuca.catalogue.snapshot import SnapshotData, TermStatRec
from dtuca.domain.metrics import GradeCounts
from dtuca.domain.terms import parse_term
from dtuca.pipeline import parity as p
from dtuca.pipeline.sources.v1 import files

FIXTURE = Path(__file__).parents[1] / "fixtures" / "parity"
DOCS = Path(__file__).parents[3] / "docs" / "parity"


def fixture_report() -> p.Report:
    return p.report_from_fixture(FIXTURE)


# --- the reference set -------------------------------------------------------------------------


def test_every_difference_in_the_reference_set_is_equal_or_explained() -> None:
    report = fixture_report()
    assert report.unexplained == []
    assert len(report.courses) == p.SAMPLE_SIZE == 50
    total = p.EQUAL, p.EXPLAINED, p.UNEXPLAINED
    assert sum(report.count(s) for s in total) == 50 * len(p.METRICS)
    assert report.count(p.EQUAL) > report.count(p.EXPLAINED) > 0


def test_the_set_is_the_mix_the_issue_asks_for() -> None:
    cats = {c for r in fixture_report().courses for c in r.categories}
    assert {
        "big_bsc",
        "msc",
        "pass_fail",
        "letter_code",
        "renamed_backfill",
        "chain_backfill",
        "low_votes",
        "three_week",
        "zero_fail",
        "no_grade_data",
        "decimal_ects",
    } <= cats


def test_the_committed_report_is_current() -> None:
    """docs/parity/report.* is this code on this fixture, byte for byte: change a formula, an
    explainer or the selection and it must be regenerated (see the report's header)."""
    report = fixture_report()
    assert p.report_json(report) == (DOCS / "report.json").read_text(encoding="utf-8")
    assert p.report_markdown(report) == (DOCS / "report.md").read_text(encoding="utf-8")


def test_selection_is_deterministic_and_does_not_depend_on_input_order() -> None:
    data = SnapshotData.model_validate_json((FIXTURE / "release.json").read_text(encoding="utf-8"))
    ours = p.derive_all(data)
    reference, _ = p.load_reference_file(FIXTURE / "reference.csv")
    first = p.select_courses(ours, reference, 20)
    items = list(ours.items())
    random.Random(1).shuffle(items)  # noqa: S311 (a reproducible order, not a secret)
    assert p.select_courses(dict(items), reference, 20) == first
    assert len(first) == 20 and set(first) <= set(ours)


def test_a_formula_bug_is_never_absorbed_by_a_data_difference(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Inject a bug (average grade + 0.7): every cell it touches must stay UNEXPLAINED."""
    monkeypatch.setattr(p, "build_course_stats", buggy_stats)
    cells = [
        m
        for c in fixture_report().courses
        for m in c.results
        if m.metric == "avg_grade" and m.ours not in (None, p.PF_ONLY)
    ]
    assert len(cells) > 20 and {m.status for m in cells} == {p.UNEXPLAINED}


def buggy_stats(terms: Any) -> Any:
    """``build_course_stats`` with the average grade 0.7 too high."""
    stats = real_stats(terms)
    g = stats.grade
    if g.average is None:
        return stats
    return stats.model_copy(update={"grade": replace(g, average=round(g.average + 0.7, 2))})


# --- reading v1's table ------------------------------------------------------------------------


def row(**kw: str) -> dict[str, str]:
    return {"COURSE": "02105", "NAME": "Algorithms", **kw}


def test_reference_row_reads_v1_vocabulary() -> None:
    r = p.reference_row(
        row(
            AVERAGE_GRADE="Pass/Fail",
            PERCENT_FAILED="No data",
            ECTS_POINTS="0",
            STUDENTS_PER_SEMESTER="0",
            TOTAL_STUDENTS="0",
            TOTAL_SEMESTERS="0",
            LEARNING_VOTES="200",
            WORKLOAD_4_STAR="30",
            WORKLOAD_5_STAR="20",
        )
    )
    v = r.values
    assert v["avg_grade"] == p.PF_ONLY and v["fail_pct"] is None
    assert v["ects"] is None and v["students_per_term"] is None and v["total_students"] is None
    assert v["terms_run"] == 0
    assert v["overworked_pct"] == 25.0  # v1: (4 + 5 star) / LEARNING votes
    assert p.reference_row(row(AVERAGE_GRADE="5.49", ECTS_POINTS="7.5")).values["avg_grade"] == 5.49


def test_pinned_reference_download_is_verified(tmp_path: Path) -> None:
    body = b"COURSE\n02105\n"
    cache = tmp_path / "v1-reference" / "course_df.csv"
    with respx.mock(assert_all_called=False) as mock:
        route = mock.get(files.reference_url(files.COMMIT)).mock(
            return_value=httpx.Response(200, content=body)
        )
        with pytest.raises(ValueError, match="not the pinned"):
            p.fetch_reference(cache)
        assert route.called and not cache.exists()  # a download that fails the hash is not kept
    assert files.reference_url(files.COMMIT).endswith(files.REFERENCE_PATH)
    with pytest.raises(ValueError, match="commit SHA"):
        files.reference_url("main")  # a moving name could change the reference unnoticed


def test_cached_reference_with_the_right_hash_needs_no_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    body = b"COURSE\n02105\n"
    monkeypatch.setattr(files, "REFERENCE_SHA256", hashlib.sha256(body).hexdigest())
    cache = tmp_path / "course_df.csv"
    cache.write_bytes(body)
    with respx.mock(assert_all_called=False):  # any request would raise: nothing is mocked
        assert p.fetch_reference(cache) == cache


# --- one course: equal, explained, unexplained -------------------------------------------------


def term(
    name: str,
    grades: tuple[int, ...] | None,
    *,
    workload: tuple[int, ...] | None = None,
    learning: tuple[int, ...] | None = None,
    inherited: str | None = None,
    hidden: bool = False,
) -> TermStatRec:
    evals = None
    if workload or learning:
        evals = {"learning": learning, "workload": workload}
    return TermStatRec.model_validate(
        {
            "code": "02105",
            "term": name,
            "grade_counts": grades,
            "grades_hidden": hidden,
            "eval_counts": evals,
            "inherited_from_code": inherited,
        }
    )


def derive(*terms: TermStatRec, **kw: Any) -> p.Ours:
    return p.derive("02105", terms, **{"ects": 5.0, "v1_input": True, **kw})


def table(ours: p.Ours, **overrides: str) -> dict[str, str]:
    """A v1 row that agrees with ``ours`` on everything, then ``overrides``."""
    c, v = ours.counts, ours.values
    base: dict[str, str] = {
        "ECTS_POINTS": str(v["ects"]),
        "AVERAGE_GRADE": "No data" if v["avg_grade"] is None else str(v["avg_grade"]),
        "PERCENT_PASSED": "No data" if v["pass_pct"] is None else str(v["pass_pct"]),
        "PERCENT_FAILED": "No data" if v["fail_pct"] is None else str(v["fail_pct"]),
        "PERCENT_ABSENT": "No data" if v["absent_pct"] is None else str(v["absent_pct"]),
        "TOTAL_STUDENTS": str(c.total),
        "STUDENTS_PER_SEMESTER": str(v["students_per_term"] or 0),
        "TOTAL_SEMESTERS": str(v["terms_run"]),
        "GRADE_12": str(c.g12),
        "GRADE_7": str(c.g7),
        "GRADE_00": str(c.g00),
        "PASSED": str(c.passed),
        "FAILED": str(c.failed),
        "ABSENT": str(c.absent),
        "LEARNING_VOTES": str(v["learning_votes"]),
        "WORKLOAD_VOTES": str(v["workload_votes"]),
        "RATING_VOTES": str(v["rating_votes"]),
    }
    for sem_term in ours.terms:
        parsed = parse_term(sem_term.term)
        assert parsed is not None
        sem = parsed.semester_code
        base[f"{sem}_TOTAL_STUDENTS"] = str(sum(sem_term.grade_counts or ()))
        learning = sem_term.eval_counts.learning if sem_term.eval_counts else None
        base[f"{sem}_LEARNING_VOTES"] = str(sum(learning or ()))
    return {**base, **overrides}


def compare(ours: p.Ours, **overrides: str) -> dict[str, p.MetricResult]:
    result = p.compare_course(ours, p.reference_row(row(**table(ours, **overrides))))
    return {m.metric: m for m in result.results}


G1 = (5, 0, 10, 0, 0, 5, 0, 0, 0, 2)  # 12 x5, 7 x10, 00 x5, absent 2
G2 = (4, 0, 8, 0, 0, 6, 0, 0, 0, 1)


def test_values_within_one_unit_of_the_last_digit_are_equal() -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", G2))
    r = compare(ours, AVERAGE_GRADE=str(ours.values["avg_grade"] + 0.01), PERCENT_FAILED="99.9")
    assert r["avg_grade"].status == p.EQUAL
    assert r["fail_pct"].status == p.UNEXPLAINED  # 99.9 is far off: nothing explains it
    assert all(m.status == p.EQUAL for k, m in r.items() if k != "fail_pct")


def test_a_difference_nothing_reproduces_stays_unexplained() -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", G2))
    result = compare(ours, AVERAGE_GRADE="1.23")
    assert result["avg_grade"].status == p.UNEXPLAINED and result["avg_grade"].reasons == ()
    assert [m for m in result.values() if m.status != p.EQUAL] == [result["avg_grade"]]


def test_bug09_overworked_uses_workload_not_learning_votes() -> None:
    workload = (2, 3, 5, 6, 4)  # 20 votes, 10 overworked: 50.0 %
    ours = derive(term("2025-autumn", G1, workload=workload, learning=(8, 8, 8, 8, 8)))
    assert ours.values["overworked_pct"] == 50.0
    v1 = compare(ours, LEARNING_VOTES="40", WORKLOAD_4_STAR="6", WORKLOAD_5_STAR="4")[
        "overworked_pct"
    ]
    assert (v1.status, v1.reasons) == (p.EXPLAINED, ("bug09_overworked_denominator",))
    assert v1.reference == 25.0 and "of 20 workload votes" in v1.detail


def test_bug11_decimal_ects_read_as_ten_times() -> None:
    ours = derive(term("2025-autumn", G1), ects=1.5)
    r = compare(ours, ECTS_POINTS="15")["ects"]
    assert (r.status, r.reasons) == (p.EXPLAINED, ("bug11_decimal_ects",))
    assert compare(ours, ECTS_POINTS="2")["ects"].status == p.UNEXPLAINED


def test_bug13_more_absent_counts_only_for_pages_we_fetched() -> None:
    more_absent = (5, 0, 10, 0, 0, 5, 0, 0, 0, 4)  # v1 counted 2 absent, 2 'Ikke godkendt' lost
    v1 = {
        "ABSENT": "2",
        "TOTAL_STUDENTS": "22",
        "E25_TOTAL_STUDENTS": "22",
        "PERCENT_ABSENT": "9.1",
        "PERCENT_PASSED": "68.2",
    }
    live = derive(term("2025-autumn", more_absent), v1_input=False)
    for metric in ("absent_pct", "pass_pct", "total_students"):
        assert compare(live, **v1)[metric].reasons == ("bug13_absent_undercount",), metric
    # With v1's own scraped file as the input the undercount is the input's, not a difference.
    from_v1 = derive(term("2025-autumn", more_absent), v1_input=True)
    assert compare(from_v1, **v1)["absent_pct"].reasons == ("v1_table_vs_scraped_input",)


def test_bug13_explainer_needs_every_other_count_to_match() -> None:
    ours = derive(term("2025-autumn", G1), v1_input=False)
    r = p.reference_row(row(**table(ours, ABSENT="1", GRADE_12="4")))
    assert p._explain_absent("absent_pct", ours, r) is None  # a 12 is missing too: not only absent
    r = p.reference_row(row(**table(ours, ABSENT="1")))
    assert p._explain_absent("absent_pct", ours, r) is not None


def test_bug19_hidden_grades_are_not_a_number() -> None:
    ours = derive(term("2025-autumn", None, hidden=True))
    assert ours.state == "hidden" and ours.values["fail_pct"] is None
    r = compare(ours, PERCENT_FAILED="0.0")["fail_pct"]  # v1 showed the course as 0% fail
    assert (r.status, r.reasons) == (p.EXPLAINED, ("bug19_hidden_not_no_data",))


def test_cat04_absent_only_course_is_no_data_not_pass_fail() -> None:
    ours = derive(term("2025-autumn", (0, 0, 0, 0, 0, 0, 0, 0, 0, 3)))
    assert ours.values["avg_grade"] is None
    r = compare(ours, AVERAGE_GRADE="Pass/Fail")["avg_grade"]
    assert (r.status, r.reasons) == (p.EXPLAINED, ("cat04_absent_only_not_pass_fail",))


def test_cat05_largest_term_always_runs() -> None:
    all_failed = (0, 0, 0, 0, 0, 30, 0, 0, 0, 0)  # nobody passed: no term clears v1's threshold
    ours = derive(term("2025-autumn", all_failed), term("2025-spring", all_failed))
    assert (ours.values["students_per_term"], ours.values["terms_run"]) == (30, 1)
    v1 = compare(ours, STUDENTS_PER_SEMESTER="0", TOTAL_SEMESTERS="0")
    assert v1["terms_run"].reasons == ("cat05_largest_term_runs",)
    assert v1["students_per_term"].reasons == ("cat05_largest_term_runs",)


def test_cat17_chain_back_fill_is_not_v1s() -> None:
    """02105 lists 02100; 02100's own predecessor 01999 supplied an older term: v1 took only
    what the course itself lists."""
    own = term("2025-autumn", G1)
    direct = term("2024-autumn", G2, inherited="02100")
    deeper = term("2023-autumn", G1, inherited="01999")
    ours = derive(own, direct, deeper, previous=("02100",))
    v1_like = derive(own, direct, previous=("02100",))
    r = p.compare_course(ours, p.reference_row(row(**table(v1_like))))
    changed = {m.metric: m for m in r.results if m.status != p.EQUAL}
    assert changed["total_students"].reasons == ("cat17_predecessor_chain",)
    assert all(m.status == p.EXPLAINED for m in changed.values()), changed
    # a course whose listed predecessor supplied the term is not a chain case
    assert p.v1_view(derive(own, direct, previous=("02100",))) is None


def test_a_term_where_v1_disagrees_with_its_own_input_is_named() -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", G2))
    r = compare(ours, F25_TOTAL_STUDENTS="16", TOTAL_STUDENTS="38", STUDENTS_PER_SEMESTER="19")
    assert r["total_students"].reasons == ("v1_table_vs_scraped_input",)
    assert r["total_students"].detail.startswith("F25: table 16, ours 19;")
    # for a release with pages we fetched, the same difference is the merge rule's
    live = derive(term("2025-autumn", G1), term("2025-spring", G2), v1_input=False)
    assert compare(live, F25_TOTAL_STUDENTS="16", TOTAL_STUDENTS="38")[
        "total_students"
    ].reasons == ("merge_our_pages_win",)


def drifted(ours: p.Ours) -> dict[str, str]:
    """A v1 row that counts three 7s fewer in 2025-spring than we do, consistent with itself."""
    raw = table(ours, GRADE_7="15", F25_TOTAL_STUDENTS="16", TOTAL_STUDENTS="38")
    values = p._table_values(p.reference_row(row(**raw)))
    return {
        **raw,
        "AVERAGE_GRADE": str(values["avg_grade"]),
        "PERCENT_PASSED": str(values["pass_pct"]),
        "PERCENT_FAILED": str(values["fail_pct"]),
        "PERCENT_ABSENT": str(values["absent_pct"]),
        "STUDENTS_PER_SEMESTER": "19",
    }


def test_a_data_difference_is_only_claimed_where_the_tables_own_numbers_reproduce_it() -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", G2))
    result = p.compare_course(ours, p.reference_row(row(**drifted(ours))))
    cells = {m.metric: m for m in result.results}
    assert cells["avg_grade"].reasons == ("v1_table_vs_scraped_input",)
    assert cells["total_students"].reasons == ("v1_table_vs_scraped_input",)
    assert "table minus ours" in cells["total_students"].detail
    # no rule reproduces students per term from the table's numbers: it is never claimed
    assert cells["students_per_term"].reasons == ()
    # a total that does not equal the sum of the term differences is not explained
    off = dict(drifted(ours), TOTAL_STUDENTS="30")
    odd = p.compare_course(ours, p.reference_row(row(**off)))
    assert {m.metric: m for m in odd.results}["total_students"].status == p.UNEXPLAINED


def test_a_formula_bug_in_a_course_with_a_term_mismatch_stays_unexplained(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", G2))
    raw = drifted(ours)  # the table is right (v1's own numbers), our code gets it wrong
    monkeypatch.setattr(p, "build_course_stats", buggy_stats)
    bad = derive(term("2025-autumn", G1), term("2025-spring", G2))
    cells = {m.metric: m for m in p.compare_course(bad, p.reference_row(row(**raw))).results}
    assert cells["avg_grade"].status == p.UNEXPLAINED  # the drift label does not cover it
    assert cells["total_students"].status == p.EXPLAINED  # counts have no formula to get wrong


def test_equal_within_tolerance_is_marked_not_identical() -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", G2))
    avg = ours.values["avg_grade"] + 0.01
    result = p.compare_course(ours, p.reference_row(row(**table(ours, AVERAGE_GRADE=str(avg)))))
    cells = {m.metric: m for m in result.results}
    assert cells["avg_grade"].status == p.EQUAL and not cells["avg_grade"].exact
    assert cells["terms_run"].exact
    md = p.report_markdown(p.Report({}, {}, (result,), ()))
    assert "not identical" in md and "| 02105 | average grade |" in md


def test_averages_include_courses_with_zero_percent_fail() -> None:
    """§5 #10: v1's average skipped every 0."""
    ours = [
        derive(term("2025-autumn", (4, 0, 8, 0, 0, 0, 0, 0, 0, 0))),  # 0 % failed
        derive(term("2025-autumn", G1)),
    ]
    results = [p.compare_course(o, p.reference_row(row(**table(o)))) for o in ours]
    fail = next(a for a in p.aggregates(results) if a.metric == "fail_pct")
    assert (fail.zeros, fail.status, fail.reason) == (1, p.EXPLAINED, "bug10_zero_fail_average")
    assert fail.ours is not None and fail.v1_rule is not None and fail.ours < fail.v1_rule


def test_grade_counts_are_pooled_from_visible_terms_only() -> None:
    ours = derive(term("2025-autumn", G1), term("2025-spring", None, hidden=True))
    assert ours.counts == GradeCounts(5, 0, 10, 0, 0, 5, 0, 0, 0, 2) and ours.state == "ok"


# --- the report --------------------------------------------------------------------------------


def test_report_is_deterministic_and_says_what_it_found() -> None:
    a, b = fixture_report(), fixture_report()
    assert p.report_json(a) == p.report_json(b) and p.report_markdown(a) == p.report_markdown(b)
    md = p.report_markdown(a)
    assert "0 unexplained" in md and "bug09_overworked_denominator" in md
    assert "bug10_zero_fail_average" in md and "## The reference set" in md


def test_an_unexplained_difference_is_loud_in_the_report() -> None:
    ours = derive(term("2025-autumn", G1))
    result = p.compare_course(ours, p.reference_row(row(**table(ours, AVERAGE_GRADE="1.23"))))
    report = p.Report({}, {}, (result,), ())
    assert [(c, m.metric) for c, m in report.unexplained] == [("02105", "avg_grade")]
    assert "UNEXPLAINED" in p.report_markdown(report)
    assert json.loads(p.report_json(report))["summary"]["unexplained"] == 1
