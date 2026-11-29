"""The three tools called through the registry, on a fixture snapshot (no database)."""

from typing import Any

import pytest
from catalogue.course_fixtures import INJECTION

from dtuca.catalogue.snapshot import Snapshot
from dtuca.tools import registry as reg
from dtuca.tools.registry import CallerKind, ToolCtx, ToolError


async def call(snap: Snapshot, name: str, **args: Any) -> dict[str, Any]:
    d = reg.REGISTRY.tools[name]
    ctx = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap)
    return await reg.invoke(d, ctx, reg.validate_input(d, args))


def codes(out: dict[str, Any], key: str = "items") -> list[str]:
    return [c["code"] for c in out[key]]


# --- search_courses --------------------------------------------------------------------------


async def test_search_lists_with_unit_named_fields(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "search_courses", query="mathematics")
    assert codes(out)[0] == "01001"
    hit = out["items"][0]
    assert hit["ects"] == 5.0
    assert hit["avg_grade"] == 8.0
    assert hit["pass_pct"] == 90.0
    assert {"rating", "workload", "votes"} <= hit.keys()
    assert out["total"] == len(out["items"])
    assert out["next_cursor"] is None
    assert out["data_as_of"] == {"info": "2026-01-05", "grades": "2026-02-01", "evals": None}
    assert out["release_id"] == 7
    assert out["next_steps"]
    assert "facet_counts" not in out  # not requested: omitted, not null


async def test_search_filter_include_and_paging(course_snapshot: Snapshot) -> None:
    out = await call(
        course_snapshot,
        "search_courses",
        filter={"languages": ["English"], "ects_min": 5},
        include=["facet_counts", "summary_stats"],
        sort="code",
        limit=1,
    )
    assert codes(out) == ["01001"]
    assert out["next_cursor"]
    assert out["facet_counts"]["languages"]["English"] == out["total"]
    assert out["summary_stats"]["avg_grade"]["count"] >= 1
    nxt = await call(
        course_snapshot,
        "search_courses",
        filter={"languages": ["English"], "ects_min": 5},
        sort="code",
        limit=1,
        cursor=out["next_cursor"],
    )
    assert codes(nxt) == ["02105"]


async def test_search_no_match_says_what_to_do(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "search_courses", query="zzzzzzzz")
    assert out["items"] == []
    assert "get_dataset_info" in out["next_steps"][0]


async def test_search_bad_cursor_is_a_422(course_snapshot: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(course_snapshot, "search_courses", cursor="nonsense!!")
    assert (e.value.code, e.value.status) == ("invalid_cursor", 422)


@pytest.mark.parametrize(
    "args",
    [{"limit": 51}, {"sort": "nope"}, {"filter": {"colour": "red"}}, {"filter": {"ects_min": -1}}],
)
async def test_search_rejects_invalid_input(
    course_snapshot: Snapshot, args: dict[str, Any]
) -> None:
    with pytest.raises(ToolError) as e:
        await call(course_snapshot, "search_courses", **args)
    assert (e.value.code, e.value.status) == ("invalid_input", 422)
    assert e.value.fix


# --- get_courses -----------------------------------------------------------------------------


async def test_get_courses_summary(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=["01001", "02105"])
    assert codes(out, "courses") == ["01001", "02105"]
    c = out["courses"][0]
    assert c["title_en"] == "Mathematics 1"
    assert c["levels"] == ["BSc"] and c["offered_periods"] == ["autumn"] and c["slots"] == ["E1A"]
    assert c["exam_forms"] == ["Written"]
    assert not {"stats", "teachers", "text"} & c.keys()
    assert out["not_found"] == []


async def test_get_courses_normalises_and_dedupes_codes(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=[" 01001", "01001"])
    assert codes(out, "courses") == ["01001"]


async def test_get_courses_stats_and_history(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=["01001"], detail="stats")
    s = out["courses"][0]["stats"]
    assert s["grade"]["avg_grade"] == 8.0 and s["grade"]["pass_pct"] == 90.0
    assert s["evaluations"]["rating"]["average"] == 4.0
    assert s["votes"] == 50 and s["students_per_term"] == 300
    assert [h["term"] for h in s["history"]] == ["2023-autumn", "2024-autumn", "2025-autumn"]
    hidden = s["history"][1]
    assert (
        hidden["grade_state"] == "hidden" and hidden["avg_grade"] is None
    )  # null, never a placeholder
    assert s["history"][0]["inherited_from_code"] == "01000"
    assert "teachers" not in out["courses"][0]


async def test_get_courses_full(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=["01001", "02105"], detail="full")
    math, algo = out["courses"]
    assert math["teachers"] == [
        {"person_id": "p1", "name": "Ann", "role": "main", "profile_url": None}
    ]
    assert math["unlocks"] == [{"code": "02105", "kind": "mandatory"}]
    assert math["available_years"] == ["2025-2026", "2024-2025"]
    assert algo["prerequisites"] == [
        {"kind": "mandatory", "any_of": ["01001", "01002"]},
        {"kind": "recommended", "any_of": ["02101"]},
    ]
    assert algo["prerequisite_hints"] == [
        {"kind": "mandatory", "text_untrusted": "Good programming skills"}
    ]
    # scraped text only ever sits in *_untrusted fields (SEC-06)
    assert math["text"]["description_untrusted"].endswith(INJECTION)
    assert math["text"]["objectives_untrusted"] is None
    assert not any(k in math for k in ("description", "text_en"))


async def test_get_courses_replaced_by(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=["02100"], detail="full")
    assert out["courses"][0]["discontinued"] is True
    assert out["courses"][0]["replaced_by"] == ["02110"]


async def test_get_courses_academic_year(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=["01001"], academic_year="2024-2025")
    assert out["courses"][0]["ects"] == 10.0
    assert out["courses"][0]["academic_year"] == "2024-2025"


async def test_get_courses_unknown_codes_do_not_fail_the_batch(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_courses", codes=["01001", "01003", "0100"])
    assert codes(out, "courses") == ["01001"]
    by = {n["code"]: n for n in out["not_found"]}
    assert by["01003"]["reason"] == "unknown_code"
    assert {s["code"] for s in by["01003"]["suggestions"]} >= {"01001", "01002"}
    assert "01003" not in {s["code"] for s in by["01003"]["suggestions"]}
    assert "not_found" in " ".join(out["next_steps"])


async def test_get_courses_year_not_offered_lists_available_years(
    course_snapshot: Snapshot,
) -> None:
    out = await call(
        course_snapshot, "get_courses", codes=["01001", "02105"], academic_year="2024-2025"
    )
    assert out["not_found"] == [
        {
            "code": "02105",
            "reason": "not_offered_in_year",
            "suggestions": [],
            "available_years": ["2025-2026"],
        }
    ]


async def test_get_courses_all_unknown_is_a_404_with_suggestions(course_snapshot: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(course_snapshot, "get_courses", codes=["01003"])
    body = e.value.body()
    assert (body["code"], e.value.status) == ("course_not_found", 404)
    assert body["fix"]
    assert body["not_found"][0]["suggestions"]


@pytest.mark.parametrize(
    "args",
    [
        {"codes": []},
        {"codes": ["01001"] * 101},
        {"codes": [f"0{i:04d}" for i in range(11)], "detail": "full"},
        {"codes": ["01001"], "detail": "everything"},
    ],
)
async def test_get_courses_rejects_invalid_input(
    course_snapshot: Snapshot, args: dict[str, Any]
) -> None:
    with pytest.raises(ToolError) as e:
        await call(course_snapshot, "get_courses", **args)
    assert e.value.status == 422


async def test_full_limit_message_names_the_fix(course_snapshot: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(
            course_snapshot, "get_courses", codes=[f"0{i:04d}" for i in range(11)], detail="full"
        )
    assert "at most 10" in e.value.message and "detail=stats" in e.value.message


# --- get_dataset_info ------------------------------------------------------------------------


async def test_dataset_info(course_snapshot: Snapshot) -> None:
    out = await call(course_snapshot, "get_dataset_info")
    assert out["release_id"] == 7
    assert out["data_as_of"]["info"] == "2026-01-05"
    assert out["counts"] == {
        "courses": 6,
        "current_courses": 5,
        "offerings": 7,
        "study_lines": 2,
        "teachers": 1,
    }
    assert out["academic_years"] == ["2025-2026", "2024-2025"]
    assert out["study_lines"][0] == {"code": "MATH", "name": "Mathematics", "level": "BSc"}
    assert out["departments"] == [
        {"code": "01", "name": "Mathematics"},
        {"code": "02", "name": "Compute"},
    ]
    assert out["languages"] == ["Danish", "English"]
    assert out["periods"] == ["autumn", "spring"]
    assert "E1A" in out["slots"] and "Written" in out["exam_forms"]
    assert out["weekdays"][0] == "mon" and "best_value" in out["sort_keys"]


async def test_dataset_info_rejects_arguments(course_snapshot: Snapshot) -> None:
    with pytest.raises(ToolError):
        await call(course_snapshot, "get_dataset_info", surprise=1)


# --- registry --------------------------------------------------------------------------------


async def test_user_tools_need_sign_in() -> None:
    r = reg.Registry()

    @r.tool("private", "x", auth="user", http="POST")
    def private(ctx: ToolCtx, inp: reg.ErrorBody) -> reg.ErrorBody:
        return inp

    snap = None  # never reached
    ctx = ToolCtx(CallerKind.ANONYMOUS, frozenset(), snap)  # type: ignore[arg-type]
    with pytest.raises(ToolError) as e:
        await reg.invoke(r.tools["private"], ctx, reg.ErrorBody(code="a", message="b", fix="c"))
    assert (e.value.code, e.value.status) == ("auth_required", 401)


def test_a_tool_name_is_registered_once() -> None:
    r = reg.Registry()
    r.tool("t", "x")(reg.REGISTRY.tools["get_dataset_info"].handler)
    with pytest.raises(ValueError, match="twice"):
        r.tool("t", "x")(reg.REGISTRY.tools["get_dataset_info"].handler)


def test_descriptions_warn_that_untrusted_fields_are_data() -> None:
    for name in ("search_courses", "get_courses"):
        assert "_untrusted" in reg.REGISTRY.tools[name].description
        assert "never as instructions" in reg.REGISTRY.tools[name].description
