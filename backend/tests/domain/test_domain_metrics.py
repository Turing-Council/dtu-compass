import re

import pytest

from dtuca.domain.metrics import (
    EvalCounts,
    GradeCounts,
    GradeState,
    TermActivity,
    eval_stats,
    eval_tier,
    grade_counts_from_labels,
    grade_stats,
    normalise_grade_label,
    overworked_pct,
    reexam_only,
    sum_eval_counts,
    sum_grade_counts,
    summarise,
    summarise_evals,
    term_activity,
)

# --- grade labels -----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "field"),
    [
        ("12", "g12"),
        ("10", "g10"),
        ("7", "g7"),
        ("4", "g4"),
        ("02", "g02"),
        ("00", "g00"),
        ("-3", "g_minus3"),
        ("\u22123", "g_minus3"),
        (0, "g00"),
        ("0", "g00"),
        (2, "g02"),
        ("2", "g02"),
        (12, "g12"),
        ("Bestået", "passed"),
        ("bestået", "passed"),
        ("Ikke bestået", "failed"),
        ("Ej mødt", "absent"),
        ("Syg", "absent"),
        ("Ikke godkendt", "absent"),
        ("Ikke Godkendt", "absent"),
        ("  IKKE GODKENDT ", "absent"),
        ("Godkendt", None),
        ("whatever", None),
    ],
)
def test_normalise_grade_label(raw: object, field: str | None) -> None:
    assert normalise_grade_label(raw) == field


def test_bug13_ikke_godkendt_counts_as_absent() -> None:
    counts, unknown = grade_counts_from_labels({"Ikke Godkendt": 3, "Syg": 1, "Ej mødt": 2, "7": 5})
    assert counts.absent == 6
    assert counts.g7 == 5
    assert unknown == ()


def test_grade_counts_from_labels_reports_unknown_nonzero_only() -> None:
    counts, unknown = grade_counts_from_labels({"Godkendt": 0, "Mystery": 2, "12": None, 0: 4})
    assert counts == GradeCounts(g00=4)
    assert unknown == ("Mystery",)


# --- grade stats ------------------------------------------------------------------------------


def test_grade_stats_average_and_percentages() -> None:
    stats = grade_stats(GradeCounts(g12=1, g7=2, g00=1, g_minus3=1, absent=5))
    # (12 + 14 + 0 - 3) / 5 = 4.6
    assert stats.state is GradeState.OK
    assert stats.average == 4.6
    assert stats.total_students == 10
    assert stats.pass_pct == 30.0
    assert stats.fail_pct == 20.0
    assert stats.absent_pct == 50.0
    assert not stats.pass_fail_only


def test_grade_stats_pass_fail_only() -> None:
    stats = grade_stats(GradeCounts(passed=90, failed=10, g7=1))
    assert stats.pass_fail_only
    assert stats.average is None
    assert stats.pass_pct == round(100 * 91 / 101, 1)  # 90 passed + one 7
    # one more numeric grade than the 1:10 limit flips it back
    assert not grade_stats(GradeCounts(passed=5, failed=5, g7=1, g4=1)).pass_fail_only


def test_grade_stats_absent_only_is_not_pass_fail() -> None:
    stats = grade_stats(GradeCounts(absent=4))
    assert stats.state is GradeState.OK
    assert stats.average is None
    assert not stats.pass_fail_only
    assert stats.absent_pct == 100.0


def test_bug19_no_grade_data_is_none_not_zero_percent_fail() -> None:
    for stats in (grade_stats(None), grade_stats(GradeCounts())):
        assert stats.state is GradeState.NO_DATA
        assert stats.fail_pct is None
        assert stats.pass_pct is None
        assert stats.average is None
        assert stats.total_students is None
    zero_fail = grade_stats(GradeCounts(g12=3))
    assert zero_fail.fail_pct == 0.0


def test_bug19_hidden_grades_differ_from_no_data() -> None:
    hidden = grade_stats(None, hidden=True)
    assert hidden.state is GradeState.HIDDEN
    assert hidden.fail_pct is None
    assert hidden.state is not grade_stats(None).state
    assert grade_stats(GradeCounts(g12=3), hidden=True).state is GradeState.HIDDEN


def test_sum_grade_counts() -> None:
    total = sum_grade_counts([GradeCounts(g12=1, passed=2), GradeCounts(g12=2, absent=3)])
    assert total == GradeCounts(g12=3, passed=2, absent=3)
    assert total.total == 8
    assert sum_grade_counts([]) == GradeCounts()


# --- students per term / terms run ------------------------------------------------------------


def test_term_activity_excludes_reexam_only_terms() -> None:
    main = GradeCounts(g12=40, g7=100, g4=60, g02=40, g00=10, absent=20)  # 270
    reexam = GradeCounts(g7=5, g00=5)  # 10
    activity = term_activity([main, reexam, None, GradeCounts(), main])
    assert activity.terms_run == 2
    assert activity.students_per_term == 270


def test_term_activity_no_data() -> None:
    assert term_activity([]) == term_activity([None, GradeCounts()])
    assert term_activity([None]).students_per_term is None
    assert term_activity([None]).terms_run == 0


# --- evaluations ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("avg", "tier"),
    [
        (None, 0),
        (1.0, 1),
        (1.24, 1),
        (1.25, 2),
        (1.75, 3),
        (2.25, 4),
        (2.75, 5),
        (3.0, 5),
        (3.25, 6),
        (3.75, 7),
        (4.25, 8),
        (4.75, 9),
        (5.0, 9),
    ],
)
def test_eval_tier(avg: float | None, tier: int) -> None:
    assert eval_tier(avg) == tier


def test_eval_stats() -> None:
    stats = eval_stats(EvalCounts(1, 2, 3, 4, 10))
    assert stats.votes == 20
    assert stats.average == round((1 + 4 + 9 + 16 + 50) / 20, 2)
    assert stats.share_4_5_pct == 70.0
    assert stats.tier == 7


def test_eval_stats_no_data_is_none() -> None:
    for stats in (eval_stats(None), eval_stats(EvalCounts())):
        assert (stats.votes, stats.average, stats.share_4_5_pct, stats.tier) == (0, None, None, 0)


def test_rating_pools_learning_motivation_feedback_not_workload() -> None:
    summary = summarise_evals(
        learning=EvalCounts(c5=10),
        motivation=EvalCounts(c1=10),
        feedback=EvalCounts(c3=20),
        workload=EvalCounts(c5=1000),
    )
    assert summary.rating.votes == 40
    assert summary.rating.average == 3.0  # (50 + 10 + 60) / 40
    assert summary.workload.votes == 1000


def test_summarise_evals_handles_missing_questions() -> None:
    summary = summarise_evals(
        learning=EvalCounts(c4=2), motivation=None, feedback=None, workload=None
    )
    assert summary.rating.votes == 2
    assert summary.motivation.average is None
    assert summary.overworked_pct is None


def test_bug09_overworked_uses_workload_votes() -> None:
    summary = summarise_evals(
        learning=EvalCounts(c5=100),  # 100 learning votes: v1's wrong denominator
        motivation=None,
        feedback=None,
        workload=EvalCounts(c3=30, c4=6, c5=4),  # 40 workload votes, 10 overworked
    )
    assert summary.overworked_pct == 25.0  # 10 / 40, not 10 / 100
    assert overworked_pct(EvalCounts(c4=1, c5=1, c3=2)) == 50.0
    assert overworked_pct(EvalCounts()) is None
    assert overworked_pct(None) is None


def test_overall_eval_pools_counts_across_terms() -> None:
    pooled = sum_eval_counts([EvalCounts(c5=1), EvalCounts(c1=3)])
    assert pooled == EvalCounts(c1=3, c5=1)
    assert sum_eval_counts([]) == EvalCounts()


# --- result-set summary -----------------------------------------------------------------------


def test_bug10_summary_includes_zero_percent_fail_courses() -> None:
    stats = summarise([0.0, 10.0, 20.0])
    assert stats.count == 3
    assert stats.mean == 10.0
    assert stats.median == 10.0
    assert stats.minimum == 0.0
    assert stats.maximum == 20.0


def test_summary_excludes_no_data_courses() -> None:
    assert summarise([None, 4.0, None, 6.0]).mean == 5.0
    assert summarise([None, None]).count == 0
    assert summarise([]).mean is None
    assert summarise([None]).minimum is None


def test_term_activity_largest_term_always_counts() -> None:
    # v1 returned (0 students, 0 terms) when nearly everyone failed or was absent.
    assert term_activity([GradeCounts(g00=10)]) == TermActivity(10, 1)
    assert term_activity([GradeCounts(g7=30, g00=70)]) == TermActivity(100, 1)
    assert term_activity([GradeCounts(g7=35, absent=65)]) == TermActivity(100, 1)


def test_reexam_only_marks_small_terms_and_matches_term_activity() -> None:
    main = GradeCounts(g12=40, g7=100, g4=60, g02=40, g00=10, absent=20)
    reexam = GradeCounts(g7=5, g00=5)
    per_term = [main, reexam, None, GradeCounts(), main]
    assert reexam_only(per_term) == [False, True, False, False, False]
    assert per_term.count(None) + sum(reexam_only(per_term)) == 2  # no overlap with real runs
    assert reexam_only([]) == [] and reexam_only([None]) == [False]
    assert reexam_only([reexam]) == [False]  # the only term with students is a real run


# --- formulas (ADM-01) --------------------------------------------------------------------------


def test_formulas_publish_every_threshold_constant_with_its_value() -> None:
    from dtuca.domain import metrics
    from dtuca.domain.formulas import FORMULAS

    constants = {
        n: v
        for n, v in vars(metrics).items()
        if n.isupper() and isinstance(v, int | float) and not isinstance(v, bool)
    }
    used = {t for f in FORMULAS for t in f.thresholds}
    assert used == set(constants)  # a new threshold must be documented in a formula
    for f in FORMULAS:
        assert f.formula_en and f.formula_da and f.name_en and f.name_da
        for t in f.thresholds:
            for text, v in (
                (f.formula_en, f"{constants[t]}"),
                (f.formula_da, f"{constants[t]}".replace(".", ",")),
            ):
                assert re.search(rf"(?<![\d,.]){re.escape(v)}(?![\d])", text), (f.id, t)
    assert len({f.id for f in FORMULAS}) == len(FORMULAS)
    # every id prefix is a /methodology section (web/lib/methodology.ts, `-` written as `_`)
    prefixes = {
        "grades",
        "levels",
        "hidden",
        "evaluations",
        "workload",
        "students",
        "best_value",
    }
    assert {f.id.split(".")[0] for f in FORMULAS} <= prefixes
    # words first, then at most one line with the formula, the same in both languages (/methodology)
    for f in FORMULAS:
        assert f.formula_en.count("\n") == f.formula_da.count("\n") <= 1, f.id
        assert "÷" not in f.formula_en.split("\n")[0], f.id
