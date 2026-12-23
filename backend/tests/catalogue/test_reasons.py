"""``reasons``: why each course is in a proactive row (SRCH-02/06, REC-01/03)."""

from dataclasses import replace

import pytest

from dtuca.catalogue.recommend import RecommendRequest, recommend
from dtuca.catalogue.search import CourseFilter, SearchPage, SearchRequest, search
from dtuca.catalogue.snapshot import Snapshot
from dtuca.domain.metrics import EvalStats

from .factories import offering, snapshot, stats
from .fake_embedder import FakeEmbedder


@pytest.fixture
def snap() -> Snapshot:
    return snapshot(
        offering(
            "01001",
            study_lines=("MATH",),
            stats=stats(rating=4.0, workload=3.0, votes=50),
        ),
        offering(
            "01002",
            study_lines=("MATH", "PHYS"),
            stats=stats(rating=3.0, workload=4.5, votes=20),
        ),
        offering("KU181", stats=stats(rating=4.5, workload=2.0, votes=12)),
        offering("02001"),  # no data at all
    )


def run(snap: Snapshot, sort: str = "relevance", **f: object) -> SearchPage:
    req = SearchRequest(filter=CourseFilter.model_validate(f), sort=sort)
    return search(snap, req)


def reasons(page: SearchPage) -> dict[str, list[tuple[str, float | None, int | None]]]:
    return {h.code: [(r.kind, r.value, r.votes) for r in h.reasons] for h in page.items}


def test_a_plain_listing_has_no_reasons(snap: Snapshot) -> None:
    assert all(h.reasons == [] for h in run(snap).items)


def test_light_and_well_rated_row_carries_the_numbers_and_their_n(snap: Snapshot) -> None:
    page = run(snap, "best_value", min_votes=10, rating_min=4, workload_max=3)
    assert [h.code for h in page.items] == ["KU181", "01001"]
    assert reasons(page)["KU181"] == [("well_rated", 4.5, 12), ("light_workload", 2.0, 12)]


def test_best_value_sort_alone_never_calls_a_course_what_its_numbers_deny(
    snap: Snapshot,
) -> None:
    page = run(snap, "best_value", min_votes=10)
    assert reasons(page)["01002"] == []  # rating 3.0, workload 4.5: neither well rated nor light
    assert [k for k, _, _ in reasons(page)["KU181"]] == ["well_rated", "light_workload"]
    assert [k for k, _, _ in reasons(page)["01001"]] == ["light_workload"]  # 4.0 is not High
    assert reasons(run(snap, "best_value", within_codes=["02001"])) == {"02001": []}


def test_votes_is_the_n_behind_that_average_not_the_largest_question(snap: Snapshot) -> None:
    o = snap.latest["01001"]
    ev = replace(
        o.stats.eval, rating=EvalStats(48, 4.0, None, 0), workload=EvalStats(7, 3.0, None, 0)
    )
    s = snapshot(o.model_copy(update={"stats": o.stats.model_copy(update={"eval": ev})}))
    got = reasons(run(s, rating_min=4, workload_max=3))
    assert got["01001"] == [("well_rated", 4.0, 48), ("light_workload", 3.0, 7)]


def test_study_line_reason_lists_the_requested_lines_the_course_is_in(snap: Snapshot) -> None:
    page = run(snap, study_lines=["PHYS", "MATH", "ZZZ"])
    assert {h.code: [r.study_lines for r in h.reasons] for h in page.items} == {
        "01001": [["MATH"]],
        "01002": [["MATH", "PHYS"]],
    }


def test_recommendation_reasons_name_the_closest_input(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    req = RecommendRequest(basket=["02101"])
    first = recommend(embedded_snapshot, req, None, 0.99).items[0]
    assert [(r.kind, r.similar_to) for r in first.reasons] == [("similar_to", "02101")]
    text = embedder.embed(["matrices"], "query", 256)[0]
    by_text = recommend(embedded_snapshot, RecommendRequest(text="matrices"), text, 0.99)
    assert [(r.kind, r.similar_to) for r in by_text.items[0].reasons] == [("similar_to", None)]
