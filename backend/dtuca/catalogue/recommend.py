"""Course recommendations from a basket and free text (REC-01..05, 02-architecture §4.4).

The query vector is ``w_b * mean(basket vectors) + w_t * text vector`` (50/50 when both are given,
``TEXT_WEIGHT``; with one input that input alone). A course scores the cosine between its vector
and the query vector, so ``M @ v / |v|`` over unit vectors. That score is a sum over the inputs:
basket course ``i`` contributes ``w_b / n * cos(i, course) / |v|`` and the text
``w_t * cos(text, course) / |v|`` (``Contribution.contribution``); ``similarity`` is the plain
cosine to that input.

Left out: the basket itself, near-duplicates (a cosine to any basket course of at least
``duplicate_cosine``, calibrated per model: renamed or cloned courses), point-lock courses (credit
overlap with a basket course, in either direction), and whatever the shared ``CourseFilter`` drops
(REC-03). A course is named once: of two versions with the same title the one most students take
stays, and none when it is the title of a basket course (``_title_key``).
Pure given the snapshot and the text vector; paging reuses the search cursor.
"""

import hashlib
import re
import unicodedata
from functools import lru_cache
from typing import Literal

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, Field

from dtuca.catalogue.fit import PlanFit
from dtuca.catalogue.search import (
    MAX_LIMIT,
    CourseFilter,
    CourseHit,
    Reason,
    decode_offset,
    encode_cursor,
    hit,
    matching,
    most_taken_first,
)
from dtuca.catalogue.snapshot import Snapshot

TEXT_WEIGHT = 0.5
MAX_BASKET = 20
UNLOCKED_LIMIT = 50
# A title made only of these words says what kind of course it is, not what it is about: "Final
# Thesis" and "Programming Project" are each the name of several different courses.
_KIND_NOUNS = frozenset("thesis project projects internship special".split())
_KIND_WORDS = _KIND_NOUNS | frozenset(
    "course courses work final individual introductory programming engineering bachelor bachelors "
    "master masters beng bsc meng msc phd diploma of in the a and".split()
)


class RecommendRequest(BaseModel):
    basket: list[str] = Field(default_factory=list, max_length=MAX_BASKET)
    text: str | None = None  # only fingerprints the cursor: the caller embeds it
    filter: CourseFilter = Field(default_factory=CourseFilter)
    limit: int = Field(default=20, ge=1, le=MAX_LIMIT)
    cursor: str | None = None
    text_weight: float = Field(default=TEXT_WEIGHT, ge=0, le=1)
    grade_counts: bool = False


class Contribution(BaseModel):
    source: Literal["course", "text"]
    code: str | None = Field(description="The basket course; null for the interests text.")
    similarity: float = Field(description="Cosine between this input and the course, -1..1.")
    contribution: float = Field(description="Share of `score` this input accounts for.")


class Recommendation(CourseHit):
    score: float = Field(description="Cosine of the combined query vector and the course.")
    breakdown: list[Contribution] = Field(description="Largest contribution first.")


class IgnoredCode(BaseModel):
    code: str
    reason: Literal["unknown_code", "no_embedding"]


class Unlocked(BaseModel):
    code: str
    title_en: str | None
    via: list[str] = Field(description="Basket courses it lists as a prerequisite.")
    mandatory_met: bool = Field(description="Every mandatory prerequisite group is in the basket.")


class PrereqsUnlocked(BaseModel):
    """REC-05: courses that list a basket course as a prerequisite (current courses only)."""

    count: int
    courses: list[Unlocked] = Field(description=f"Fully unlocked first; at most {UNLOCKED_LIMIT}.")


class RecommendPage(BaseModel):
    release_id: int
    total: int
    items: list[Recommendation]
    next_cursor: str | None
    basket_used: list[str]
    basket_ignored: list[IgnoredCode]
    text_weight: float = Field(description="Weight of the text input actually applied, 0..1.")
    prereqs_unlocked: PrereqsUnlocked


def _words(title: str) -> list[str]:
    """Lower case without punctuation; + and # stay, so C, C++ and C# differ."""
    plain = re.sub("['\u2019]", "", unicodedata.normalize("NFKC", title).casefold())
    return re.findall(r"[\w+#]+", plain)


@lru_cache(maxsize=8192)  # asked for every candidate on every call; the catalogue's titles repeat
def _title_key(title: str | None) -> str | None:
    """What two versions of one course share: the English title, without case, punctuation or extra
    spaces. None when that says nothing: no title, or only the kind of course (a note in brackets
    does not count, as in "Project Course (Physics and Engineering)")."""
    words = _words(title or "")
    core = set(_words(re.sub(r"\([^)]*\)", " ", title or "")))
    if not words or (core & _KIND_NOUNS and core <= _KIND_WORDS):
        return None
    return " ".join(words)


def _once(snap: Snapshot, basket: list[str], codes: list[str]) -> list[str]:
    """``codes`` without the courses whose title a basket course or an earlier one already has."""
    seen = {_title_key(snap.latest[b].title_en) for b in basket if b in snap.latest}
    out = []
    for code in codes:
        key = _title_key(snap.latest[code].title_en)
        if key is None or key not in seen:
            out.append(code)
            seen.add(key)
    return out


def _unlocked(snap: Snapshot, basket: set[str]) -> list[Unlocked]:
    via: dict[str, set[str]] = {}
    for b in basket:
        for course, _kind in snap.unlocks.get(b, ()):
            if course in snap.current and course not in basket:
                via.setdefault(course, set()).add(b)
    out = []
    for code, by in via.items():
        groups: dict[int, set[str]] = {}
        for p in snap.latest[code].prereqs:
            if p.kind == "mandatory":
                groups.setdefault(p.group_id, set()).add(p.from_code)
        out.append(
            Unlocked(
                code=code,
                title_en=snap.latest[code].title_en,
                via=sorted(by),
                mandatory_met=all(g & basket for g in groups.values()),
            )
        )
    return sorted(out, key=lambda u: (not u.mandatory_met, u.code))


def _fingerprint(req: RecommendRequest, fit: PlanFit | None) -> str:
    basket = sorted(req.basket)
    raw = f"{basket}|{req.text}|{req.filter.model_dump_json()}|{req.text_weight}|{fit and fit.key}"
    return hashlib.blake2s(raw.encode(), digest_size=6).hexdigest()


def recommend(
    snap: Snapshot,
    req: RecommendRequest,
    text_vector: NDArray[np.float32] | None,
    duplicate_cosine: float,
    fit: PlanFit | None = None,
) -> RecommendPage:
    """``req.basket`` holds normalised codes. Needs ``snap.embeddings`` and at least one input.
    ``fit`` is the plan behind ``filter.fits_terms`` / ``prereqs_met`` (ValueError without it)."""
    emb = snap.embeddings
    if emb is None:
        raise ValueError("the snapshot has no embeddings")
    basket = list(dict.fromkeys(req.basket))
    used = [c for c in basket if c in emb.index]
    ignored = [
        IgnoredCode(code=c, reason="no_embedding" if c in snap.latest else "unknown_code")
        for c in basket
        if c not in emb.index
    ]
    if not used and text_vector is None:
        raise ValueError("no usable input")

    if text_vector is None:
        w_t = 0.0
    else:
        w_t = req.text_weight if used else 1.0
    w_b = 1.0 - w_t
    matrix = emb.matrix
    rows = [emb.index[c] for c in used]
    query = np.zeros(matrix.shape[1], dtype=np.float32)
    if used:
        query += w_b * matrix[rows].mean(axis=0)
    if text_vector is not None:
        query += w_t * text_vector
    norm = max(float(np.linalg.norm(query)), 1e-9)
    score = matrix @ query / norm
    basket_sims = matrix @ matrix[rows].T  # (courses, basket)
    text_sims = matrix @ text_vector if text_vector is not None else None

    locked: set[str] = set()
    for b in basket:
        if b in snap.latest:
            locked.update(snap.latest[b].point_lock_codes)
    candidates = []
    for c in sorted(matching(snap, req.filter, fit) & emb.index.keys()):
        i = emb.index[c]
        if c in basket or c in locked:
            continue
        if used and basket_sims[i].max() >= duplicate_cosine:
            continue
        if any(b in snap.latest[c].point_lock_codes for b in basket):
            continue
        candidates.append(c)
    ties = most_taken_first(snap, candidates)  # the order among equal scores (SRCH-06)
    versions = _once(snap, basket, ties)  # before ranking: the version most students take stays
    order = sorted(versions, key=lambda c: -score[emb.index[c]])

    fp = _fingerprint(req, fit)
    start = decode_offset(req.cursor, snap.release_id, fp) if req.cursor else 0
    end = start + req.limit
    items = []
    for c in order[start:end]:
        i = emb.index[c]
        parts = [
            Contribution(
                source="course",
                code=b,
                similarity=round(float(basket_sims[i, j]), 4),
                contribution=round(float(w_b / len(used) * basket_sims[i, j] / norm), 4),
            )
            for j, b in enumerate(used)
        ]
        if text_sims is not None:
            parts.append(
                Contribution(
                    source="text",
                    code=None,
                    similarity=round(float(text_sims[i]), 4),
                    contribution=round(float(w_t * text_sims[i] / norm), 4),
                )
            )
        parts.sort(key=lambda p: -p.contribution)
        base = hit(snap, c, fit, req.filter, grade_counts=req.grade_counts).model_dump()
        # The input that contributed most is the reason it is similar.
        base["reasons"] = [Reason(kind="similar_to", similar_to=parts[0].code), *base["reasons"]]
        items.append(
            Recommendation(
                **base,
                score=round(float(score[i]), 4),
                breakdown=parts,
            )
        )
    unlocked = _unlocked(snap, set(basket))
    return RecommendPage(
        release_id=snap.release_id,
        total=len(order),
        items=items,
        next_cursor=encode_cursor(snap.release_id, fp, end) if end < len(order) else None,
        basket_used=used,
        basket_ignored=ignored,
        text_weight=w_t,
        prereqs_unlocked=PrereqsUnlocked(count=len(unlocked), courses=unlocked[:UNLOCKED_LIMIT]),
    )
