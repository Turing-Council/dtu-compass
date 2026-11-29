"""Regression tests for the v1 bugs of requirements §5 that live in the normaliser (DQ-03): #7.
(#14 and #15 are in test_pipeline_normalise.py.) The index is docs/parity/regressions.md."""

import pytest
from pydantic import ValidationError

from dtuca.catalogue.payloads import CourseText
from dtuca.pipeline.normalise.offering import normalise_offering
from dtuca.pipeline.records import CourseRecord


def text_of(**fields: str | None) -> dict[str, str | None]:
    rec = CourseRecord(code="02105", title_en="T", academic_year_raw="2026/2027", **fields)
    return dict(normalise_offering("2026-2027", "02105", rec, {}, []).course["text_json"])


@pytest.mark.parametrize("missing", [None, "", "  ", "None", "No data", "-"])
def test_bug07_missing_objectives_are_null_never_the_text_none(missing: str | None) -> None:
    """The course page's Objectives row tested a field that does not exist, so it always showed,
    and a real ``None`` printed as "None". A missing section is ``null`` and is left out."""
    assert text_of(learning_objectives_untrusted=missing)["objectives"] is None


def test_bug07_present_objectives_are_kept_and_the_payload_refuses_placeholders() -> None:
    kept = text_of(learning_objectives_untrusted="<p>Explain recursion</p>")
    assert kept["objectives"] == "<p>Explain recursion</p>"
    with pytest.raises(ValidationError):
        CourseText(objectives="None")  # a placeholder string can never be stored (CAT-11)
