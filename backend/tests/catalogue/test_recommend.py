"""Scoring, exclusions, breakdown and paging of ``recommend`` (REC-01..05, REC-08)."""

import numpy as np
import pytest

from dtuca.catalogue.recommend import RecommendPage, RecommendRequest, recommend
from dtuca.catalogue.snapshot import Snapshot

from .factories import offering, snapshot, stats
from .fake_embedder import FakeEmbedder, recs_for

DUP = 0.99


def run(
    snap: Snapshot, embedder: FakeEmbedder, text: str | None = None, **kw: object
) -> RecommendPage:
    req = RecommendRequest.model_validate({"text": text, **kw})
    vector = embedder.embed([text], "query", 256)[0] if text else None
    return recommend(snap, req, vector, DUP)


def codes(page: RecommendPage) -> list[str]:
    return [i.code for i in page.items]


def test_basket_ranks_related_courses_first(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    page = run(embedded_snapshot, embedder, basket=["02101"])
    assert codes(page)[0] == "02200"  # shares "programming"-like words, calculus shares none
    assert page.total == len(page.items) == len(set(codes(page)))
    scores = [i.score for i in page.items]
    assert scores == sorted(scores, reverse=True)
    assert page.text_weight == 0.0 and page.basket_used == ["02101"]


def test_leaves_out_basket_near_duplicates_point_locks_and_discontinued(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    got = codes(run(embedded_snapshot, embedder, basket=["02101", "01001"]))
    assert "02101" not in got and "01001" not in got  # the basket
    assert "02111" not in got  # same text as 02101: cosine 1.0 >= the threshold
    assert "01003" not in got  # 01003 lists 01001 as a point lock
    assert "02300" not in got  # discontinued
    assert set(got) == {"02200", "02210", "01002"}
    lock_other_way = codes(run(embedded_snapshot, embedder, basket=["01003"]))
    assert "01001" not in lock_other_way  # and the lock is found from the other side


def test_a_looser_threshold_keeps_near_duplicates_out_only_when_they_are_close(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    req = RecommendRequest(basket=["02101"])
    page = recommend(embedded_snapshot, req, None, duplicate_cosine=1.01)  # nothing is a duplicate
    assert "02111" in codes(page)


def test_text_alone_and_both_inputs(embedded_snapshot: Snapshot, embedder: FakeEmbedder) -> None:
    text = "matrices and eigenvalues"
    only_text = run(embedded_snapshot, embedder, text)
    assert codes(only_text)[0] == "01002" and only_text.text_weight == 1.0
    assert only_text.basket_used == []
    both = run(embedded_snapshot, embedder, text, basket=["02101"])
    assert both.text_weight == 0.5 and both.basket_used == ["02101"]
    # configurable: all weight on the basket ignores the text
    basket_only = run(embedded_snapshot, embedder, basket=["02101"])
    weighted = run(embedded_snapshot, embedder, text, basket=["02101"], text_weight=0.0)
    assert [i.score for i in weighted.items] == [i.score for i in basket_only.items]


def test_score_is_the_cosine_of_the_half_half_query_vector(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    text = "matrices and eigenvalues"
    page = run(embedded_snapshot, embedder, text, basket=["02101", "02210"])
    emb = embedded_snapshot.embeddings
    assert emb is not None
    mean = emb.matrix[[emb.index["02101"], emb.index["02210"]]].mean(axis=0)
    query = 0.5 * mean + 0.5 * embedder.embed([text], "query", 256)[0]
    query /= np.linalg.norm(query)
    for item in page.items:
        assert item.score == pytest.approx(
            float(emb.matrix[emb.index[item.code]] @ query), abs=1e-4
        )


def test_breakdown_lists_every_input_and_adds_up_to_the_score(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    page = run(embedded_snapshot, embedder, "matrices", basket=["02101", "02210"])
    for item in page.items:
        assert [p.code for p in item.breakdown if p.source == "course"].count("02101") == 1
        assert {(p.source, p.code) for p in item.breakdown} == {
            ("course", "02101"),
            ("course", "02210"),
            ("text", None),
        }
        assert sum(p.contribution for p in item.breakdown) == pytest.approx(item.score, abs=2e-3)
        contributions = [p.contribution for p in item.breakdown]
        assert contributions == sorted(contributions, reverse=True)
        assert all(-1 <= p.similarity <= 1 for p in item.breakdown)


def test_filter_is_the_shared_course_filter(
    embedded_snapshot: Snapshot, embedder: FakeEmbedder
) -> None:
    page = run(embedded_snapshot, embedder, basket=["02101"], filter={"languages": ["Danish"]})
    assert codes(page) == ["02210"]
    old = run(embedded_snapshot, embedder, basket=["02101"], filter={"include_discontinued": True})
    assert "02300" in codes(old)
    within = run(embedded_snapshot, embedder, basket=["02101"], filter={"within_codes": ["01002"]})
    assert codes(within) == ["01002"]


def test_paging(embedded_snapshot: Snapshot, embedder: FakeEmbedder) -> None:
    everything = codes(run(embedded_snapshot, embedder, basket=["02101"], limit=50))
    first = run(embedded_snapshot, embedder, basket=["02101"], limit=2)
    assert first.next_cursor and codes(first) == everything[:2] and first.total == len(everything)
    second = run(embedded_snapshot, embedder, basket=["02101"], limit=2, cursor=first.next_cursor)
    assert codes(second) == everything[2:4]
    other = run(embedded_snapshot, embedder, basket=["02210"], limit=2, cursor=first.next_cursor)
    assert codes(other) == codes(run(embedded_snapshot, embedder, basket=["02210"], limit=2))
    last = run(embedded_snapshot, embedder, basket=["02101"], limit=len(everything))
    assert last.next_cursor is None


def test_equal_scores_put_the_most_students_first(embedder: FakeEmbedder) -> None:
    offs = (
        offering("A1", title_en="Alpha"),
        offering("B1", title_en="Robotics", stats=stats(students=10)),
        offering("B2", title_en="Robotics", stats=stats(students=200)),
    )
    snap = snapshot(*offs, embeddings=recs_for(embedder, offs))
    assert codes(run(snap, embedder, basket=["A1"]))[0] == "B2"


def test_unknown_and_vectorless_codes_are_reported_not_fatal(embedder: FakeEmbedder) -> None:
    offs = (offering("A1", title_en="Alpha"), offering("B1", title_en="Beta"), offering("C1"))
    recs = recs_for(embedder, offs[:2])  # C1 has no vector
    snap = snapshot(*offs, embeddings=recs)
    page = run(snap, embedder, basket=["A1", "C1", "ZZZZZ"])
    assert page.basket_used == ["A1"]
    assert [(i.code, i.reason) for i in page.basket_ignored] == [
        ("C1", "no_embedding"),
        ("ZZZZZ", "unknown_code"),
    ]
    assert codes(page) == ["B1"]  # C1 has no vector, so it cannot be recommended either


def test_prereqs_unlocked_summary(embedded_snapshot: Snapshot, embedder: FakeEmbedder) -> None:
    page = run(embedded_snapshot, embedder, basket=["02101"])
    unlocked = {u.code: u for u in page.prereqs_unlocked.courses}
    assert page.prereqs_unlocked.count == 2
    assert unlocked["02200"].via == ["02101"] and not unlocked["02200"].mandatory_met
    assert unlocked["02210"].mandatory_met  # only recommended edges: nothing mandatory missing
    assert page.prereqs_unlocked.courses[0].code == "02210"  # fully unlocked first
    full = run(embedded_snapshot, embedder, basket=["02101", "02210"])
    assert [(u.code, u.mandatory_met) for u in full.prereqs_unlocked.courses] == [("02200", True)]


def test_needs_vectors_and_an_input(embedder: FakeEmbedder) -> None:
    with pytest.raises(ValueError, match="embeddings"):
        recommend(snapshot(offering("A1")), RecommendRequest(basket=["A1"]), None, DUP)
    snap = snapshot(offering("A1"), embeddings=recs_for(embedder, (offering("A1"),)))
    with pytest.raises(ValueError, match="input"):
        recommend(snap, RecommendRequest(basket=["NOPE"]), None, DUP)
