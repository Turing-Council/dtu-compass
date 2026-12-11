"""``parse_search_intent`` through the registry: its filter is a valid search filter."""

import pytest

from dtuca.catalogue.snapshot import Snapshot
from dtuca.tools.registry import REGISTRY, ToolError, validate_input

from .test_tools import call


async def test_sentence_becomes_filters_a_search_accepts(course_snapshot: Snapshot) -> None:
    out = await call(
        course_snapshot, "parse_search_intent", text="algebra, not too heavy, avoid Friday, spring"
    )
    assert out["query_untrusted"] == "algebra" and out["mode"] == "semantic"
    assert out["filter"]["workload_max"] == 3.0
    assert out["filter"]["periods"] == ["spring"] and out["filter"]["exclude_days"] == ["fri"]
    assert sorted(c["field"] for c in out["chips"]) == ["exclude_days", "periods", "workload_max"]
    found = await call(
        course_snapshot,
        "search_courses",
        query=out["query_untrusted"],
        mode="auto",  # the fixture has no embedder: only the filter is under test
        filter=out["filter"],
    )
    assert found["total"] >= 0


async def test_text_with_no_topic_has_no_query_or_mode(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "parse_search_intent", text="courses in autumn")
    assert out["query_untrusted"] is None and out["mode"] is None and not out["needs_plan"]


def test_text_is_required_and_bounded() -> None:
    d = REGISTRY.tools["parse_search_intent"]
    for bad in ("", "x" * 301):
        with pytest.raises(ToolError):
            validate_input(d, {"text": bad})
