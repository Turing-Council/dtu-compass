import pytest
from pydantic import ValidationError

from dtuca.catalogue.payloads import (
    CourseStats,
    CourseText,
    TermEvalCounts,
    TermInput,
    build_course_stats,
    grade_counts_from_array,
    grade_counts_to_array,
)
from dtuca.domain.metrics import EvalCounts, GradeCounts, GradeState


def test_grade_counts_array_roundtrip_and_contract() -> None:
    counts = GradeCounts(
        g12=1, g10=2, g7=3, g4=4, g02=5, g00=6, g_minus3=7, passed=8, failed=9, absent=10
    )
    assert grade_counts_to_array(counts) == [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    assert grade_counts_from_array(grade_counts_to_array(counts)) == counts
    assert grade_counts_from_array(None) is None
    with pytest.raises(ValueError, match="10 values"):
        grade_counts_from_array([1, 2, 3])


def test_term_eval_counts_roundtrip() -> None:
    domain = {"learning": EvalCounts(0, 1, 2, 3, 4), "workload": EvalCounts(1, 1, 1, 1, 1)}
    payload = TermEvalCounts.from_domain(**domain)
    again = TermEvalCounts.model_validate(payload.model_dump(mode="json"))
    assert again.to_domain() == {"motivation": None, "feedback": None, **domain}
    assert again.summary().learning.votes == 10
    assert again.summary().motivation.average is None  # missing, not 0
    with pytest.raises(ValidationError):
        TermEvalCounts(learning=(1, 2, 3, 4))
    with pytest.raises(ValidationError):
        TermEvalCounts(learning=(1, 2, 3, 4, -1))


def test_schema_version_is_enforced_and_unknown_keys_rejected() -> None:
    with pytest.raises(ValidationError, match="schema_version"):
        CourseText.model_validate({"schema_version": 99})
    with pytest.raises(ValidationError):
        CourseText.model_validate({"surprise": "x"})


def test_text_missing_is_null_never_a_sentinel() -> None:
    assert CourseText(description="  ", content="").description is None
    for bad in ["None", "No data", "NO_DATA", "\u2013"]:
        with pytest.raises(ValidationError, match="CAT-11"):
            CourseText(description=bad)


def test_build_course_stats_pools_terms() -> None:
    stats = build_course_stats(
        [
            TermInput(
                grades=GradeCounts(g12=10, g00=10),
                evals=TermEvalCounts.from_domain(workload=EvalCounts(0, 0, 0, 5, 5)),
            ),
            TermInput(
                grades=GradeCounts(g12=10, g10=10),
                evals=TermEvalCounts.from_domain(learning=EvalCounts(0, 0, 0, 0, 4)),
            ),
            TermInput(grades_hidden=True),
        ],
        {"F2A": "Tues 13-17"},
    )
    assert stats.grade.state is GradeState.OK
    assert stats.grade.fail_pct == 25.0  # 10 of 40: the hidden term adds nothing
    assert stats.eval.workload.average == 4.5 and stats.eval.overworked_pct == 100.0
    assert stats.eval.learning.average == 5.0 and stats.votes == 10
    assert stats.slot_times == {"F2A": "Tues 13-17"}
    assert CourseStats.model_validate(stats.model_dump(mode="json")) == stats


def test_build_course_stats_hidden_and_no_data_are_different_states() -> None:
    hidden = build_course_stats([TermInput(grades_hidden=True), TermInput(grades=None)])
    nothing = build_course_stats([TermInput(grades=None)])
    assert hidden.grade.state is GradeState.HIDDEN
    assert nothing.grade.state is GradeState.NO_DATA
    assert nothing.grade.fail_pct is None and nothing.votes is None  # never 0% fail (§5 #19)
    assert nothing.students_per_term is None and nothing.terms_run == 0
