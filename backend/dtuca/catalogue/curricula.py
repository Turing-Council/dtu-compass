"""Reviewed MSc programme rule files (CAT-16, ADR-014): ``dtuca/curricula/<programme_code>.json``.

Hand-written and reviewed, shipped in the package (hatch includes every file under ``dtuca``), so a
fix deploys on merge. ``load_curricula`` parses them once into an immutable map; ``served`` is the
subset the current release can answer for: a programme with a course code missing from the release
is hidden and logged (the pipeline's validation report warns about it too; publishing never stops).
"""

import hashlib
import json
import logging
from collections.abc import Collection, Mapping
from functools import cache, lru_cache
from pathlib import Path
from types import MappingProxyType

from dtuca.catalogue.snapshot import Snapshot
from dtuca.domain.curriculum import Curriculum, curriculum_from_dict

log = logging.getLogger(__name__)

CURRICULA_DIR = Path(__file__).parent.parent / "curricula"


@cache
def load_curricula() -> Mapping[str, Curriculum]:
    """Every file, by programme code. A bad file raises ``ValueError`` naming it (CI runs this)."""
    out: dict[str, Curriculum] = {}
    for path in sorted(CURRICULA_DIR.glob("*.json")):
        try:
            cur = curriculum_from_dict(json.loads(path.read_text(encoding="utf-8")))
        except ValueError as e:
            raise ValueError(f"{path.name}: {e}") from e
        if cur.programme_code != path.stem:
            raise ValueError(f"{path.name}: programme_code {cur.programme_code!r} is not the name")
        out[cur.programme_code] = cur
    return MappingProxyType(out)


@cache
def fingerprint() -> str:
    """Changes when a rule changes: part of the REST ETag, which otherwise only moves with the
    release (the files change on deploy, not with a release)."""
    return hashlib.blake2s(repr(load_curricula()).encode(), digest_size=6).hexdigest()


def curriculum_codes(cur: Curriculum) -> frozenset[str]:
    """Every course code a curriculum names, older-intake additions included."""
    return frozenset(
        c
        for cat in cur.categories
        for g in cat.groups
        for c in (*g.codes, *(c for _, codes in g.also_before for c in codes))
    )


def missing_codes(cur: Curriculum, known: Collection[str]) -> list[str]:
    return sorted(curriculum_codes(cur) - set(known))


@lru_cache(maxsize=1)
def _served(release_id: int, known: frozenset[str]) -> Mapping[str, Curriculum]:
    out: dict[str, Curriculum] = {}
    for code, cur in load_curricula().items():
        if missing := missing_codes(cur, known):
            log.warning(
                "programme %s hidden: %d course codes missing from release %d: %s",
                code,
                len(missing),
                release_id,
                ", ".join(missing[:20]),
            )
        else:
            out[code] = cur
    return MappingProxyType(out)


def served(snap: Snapshot) -> Mapping[str, Curriculum]:
    """The programmes whose every course code is in the snapshot (computed once per release)."""
    return _served(snap.release_id, snap.all_codes)
