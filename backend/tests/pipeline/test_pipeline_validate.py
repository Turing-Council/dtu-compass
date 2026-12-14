"""Validation gates (PIPE-06): schema, loss vs the live release, vocabulary, spans, parsing."""

import argparse
from copy import deepcopy
from typing import Any

import pytest

from dtuca.pipeline import vocabulary
from dtuca.pipeline.cli import _years
from dtuca.pipeline.corpus import load_corpus
from dtuca.pipeline.fetch import RawStore
from dtuca.pipeline.normalise import normalise
from dtuca.pipeline.normalise.rows import Issue, ReleaseRows
from dtuca.pipeline.validate import PreviousRelease, validate

YEARS = [f"{y}-{y + 1}" for y in range(2021, 2027)]


@pytest.fixture
def rows(pipeline_store: RawStore) -> ReleaseRows:
    study = {
        r["raw_value"]: r["canonical_value"]
        for r in vocabulary.seed_rows()
        if r["kind"] == vocabulary.STUDY_LINE
    }
    return normalise(load_corpus(pipeline_store, YEARS), study)


def previous_of(rows: ReleaseRows, extra: int = 0) -> PreviousRelease:
    """The live release = these rows plus ``extra`` offerings the new run no longer has."""
    offerings: dict[tuple[str, str], dict[str, Any]] = {
        (c["academic_year"], c["code"]): {
            f: c[f]
            for f in ("title_en", "ects", "language", "slots", "offered_periods", "level", "campus")
        }
        for c in rows.courses
    }
    offerings.update({("2020-2021", f"9{i:04d}"): {} for i in range(extra)})
    return PreviousRelease(7, offerings)


def test_a_clean_release_passes_and_reports_counts(rows: ReleaseRows) -> None:
    report = validate(rows, previous_of(rows))
    assert report.ok and report.errors == []
    assert report.counts["offerings"] == len(rows.courses) == 5
    assert report.counts["codes"] == 4 and report.counts["discontinued_offerings"] == 1
    assert report.previous == {"release_id": 7, "offerings": 5} and report.lost_offerings == 0
    assert report.parse["info"] == {"ok": 5, "skipped": 1}
    assert report.sample_diff["changed_count"] == 0
    assert report.model_dump(mode="json")["ok"] is True  # stored as JSON on the release


def test_first_release_has_nothing_to_compare_with(rows: ReleaseRows) -> None:
    report = validate(rows, None)
    assert report.ok and report.previous is None and report.sample_diff == {}


def test_losing_more_than_five_percent_of_offerings_fails(rows: ReleaseRows) -> None:
    prev = previous_of(rows, extra=95)  # 100 before, 5 survive: 95 % lost
    report = validate(rows, prev)
    assert not report.ok and report.lost_offerings == 95
    assert "95 of 100 offerings of release 7 are missing" in report.errors[0]
    assert len(report.sample_diff["lost"]) == 10  # a sample, not everything


def test_the_loss_limit_is_five_percent_of_the_previous_release(rows: ReleaseRows) -> None:
    big = ReleaseRows(courses=[{**rows.courses[0], "code": f"A{i:04d}"} for i in range(95)])
    for lost, ok in ((5, True), (6, False)):  # 5 of 100 lost = 5 %; 6 of 101 is over
        prev = previous_of(big, extra=lost)
        assert validate(big, prev).ok is ok, lost


def test_sample_diff_shows_what_changed(rows: ReleaseRows) -> None:
    key = ("2026-2027", "02105")
    before = previous_of(rows)
    prev = PreviousRelease(7, {**before.offerings, key: {**before.offerings[key], "ects": 7.5}})
    report = validate(rows, prev)
    assert report.ok  # a changed value is for a human, not a gate
    (changed,) = report.sample_diff["changed"]
    assert changed["key"] == list(key)
    assert changed["before"]["ects"] == 7.5 and changed["after"]["ects"] == 5.0


def test_unknown_study_line_blocks_the_release(rows: ReleaseRows) -> None:
    rows.issues += [
        Issue(
            kind="unknown_study_line",
            severity="error",
            code=c,
            academic_year="2026-2027",
            detail="New Line (BSc)",
        )
        for c in ("02105", "02002")
    ]
    report = validate(rows, None)
    assert not report.ok and report.unknown_vocabulary == {"New Line (BSc)": 2}
    assert "unknown study line 'New Line (BSc)' (2 offerings)" in report.errors[0]


def test_ambiguous_spans_are_listed_but_do_not_block(rows: ReleaseRows) -> None:
    rows.issues.append(Issue(kind="ambiguous_span", severity="warning", code="02105", detail="x"))
    rows.issues.append(Issue(kind="unknown_aid", severity="warning", code="02002", detail="x"))
    report = validate(rows, None)
    assert report.ok and [i.code for i in report.ambiguous_spans] == ["02105"]
    assert any("ambiguous period/span" in w for w in report.warnings)
    assert "1 x unknown_aid" in report.warnings
    assert [i.code for i in report.warning_samples["unknown_aid"]] == ["02002"]


def test_persons_without_a_profile_link_are_counted(rows: ReleaseRows) -> None:
    rows.persons["name-ole-gammel"] = {"id": "name-ole-gammel", "name": "Ole Gammel"}
    report = validate(rows, None)
    assert report.ok and any(
        w.startswith("1 persons identified by name only") for w in report.warnings
    )


def test_payload_and_placeholder_checks(rows: ReleaseRows) -> None:
    bad = deepcopy(rows)
    bad.courses[0]["title_en"] = "No data"  # CAT-11
    bad.courses[1]["text_json"] = {"description": "x", "surprise": 1}
    bad.courses[2]["stats_json"] = {}
    bad.term_stats[0]["grade_counts"] = [1, 2, 3]
    bad.course_persons.append({**bad.course_persons[0], "code": "NOPE1"})
    errors = " | ".join(validate(bad, None).errors)
    for needle in (
        "title_en holds a placeholder",
        "text_json invalid",
        "stats_json invalid",
        "grade_counts must be 10",
        "1 course_person rows point at a missing target",
    ):
        assert needle in errors


def test_duplicate_offerings_and_empty_release_fail(rows: ReleaseRows) -> None:
    dup = deepcopy(rows)
    dup.courses.append(dict(dup.courses[0]))
    assert any("duplicate offering" in e for e in validate(dup, None).errors)
    assert "no courses in this release" in validate(ReleaseRows(), None).errors


def test_too_many_parse_failures_block(rows: ReleaseRows) -> None:
    rows.sources["parse"]["info"] = {"ok": 90, "failed": 10}
    assert any("10 of 100 pages failed" in e for e in validate(rows, None).errors)
    rows.sources["parse"]["info"] = {"ok": 99, "failed": 1}
    assert validate(rows, None).ok


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("2026-2027", ["2026-2027"]),
        ("2025-2026,2026-2027", ["2025-2026", "2026-2027"]),
        ("2020-2021..2022-2023", ["2020-2021", "2021-2022", "2022-2023"]),
        ("2020-2021..2021-2022,2021-2022", ["2020-2021", "2021-2022"]),
    ],
)
def test_years_argument(text: str, expected: list[str]) -> None:
    assert _years(text) == expected


@pytest.mark.parametrize("text", ["2026", "2026-2027..2020-2021", "abcd-efgh", "2026-27"])
def test_bad_years_are_rejected(text: str) -> None:
    with pytest.raises(argparse.ArgumentTypeError):
        _years(text)


def test_missing_curriculum_codes_warn_but_never_block(rows: ReleaseRows) -> None:
    """CAT-16: a programme file naming a course the release lacks only hides the programme."""
    report = validate(rows)
    assert report.ok and any(
        w.startswith("programme msc-computer-science-and-engineering is hidden")
        for w in report.warnings
    )


def test_a_malformed_curriculum_file_warns_and_never_blocks(
    rows: ReleaseRows, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken() -> dict[str, Any]:
        raise ValueError("x.json: categories: expected a list")

    monkeypatch.setattr("dtuca.pipeline.validate.load_curricula", broken)
    report = validate(rows)
    assert report.ok and "curricula: x.json: categories: expected a list" in report.warnings
