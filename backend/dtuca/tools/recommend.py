"""``recommend_courses`` (AGT-02, REC-01..05/08, 02-architecture §4.4 and §5.1).

``POST`` although it only reads: a basket is the student's plan or passed courses and
``interests_text`` is free text, and §5 keeps both out of URLs, CDN keys and access logs. Cost
weight 3 (SEC-03): the text is embedded on the request. Without ``interests_text`` no model is
needed, only the release's vectors.
"""

import os
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from dtuca.catalogue.embeddings import QUERY_TOKENS_RECOMMEND, embedder_for, spec_for
from dtuca.catalogue.recommend import (
    MAX_BASKET,
    TEXT_WEIGHT,
    RecommendPage,
    RecommendRequest,
    recommend,
)
from dtuca.catalogue.search import MAX_LIMIT, CourseFilter, InvalidCursorError
from dtuca.catalogue.snapshot import DataAsOf
from dtuca.domain.codes import normalise_code
from dtuca.tools.courses import plan_fit
from dtuca.tools.plans import PlanSource
from dtuca.tools.registry import ToolCtx, ToolError, tool

MAX_TEXT_CHARS = 2000


def _text_weight() -> float:
    """REC-01: the share of the interests text when a basket is given too (default 0.5)."""
    try:
        weight = float(os.environ.get("RECOMMEND_TEXT_WEIGHT", TEXT_WEIGHT))
    except ValueError:
        return TEXT_WEIGHT
    return min(max(weight, 0.0), 1.0)


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RecommendCoursesIn(PlanSource):
    basket_codes: list[str] = Field(
        default_factory=list,
        max_length=MAX_BASKET,
        description="Courses the student has taken, plans or likes (02105, ku181). At most 20.",
    )
    interests_text: str | None = Field(
        default=None,
        max_length=MAX_TEXT_CHARS,
        description="What the student wants to learn, in their own words (any language). "
        "Only the first 256 tokens count.",
    )
    filter: CourseFilter = Field(
        default_factory=CourseFilter,
        description="The same filter as search_courses; unset or empty means no restriction. "
        "`fits_terms` and `prereqs_met` also need a plan (plan_json, plan_link or plan_id).",
    )
    cursor: str | None = Field(
        default=None, max_length=200, description="next_cursor of the previous page, unchanged."
    )
    limit: int = Field(default=20, ge=1, le=MAX_LIMIT, description="Page size, at most 50.")
    include: list[Literal["grade_counts"]] = Field(
        default_factory=list,
        max_length=1,
        description="grade_counts: per item, how many students got each grade over all terms.",
    )

    @model_validator(mode="after")
    def _some_input(self) -> Self:
        if not self.basket_codes and not (self.interests_text or "").strip():
            raise ValueError("give basket_codes, interests_text or both")
        return self


def _recommend_cost(inp: RecommendCoursesIn) -> int:
    """3, plus 1 when it checks every course against a plan (``fits_terms`` / ``prereqs_met``)."""
    return 3 + (1 if inp.filter.fits_terms or inp.filter.prereqs_met else 0)


class RecommendCoursesOut(RecommendPage):
    data_as_of: DataAsOf
    next_steps: list[str]


@tool(
    "recommend_courses",
    """
    Recommend DTU courses similar to a basket of courses and/or a free-text description of
    interests. Scores are cosine similarity of text embeddings; the basket (mean of its courses)
    and the text are weighted 50/50 when both are given. Leaves out the basket, near-duplicates of
    basket courses, and courses that overlap them in credit (point locks). A course is named once:
    of two courses with the same English title (ignoring case, spaces and punctuation), e.g. a 5 and
    a 10 ECTS version under two codes, the one most students take stays, and none when a basket
    course has that title. Titles that only name a kind of course ("Final Thesis", "Programming
    Project") are never merged, and search_courses lists every code. `filter` is the same as
    in search_courses (use `filter.within_codes` to rank a list you already have). To fill terms
    of a plan, give the plan (`plan_json`, `plan_link`, or on /mcp your `plan_id`) with
    `filter.fits_terms` (offered then, no schedule clash, not already in the plan) and
    `filter.prereqs_met` (mandatory prerequisites covered by the plan); each item's `fits_terms`
    says which of the terms it fits, so several terms need one call.
    Each item has the course fields of search_courses plus `score` and a `breakdown`: for every
    basket course and for the text, its `similarity` to the item and its `contribution` to `score`
    (the contributions add up to it). `prereqs_unlocked` lists courses that require a basket
    course, with `mandatory_met` true when the basket covers all their mandatory prerequisites.
    Every item's `reasons` starts with `similar_to` (the basket course that contributed most, null
    for the interests text), then the filter criteria it meets (see search_courses).
    Pages with `cursor`/`next_cursor`. Codes that are unknown or have no text are listed in
    `basket_ignored`. Needs the catalogue's embeddings: answers 503 `embeddings_unavailable` when
    the release has none, or `embedding_model_unavailable` when `interests_text` cannot be embedded
    (retry with `basket_codes` only).
    Typical sequence: search_courses or parse_study_planner_text -> recommend_courses ->
    get_courses(detail="stats") for the shortlist.
    """,
    cost=3,
    cost_of=_recommend_cost,
    http="POST",
)
def recommend_courses(ctx: ToolCtx, inp: RecommendCoursesIn) -> RecommendCoursesOut:
    snap = ctx.snapshot
    fit = plan_fit(ctx, inp, inp.filter)  # before anything is embedded
    if snap.embeddings is None:
        raise ToolError(
            "embeddings_unavailable",
            "This catalogue release has no course embeddings.",
            "Use search_courses with filters instead; try again after the next release.",
            status=503,
        )
    model = snap.embeddings.model
    basket = [normalise_code(c) or c.strip().upper() for c in inp.basket_codes]
    text = (inp.interests_text or "").strip() or None
    vector = None
    if text:
        embedder = embedder_for(model)
        if embedder is None:
            raise ToolError(
                "embedding_model_unavailable",
                "The text embedding model is not available on this server.",
                "Retry with basket_codes only, or without interests_text.",
                status=503,
            )
        vector = embedder.embed_one(text, "query", QUERY_TOKENS_RECOMMEND)
    if vector is None and not any(c in snap.embeddings.index for c in basket):
        raise ToolError(
            "no_usable_input",
            f"None of the basket codes has a course embedding: {', '.join(basket)}.",
            "Check the codes with get_courses, or add interests_text.",
            status=422,
        )
    spec = spec_for(model)
    req = RecommendRequest(
        basket=basket,
        text=text,
        filter=inp.filter,
        limit=inp.limit,
        cursor=inp.cursor,
        text_weight=_text_weight(),
        grade_counts="grade_counts" in inp.include,
    )
    try:
        page = recommend(snap, req, vector, spec.duplicate_cosine if spec else 0.99, fit)
    except InvalidCursorError as e:
        raise ToolError(
            "invalid_cursor",
            "The cursor was not produced by recommend_courses.",
            "Omit `cursor` to start from the first page, or pass `next_cursor` unchanged.",
            status=422,
        ) from e
    steps = ["get_courses(codes=[...], detail='stats') for grades and evaluations."]
    if page.next_cursor:
        steps.insert(0, "More results: call again with the same arguments and cursor=next_cursor.")
    if not page.items:
        steps = ["No match: loosen the filter or add more basket courses."]
    if page.basket_ignored:
        steps.append("basket_ignored lists codes that were not used; check them with get_courses.")
    return RecommendCoursesOut(**page.model_dump(), data_as_of=ctx.data_as_of, next_steps=steps)
