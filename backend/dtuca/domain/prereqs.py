"""Prerequisite text to structured edges (CAT-09).

`01001/01003, 02101. Recommended: 02105` becomes the OR-group {01001, 01003} (any one satisfies it),
the group {02101}, and a recommended group {02105}. A clause is turned into edges only when it is
nothing but codes and connectors; anything else (prose, an ambiguous "a, b or c") becomes an
informational hint and never an edge. One shape with a comma and "or" is read: DTU's "codes , free
text", where the text names no course and offers nothing instead of the codes.
"""

import re
from dataclasses import dataclass
from enum import StrEnum

from dtuca.domain.codes import extract_codes

_MARKER = re.compile(
    r"\b(recommended|mandatory|anbefalet|obligatorisk)\b(?:\s+(?:academic\s+)?prerequisites?)?\s*:",
    re.IGNORECASE,
)
_SENTENCE = re.compile(r"\.(?=\s|$)|[;\n]")
_ITEM_SEPARATOR = re.compile(r"[,&+]")
# Lookarounds, not `\s+...\s+`: a consuming pattern eats the space the next word needs,
# so `a or b or c` would leave the second `or` behind.
_WORD_AND = re.compile(r"(?<!\S)(?:and|og)(?!\S)", re.IGNORECASE)
_WORD_OR = re.compile(r"(?<!\S)(?:or|eller)(?!\S)", re.IGNORECASE)
_OR = re.compile(r"(?<!\S)(?:or|eller)(?!\S)|/", re.IGNORECASE)
# DTU writes AND as a dot glued between codes or groups: `01904.02326`, `(a/b).(c/d)`. Only used
# on items that are already known to be nothing but codes and connectors.
_DOT_AND = re.compile(r"(?<=[0-9A-Za-z)])\s*\.\s*(?=[0-9A-Za-z(])")
_FILLER = re.compile(r"\b(?:courses?|kurser?|the)\b|[()]", re.IGNORECASE)
_BULLET = re.compile(r"^\s*[-*•]\s*")
# DTU puts a space before the comma that ends the codes and starts the free text.
_CODES_END = re.compile(r"\s,")
# Words that make the text an alternative to the codes ("or equivalent", "a similar course") or
# take the demand back ("not required", "unless").
_INSTEAD = re.compile(
    r"\b(?:equivalent|similar|corresponding|comparable|alternativ\w*|either|instead|otherwise"
    r"|tilsvarende|lignende|unless|medmindre|med mindre|any other|another|elsewhere"
    r"|not (?:a )?(?:required|requirement|mandatory|necessary)|ikke (?:et )?krav)\b",
    re.IGNORECASE,
)
_OPENS_WITH_OR = re.compile(r"(?:^|[,:])\s*(?:and\s*/\s*)?(?:or|eller)\b", re.IGNORECASE)
_BRACKETS = re.compile(r"\([^()]*\)")
_NOTHING = frozenset({"none", "no", "ingen", "n/a", "na", "-", "\u2013", ""})


class PrereqKind(StrEnum):
    MANDATORY = "mandatory"
    RECOMMENDED = "recommended"
    LEGACY = "legacy"  # DTU's old "Recommended Academic prerequisites" field


_MARKER_KINDS = {
    "recommended": PrereqKind.RECOMMENDED,
    "anbefalet": PrereqKind.RECOMMENDED,
    "mandatory": PrereqKind.MANDATORY,
    "obligatorisk": PrereqKind.MANDATORY,
}


@dataclass(frozen=True, slots=True)
class PrereqGroup:
    """Alternatives: taking any one of `codes` satisfies the group."""

    codes: tuple[str, ...]
    kind: PrereqKind


@dataclass(frozen=True, slots=True)
class PrereqHint:
    """A clause we could not parse confidently; shown to the student, never checked.

    `codes` are the course codes mentioned in the text. They are informational only: they
    never become edges, and "subsequent courses" come from reversing edges only (CAT-09),
    not from hints. Whether hint codes should also count is a spec question.
    """

    text: str
    kind: PrereqKind
    codes: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class PrereqParse:
    groups: tuple[PrereqGroup, ...]
    hints: tuple[PrereqHint, ...]


def _clean(text: str) -> str:
    return re.sub(r"<[^>]+>", "\n", text.replace("<br />", "\n").replace("<br>", "\n"))


def _item_groups(item: str) -> list[tuple[str, ...]] | None:
    """Groups of one comma-separated item, or `None` if it is not purely codes and connectors."""
    codes = extract_codes(item)
    if not codes:
        return None
    if _WORD_OR.search(item) and _WORD_AND.search(item):
        return None  # "a or b and c": precedence is ambiguous, like "a, b or c"
    rest = item.upper()
    for code in codes:
        rest = rest.replace(code, " ")
    rest = _OR.sub(" ", _WORD_AND.sub(" ", _FILLER.sub(" ", rest)))
    if rest.strip(" \t.:-\u2013"):
        return None
    parts = [q for p in _WORD_AND.split(item) for q in _DOT_AND.split(p)]
    return [tuple(extract_codes(p)) for p in parts if extract_codes(p)]


def _codes_then_text(sentence: str) -> tuple[list[tuple[str, ...]], list[str]] | None:
    """(groups, [text]) of "codes , free text", or `None` when the text could change what the codes
    mean: it names a course, or it offers something instead ("or a similar course")."""
    parts = _CODES_END.split(sentence, maxsplit=1)
    if len(parts) != 2:
        return None
    codes, text = parts[0], parts[1].strip()
    if extract_codes(text) or _INSTEAD.search(text):
        return None
    if _OPENS_WITH_OR.search(_BRACKETS.sub(" ", text)):  # a list in brackets is not a choice
        return None
    groups, unclear = _parse_sentence(codes)
    return (groups, [text]) if groups and not unclear else None


def _parse_sentence(sentence: str) -> tuple[list[tuple[str, ...]], list[str]]:
    """(groups, hints) of one sentence."""
    if "," in sentence and _WORD_OR.search(sentence) and extract_codes(sentence):
        # "a, b or c": does "or" bind only b, or the whole list? Don't guess.
        return _codes_then_text(sentence) or ([], [sentence])
    groups: list[tuple[str, ...]] = []
    hints: list[str] = []
    for item in _ITEM_SEPARATOR.split(sentence):
        if not item.strip():
            continue
        parsed = _item_groups(item)
        if parsed is None:
            hints.append(item.strip())
        else:
            groups += parsed
    return groups, hints


def parse_prereqs(text: str | None, default_kind: PrereqKind = PrereqKind.MANDATORY) -> PrereqParse:
    """Parse one prerequisite field.

    `default_kind` is the kind of the field the text came from; `Recommended:` / `Mandatory:`
    markers inside the text switch the kind for what follows.
    """
    groups: dict[tuple[tuple[str, ...], PrereqKind], None] = {}
    hints: dict[tuple[str, PrereqKind], None] = {}
    if text is None:
        return PrereqParse((), ())
    parts = _MARKER.split(_clean(text))
    kind = default_kind
    for index, part in enumerate(parts):
        if index % 2 == 1:  # a captured marker word
            kind = _MARKER_KINDS[part.lower()]
            continue
        for raw in _SENTENCE.split(part):
            sentence = _BULLET.sub("", raw).strip()
            if sentence.casefold() in _NOTHING:
                continue
            found, unparsed = _parse_sentence(sentence)
            for codes in found:
                groups.setdefault((codes, kind))
            for hint in unparsed:
                hints.setdefault((" ".join(hint.split()), kind))
    return PrereqParse(
        tuple(PrereqGroup(codes, k) for codes, k in groups),
        tuple(PrereqHint(t, k, tuple(extract_codes(t))) for t, k in hints),
    )
