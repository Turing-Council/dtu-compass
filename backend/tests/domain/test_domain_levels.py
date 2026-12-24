"""The words Low, Normal, High and Small sample (CRS-02).

The cases are shared with the web app: ``web/tests/levels.test.mjs`` reads the same file, so both
sides say the same word for the same number."""

import json
from dataclasses import asdict
from pathlib import Path

import pytest

from dtuca.domain.metrics import METRIC_LIMITS, SMALL_SAMPLE, LevelMetric, level, shown

TABLE = json.loads((Path(__file__).parents[1] / "fixtures" / "levels.json").read_text())


def test_the_shared_table_holds_the_limits_of_the_code() -> None:
    assert TABLE["limits"] == [asdict(x) for x in METRIC_LIMITS.values()]


@pytest.mark.parametrize("case", TABLE["cases"], ids=lambda c: "-".join(map(str, c.values())))
def test_word(case: dict[str, object]) -> None:
    got = level(case["metric"], case["value"], case["sample"])  # type: ignore[arg-type]
    assert got == case["level"]


def test_the_usual_course_is_between_the_limits() -> None:
    for x in METRIC_LIMITS.values():
        assert x.low_max < x.usual < x.high_min
        assert x.min_sample == SMALL_SAMPLE


@pytest.mark.parametrize(
    ("metric", "value", "expected"),
    [
        ("workload", 3.15, 3.2),  # round() gives 3.1 here
        ("rating", 4.15, 4.2),
        ("avg_grade", -0.05, -0.1),  # a tie rounds away from zero, as the browser does
        ("pass_pct", 84.5, 85.0),
    ],
)
def test_shown_rounds_half_up(metric: LevelMetric, value: float, expected: float) -> None:
    assert shown(value, metric) == expected
