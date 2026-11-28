"""Course codes (CAT-02): case-insensitive strings, not 5-digit numbers (`KU181` is valid)."""

import re

# Five alphanumeric characters that are not part of a longer alphanumeric run.
_CANDIDATE = re.compile(r"(?<![A-Za-z0-9])[A-Za-z0-9]{5}(?![A-Za-z0-9])")


def _is_code(token: str) -> bool:
    # shortcut: "at least 3 digits" is a heuristic; tighten if a real code ever fails it.
    return (
        len(token) == 5
        and token.isalnum()
        and token.isascii()
        and sum(map(str.isdigit, token)) >= 3
    )


def normalise_code(raw: str | None) -> str | None:
    """Upper-case and trim a course code; `None` when it is not a valid code."""
    if raw is None:
        return None
    token = raw.strip().upper()
    return token if _is_code(token) else None


def extract_codes(text: str | None) -> list[str]:
    """Course codes mentioned in free text, upper-cased, de-duplicated, in order of appearance.

    Unlike v1's `\\d{5}`, this finds codes with letters such as `KU181` (§5 #4).
    """
    if not text:
        return []
    seen: dict[str, None] = {}
    for match in _CANDIDATE.finditer(text):
        if (code := normalise_code(match.group())) is not None:
            seen.setdefault(code)
    return list(seen)
