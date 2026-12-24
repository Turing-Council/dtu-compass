"""``recommend_courses`` and the semantic stage of ``search_courses`` through the registry."""

from typing import Any

import pytest

from dtuca.catalogue.embeddings import reset_embedder, set_embedder
from dtuca.catalogue.snapshot import Snapshot, TermStatRec
from dtuca.tools.registry import REGISTRY, ToolError, validate_input

from .test_tools import call, codes

pytestmark = pytest.mark.usefixtures("embedder")


async def test_recommend_from_a_basket(embedded_snapshot: Snapshot) -> None:
    out = await call(embedded_snapshot, "recommend_courses", basket_codes=["02101"])
    assert codes(out)[0] == "02200"
    assert out["release_id"] == 3 and out["data_as_of"] and out["next_steps"]
    item = out["items"][0]
    assert {"score", "breakdown", "title_en", "ects"} <= item.keys()
    assert item["breakdown"][0]["source"] == "course" and item["breakdown"][0]["code"] == "02101"
    assert out["basket_used"] == ["02101"] and out["basket_ignored"] == []
    assert [u["code"] for u in out["prereqs_unlocked"]["courses"]] == ["02210", "02200"]
    assert "02111" not in codes(out)  # a clone of the basket course


async def test_recommend_adds_the_grades_on_request(embedded_snapshot: Snapshot) -> None:
    plain = await call(embedded_snapshot, "recommend_courses", basket_codes=["02101"])
    assert not any("grade_counts" in c for c in plain["items"])
    data = embedded_snapshot.data
    graded = TermStatRec(
        code="02200", term="2025-autumn", grade_counts=(5, 0, 9, 0, 0, 1, 0, 0, 0, 2)
    )
    snap = Snapshot.build(data.model_copy(update={"term_stats": (*data.term_stats, graded)}))
    out = await call(snap, "recommend_courses", basket_codes=["02101"], include=["grade_counts"])
    by_code = {c["code"]: c.get("grade_counts") for c in out["items"]}
    assert by_code["02200"]["7"] == 9 and by_code["02200"]["absent"] == 2
    assert by_code["02210"] is None


async def test_recommend_text_is_cut_to_256_tokens_and_search_to_128(
    embedded_snapshot: Snapshot, embedder: Any
) -> None:
    await call(embedded_snapshot, "recommend_courses", interests_text="matrices")
    assert embedder.calls[-1][:2] == ("query", 256)
    await call(embedded_snapshot, "search_courses", query="matrices", mode="semantic")
    assert embedder.calls[-1][:2] == ("query", 128)


async def test_recommend_text_and_basket_codes_are_normalised(embedded_snapshot: Snapshot) -> None:
    out = await call(
        embedded_snapshot,
        "recommend_courses",
        basket_codes=[" 02101 "],
        interests_text="  matrices and eigenvalues  ",
    )
    assert out["basket_used"] == ["02101"] and out["text_weight"] == 0.5
    assert {p["source"] for p in out["items"][0]["breakdown"]} == {"course", "text"}


async def test_text_weight_is_configurable_and_bad_values_fall_back(
    embedded_snapshot: Snapshot, monkeypatch: pytest.MonkeyPatch
) -> None:
    args = {"basket_codes": ["02101"], "interests_text": "matrices"}
    for value, expected in (("0.8", 0.8), ("7", 1.0), ("many", 0.5)):
        monkeypatch.setenv("RECOMMEND_TEXT_WEIGHT", value)
        out = await call(embedded_snapshot, "recommend_courses", **args)
        assert out["text_weight"] == expected


def test_effective_cost_weights_the_calls_that_may_embed() -> None:
    def cost(name: str, **args: Any) -> int:
        d = REGISTRY.tools[name]
        return d.cost_for(validate_input(d, args))

    assert cost("search_courses", query="algorithms") == 1
    assert cost("search_courses", query="how encryption works", mode="auto") == 1
    assert cost("search_courses", query="compilers", mode="submit") == 1  # too short to embed
    assert cost("search_courses", query="how encryption works", mode="submit") == 3
    assert cost("search_courses", query="compilers", mode="semantic") == 3
    assert cost("recommend_courses", basket_codes=["02101"]) == 3
    assert cost("get_courses", codes=["02101"]) == 1


async def test_recommend_needs_some_input_and_at_most_20_codes(
    embedded_snapshot: Snapshot,
) -> None:
    for args in ({}, {"interests_text": "   "}, {"basket_codes": [f"{i:05d}" for i in range(21)]}):
        with pytest.raises(ToolError) as e:
            await call(embedded_snapshot, "recommend_courses", **args)
        assert e.value.code == "invalid_input" and e.value.status == 422


async def test_recommend_with_no_usable_code_says_so(embedded_snapshot: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(embedded_snapshot, "recommend_courses", basket_codes=["99999"])
    assert (
        e.value.code == "no_usable_input" and e.value.status == 422 and "99999" in e.value.message
    )


async def test_recommend_without_release_vectors_is_503(course_snapshot: Snapshot) -> None:
    with pytest.raises(ToolError) as e:
        await call(course_snapshot, "recommend_courses", basket_codes=["01001"])
    assert (e.value.code, e.value.status) == ("embeddings_unavailable", 503) and e.value.fix


async def test_recommend_without_the_model_works_for_a_basket_but_not_for_text(
    embedded_snapshot: Snapshot,
) -> None:
    reset_embedder()  # the model is not installed on this server
    out = await call(embedded_snapshot, "recommend_courses", basket_codes=["02101"])
    assert codes(out)
    with pytest.raises(ToolError) as e:
        await call(embedded_snapshot, "recommend_courses", interests_text="compilers")
    assert (e.value.code, e.value.status) == ("embedding_model_unavailable", 503)
    assert "basket_codes" in e.value.fix


async def test_recommend_refuses_text_when_the_model_differs_from_the_release(
    embedded_snapshot: Snapshot,
) -> None:
    from catalogue.fake_embedder import FakeEmbedder

    set_embedder(FakeEmbedder("another-model"))
    with pytest.raises(ToolError) as e:
        await call(embedded_snapshot, "recommend_courses", interests_text="compilers")
    assert e.value.code == "embedding_model_unavailable"  # vectors of two models never mix


async def test_recommend_paging_and_bad_cursor(embedded_snapshot: Snapshot) -> None:
    first = await call(embedded_snapshot, "recommend_courses", basket_codes=["02101"], limit=1)
    assert first["next_cursor"] and first["total"] == 5
    assert any("cursor" in s for s in first["next_steps"])
    second = await call(
        embedded_snapshot,
        "recommend_courses",
        basket_codes=["02101"],
        limit=1,
        cursor=first["next_cursor"],
    )
    assert codes(second) != codes(first)
    with pytest.raises(ToolError) as e:
        await call(embedded_snapshot, "recommend_courses", basket_codes=["02101"], cursor="x")
    assert e.value.code == "invalid_cursor"


async def test_search_semantic_mode_and_fallback(embedded_snapshot: Snapshot) -> None:
    q = "parsing and code generation"
    out = await call(embedded_snapshot, "search_courses", query=q, mode="semantic")
    assert out["semantic"] is True and codes(out)[0] == "02200"
    auto = await call(embedded_snapshot, "search_courses", query=q)
    assert auto["semantic"] is False and auto["items"] == []

    reset_embedder()  # no model: fuzzy only, said so, no error
    out = await call(embedded_snapshot, "search_courses", query="programming", mode="semantic")
    assert out["semantic"] is False and codes(out)[:2] == ["02101", "02111"]
    assert any("unavailable" in s for s in out["next_steps"])


async def test_search_semantic_without_release_vectors_falls_back(
    course_snapshot: Snapshot,
) -> None:
    out = await call(course_snapshot, "search_courses", query="mathematics", mode="semantic")
    assert out["semantic"] is False and codes(out)[0] == "01001"


async def test_dataset_info_names_the_embedding_model(
    embedded_snapshot: Snapshot, course_snapshot: Snapshot
) -> None:
    assert (await call(embedded_snapshot, "get_dataset_info"))["embedding_model"] == "fake-model-v1"
    assert (await call(course_snapshot, "get_dataset_info"))["embedding_model"] is None
