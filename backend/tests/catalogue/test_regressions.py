"""Regression tests for the v1 bugs of requirements §5 that live in the catalogue and search
(DQ-03): #1, #2, #3, #4 (search side), #5 and #6. The index is docs/parity/regressions.md."""

from typing import Any

import pytest
from pydantic import ValidationError

from dtuca.catalogue.search import CourseFilter, SearchPage, SearchRequest, search
from dtuca.catalogue.snapshot import Snapshot, StudyLineRec
from dtuca.pipeline import vocabulary
from dtuca.pipeline.normalise import fields as f
from dtuca.pipeline.normalise.offering import normalise_offering, study_line_row
from dtuca.pipeline.records import CourseRecord

from .factories import offering, snapshot


def run(snap: Snapshot, **kw: object) -> SearchPage:
    flt = CourseFilter.model_validate(kw.pop("f", {}))
    return search(snap, SearchRequest.model_validate({"filter": flt, **kw}))


def found(page: SearchPage) -> list[str]:
    return [h.code for h in page.items]


def normalised(**fields: str | None) -> dict[str, Any]:
    """The course row the normaliser writes for one page (what the snapshot is later built from)."""
    rec = CourseRecord(code="02105", title_en="T", academic_year_raw="2026/2027", **fields)
    return dict(normalise_offering("2026-2027", "02105", rec, {}, []).course)


def test_bug01_every_study_line_key_selects_its_courses() -> None:
    """v1's keys (BENG_CE, BSC_BI, ...) were rebuilt from the names with a rule that did not
    match the data, so four of them matched nothing. Ours come from one function, and the keys
    the data lists (``get_dataset_info``) always select."""
    names = sorted(
        {
            r["canonical_value"]
            for r in vocabulary.seed_rows()
            if r["kind"] == vocabulary.STUDY_LINE and r["canonical_value"]
        }
    )
    rows = [study_line_row(n) for n in names]
    assert len(names) > 50 and len({r["code"] for r in rows}) == len(names)  # no two share a key
    snap = snapshot(
        *(offering(f"{i:05d}", study_lines=(r["code"],)) for i, r in enumerate(rows)),
        study_lines=tuple(StudyLineRec(**r) for r in rows),
    )
    assert set(snap.facets["study_lines"]) == {r["code"] for r in rows}
    for i, row in enumerate(rows):
        assert found(run(snap, f={"study_lines": [row["code"]]})) == [f"{i:05d}"], row["code"]
    for label in ("BEng, Computer Engineering", "BSc, Biomedical Engineering"):
        assert study_line_row(label)["code"] in snap.facets["study_lines"], label


def test_bug02_language_filter_values_are_the_data_values() -> None:
    """The recommender sent Danish/English while the data keyed dk/eng. The normaliser, the
    facets and the one shared ``CourseFilter`` use the same two values."""
    assert f.languages("Danish") == ["Danish"] and f.languages("English") == ["English"]
    assert f.languages("Danish, English") == ["Danish", "English"]
    snap = snapshot(
        offering("01001", language=tuple(f.languages("Danish"))),
        offering("01002", language=tuple(f.languages("English"))),
        offering("01003", language=tuple(f.languages("Danish and English"))),
    )
    assert set(snap.facets["languages"]) == {"Danish", "English"}
    assert found(run(snap, f={"languages": ["Danish"]})) == ["01001", "01003"]
    assert found(run(snap, f={"languages": ["English"]})) == ["01002", "01003"]
    assert found(run(snap, f={"languages": ["dk"]})) == []  # v1's key names nothing here


def test_bug03_july_and_august_periods_are_kept_and_filterable() -> None:
    """The recommender ignored the July and August 3-week periods."""
    names = {"01000": "June", "01001": "July", "01002": "August"}
    snap = snapshot(
        *(
            offering(
                code,
                offered_periods=tuple(
                    normalised(schedule_raw=n, duration_raw="3 weeks")["offered_periods"]
                ),
            )
            for code, n in names.items()
        )
    )
    assert set(snap.facets["periods"]) == {"jun", "jul", "aug"}
    assert found(run(snap, f={"periods": ["jul"]})) == ["01001"]
    assert found(run(snap, f={"periods": ["aug"]})) == ["01002"]
    assert found(run(snap, f={"periods": ["jul", "aug"]})) == ["01001", "01002"]


def test_bug04_search_finds_letter_codes_in_any_case_and_prefix() -> None:
    """The navbar search did not upper-case and needed exactly 5 characters."""
    snap = snapshot(offering("KU181"), offering("02105"), offering("02106"))
    for q in ("KU181", "ku181", " ku181 ", "Ku1", "ku"):
        assert found(run(snap, q=q)) == ["KU181"], q
    assert found(run(snap, q="0210")) == ["02105", "02106"]  # fewer than 5 characters is a prefix


@pytest.mark.parametrize("q", [".*", "(", "[a-z", "\\", "(a+)+$", "^0"])
def test_bug05_search_text_is_never_a_regular_expression(q: str) -> None:
    """v1 passed the text to pandas ``str.contains``: ``(`` raised and ``.*`` matched all."""
    snap = snapshot(
        offering("01001", title_en="Algorithms (advanced)"),
        offering("01002", title_en="Calculus"),
        offering("01003", title_en="Physics 1"),
    )
    assert run(snap, q=q).total < 3  # must not raise, and ".*" must not match every course


def test_bug06_sort_by_code_works_and_there_is_no_sort_by_photo() -> None:
    """``sort_by=course_numbers`` returned nothing and "responsible" sorted by photo URL."""
    snap = snapshot(offering("02105"), offering("01001"), offering("KU181"))
    assert found(run(snap, sort="code")) == ["01001", "02105", "KU181"]
    assert found(run(snap, sort="code", order="desc")) == ["KU181", "02105", "01001"]
    for key in ("course_numbers", "responsible", "photo"):
        with pytest.raises(ValidationError):
            SearchRequest.model_validate({"sort": key})
