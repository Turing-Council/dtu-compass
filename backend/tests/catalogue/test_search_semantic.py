"""The gated semantic stage of ``search`` (02-architecture §4.3, SRCH-01)."""

import pytest

from dtuca.catalogue.embeddings import Vector
from dtuca.catalogue.search import (
    CourseFilter,
    QueryEmbed,
    SearchPage,
    SearchRequest,
    _semantic_ranking,
    search,
)
from dtuca.catalogue.snapshot import Snapshot

from .factories import offering, snapshot, stats
from .fake_embedder import FakeEmbedder, recs_for


class Spy:
    """A ``QueryEmbed`` over the fake model that counts its calls."""

    def __init__(self, fake: FakeEmbedder) -> None:
        self.fake, self.calls = fake, 0

    def __call__(self, q: str) -> Vector:
        self.calls += 1
        vec: Vector = self.fake.embed([q], "query", 128)[0]
        return vec


def run(
    snap: Snapshot, embed: QueryEmbed | None, min_cosine: float = 0.0, **kw: object
) -> SearchPage:
    return search(snap, SearchRequest.model_validate(kw), embed, min_cosine)


def codes(page: SearchPage) -> list[str]:
    return [h.code for h in page.items]


QUERY = "parsing and code generation"  # no title is close to this: only a course text shares words


def test_meaning_finds_the_course_when_no_title_matches(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    spy = Spy(embedder)
    page = run(embedded_snapshot, spy, q=QUERY, mode="semantic")
    assert page.semantic and spy.calls == 1
    assert codes(page)[0] == "02200"
    assert run(embedded_snapshot, spy, q=QUERY, mode="auto").items == []  # fuzzy alone: nothing


def test_auto_never_embeds(embedded_snapshot: Snapshot, embedder: FakeEmbedder) -> None:
    spy = Spy(embedder)
    for q in (QUERY, "compiler", "02200", "intro"):
        assert not run(embedded_snapshot, spy, q=q).semantic
    assert spy.calls == 0


def test_submit_embeds_only_long_queries_without_a_title_match(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    spy = Spy(embedder)
    assert run(embedded_snapshot, spy, q=QUERY, mode="submit").semantic  # 9 words, no title
    assert spy.calls == 1
    assert not run(embedded_snapshot, spy, q="compiler design", mode="submit").semantic  # 2 words
    title = run(embedded_snapshot, spy, q="Introductory Programming", mode="submit")
    assert not title.semantic and spy.calls == 1  # a title match, however many words
    assert codes(title)[:2] == ["02101", "02111"]


def test_semantic_mode_embeds_short_queries_but_not_an_exact_code(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    spy = Spy(embedder)
    assert run(embedded_snapshot, spy, q="compiler", mode="semantic").semantic
    exact = run(embedded_snapshot, spy, q="02200", mode="semantic")
    assert not exact.semantic and codes(exact) == ["02200"] and spy.calls == 1


def test_without_a_model_the_search_stays_fuzzy(embedded_snapshot: Snapshot) -> None:
    page = run(embedded_snapshot, None, q="programming", mode="semantic")
    assert not page.semantic and codes(page)[:2] == ["02101", "02111"]
    bare = run(embedded_snapshot, None, q="programming")
    assert codes(page) == codes(bare)


def test_snapshot_without_vectors_stays_fuzzy(
    course_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    spy = Spy(embedder)
    assert not run(course_snapshot, spy, q="mathematics", mode="semantic").semantic
    assert spy.calls == 0


def test_filters_apply_before_the_semantic_ranking(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("dtuca.catalogue.search.SEMANTIC_TOP_K", 1)
    q = "compiler parsing code generation for a language and processes scheduling"
    spy = Spy(embedder)
    assert _semantic_ranking(embedded_snapshot, q, spy, embedded_snapshot.current, 0.0) == ["02200"]
    danish = embedded_snapshot.facets["languages"]["Danish"]
    assert _semantic_ranking(embedded_snapshot, q, spy, danish, 0.0) == ["02210"]
    flt = CourseFilter.model_validate({"languages": ["Danish"]})
    page = run(embedded_snapshot, spy, q=q, mode="semantic", filter=flt)
    assert codes(page) == ["02210"]


def test_min_cosine_drops_far_courses(embedded_snapshot: Snapshot, embedder: FakeEmbedder) -> None:
    near = run(embedded_snapshot, Spy(embedder), min_cosine=0.4, q=QUERY, mode="semantic")
    assert codes(near) == ["02200"]
    assert (
        run(embedded_snapshot, Spy(embedder), min_cosine=0.99, q=QUERY, mode="semantic").total == 0
    )


def test_fusion_keeps_a_fuzzy_hit_that_meaning_misses(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    page = run(
        embedded_snapshot, Spy(embedder), min_cosine=0.99, q="Linear Algebra", mode="semantic"
    )
    assert codes(page) == ["01002"]  # no vector is that close, the title still matches


def test_pages_are_stable_and_cursors_work(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    spy = Spy(embedder)
    first = run(embedded_snapshot, spy, q="programming python", mode="semantic", limit=2)
    assert first.next_cursor
    second = run(
        embedded_snapshot,
        spy,
        q="programming python",
        mode="semantic",
        limit=2,
        cursor=first.next_cursor,
    )
    everything = run(embedded_snapshot, spy, q="programming python", mode="semantic", limit=50)
    assert codes(first) + codes(second) == codes(everything)[: len(codes(first) + codes(second))]


@pytest.mark.parametrize("min_cosine", [0.0, 0.99])  # by meaning and title; by title only
def test_equal_matches_by_meaning_put_the_most_students_first(
    embedder: FakeEmbedder, min_cosine: float
) -> None:
    twins = tuple(
        offering(c, title_en="Robotics", stats=stats(students=n))  # same text, same vector
        for c, n in (("00001", 10), ("00002", 200))
    )
    snap = snapshot(*twins, embeddings=recs_for(embedder, twins))
    page = run(snap, Spy(embedder), min_cosine=min_cosine, q="robotics", mode="semantic")
    assert page.semantic and codes(page) == ["00002", "00001"]


def test_the_semantic_stage_returns_at_most_top_k(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("dtuca.catalogue.search.SEMANTIC_TOP_K", 2)
    page = run(embedded_snapshot, Spy(embedder), q="programming python", mode="semantic")
    assert page.total == 2
