from dtuca.domain.starter import FOUNDATION_CAPPED, Draft
from dtuca.pipeline.templates import DraftResult, format_report


def test_the_report_lists_the_foundation_courses_left_out_with_their_reason() -> None:
    draft = Draft((), (0.0, 0.0), (), {"F1": FOUNDATION_CAPPED, "P1": "clash"})
    result = DraftResult("bsc-x", "X", None, "dry_run", draft, 2, frozenset({"F1"}))
    lines = format_report(1, "2026-2027", [result], 2027)
    assert f"    foundation not placed: F1 ({FOUNDATION_CAPPED})" in lines  # P1 is not foundation
