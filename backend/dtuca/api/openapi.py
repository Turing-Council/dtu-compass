"""Write or check ``web/openapi.json``, the spec the typed web client is generated from.

``python -m dtuca.api.openapi`` writes it; ``--check`` exits 1 when the committed file is stale
(``just gen-openapi`` / ``just check-openapi``). Needs no server, database or environment.
"""

import json
import sys
from pathlib import Path

from dtuca.api.app import create_app

SPEC_PATH = Path(__file__).resolve().parents[3] / "web" / "openapi.json"


def render() -> str:
    """Deterministic: sorted keys, fixed indent, trailing newline."""
    spec = create_app().openapi()
    return json.dumps(spec, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: list[str]) -> int:
    text = render()
    if "--check" in argv:
        if SPEC_PATH.read_text(encoding="utf-8") == text:
            return 0
        print(f"{SPEC_PATH} is out of date: run `just gen-openapi` and commit it.", file=sys.stderr)
        return 1
    SPEC_PATH.write_text(text, encoding="utf-8")
    print(f"wrote {SPEC_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
