"""domain/ is pure (02-architecture §2): allow-listed imports only, no clock, no env reads."""

import ast
from pathlib import Path

import dtuca.domain

DOMAIN_DIR = Path(dtuca.domain.__file__).parent
# Top-level modules domain code may import. Anything else (os, httpx, sqlalchemy, importlib,
# zoneinfo, the rest of dtuca, ...) fails.
ALLOWED_MODULES = {
    "__future__",
    "collections",
    "dataclasses",
    "datetime",  # value types; the clock itself stays banned (CLOCK_CALLS)
    "decimal",
    "enum",
    "functools",
    "itertools",
    "math",
    "pydantic",
    "re",
    "statistics",
    "typing",
}
ALLOWED_PREFIX = "dtuca.domain"
CLOCK_CALLS = {"now", "today", "utcnow", "time", "monotonic", "getenv"}
FORBIDDEN_NAMES = {"open", "print", "environ", "__import__", "eval", "exec"}


def violations(source: str, name: str = "<src>") -> list[str]:
    """Purity violations in one module's source."""
    bad: list[str] = []
    for node in ast.walk(ast.parse(source)):
        line = getattr(node, "lineno", 0)
        modules: list[str] = []
        if isinstance(node, ast.Import):
            modules = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom):
            if node.level:  # relative imports are rejected: use absolute dtuca.domain.*
                bad.append(f"{name}:{line} relative import")
            modules = [node.module or ""]
        for module in modules:
            top = module.split(".")[0]
            in_domain = module == ALLOWED_PREFIX or module.startswith(ALLOWED_PREFIX + ".")
            if top not in ALLOWED_MODULES and not in_domain:
                bad.append(f"{name}:{line} import {module}")
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr in CLOCK_CALLS
        ):
            bad.append(f"{name}:{line} .{node.func.attr}()")
        if isinstance(node, ast.Name) and node.id in FORBIDDEN_NAMES:
            bad.append(f"{name}:{line} {node.id}")
    return bad


def test_domain_has_modules() -> None:
    names = {p.name for p in DOMAIN_DIR.rglob("*.py")}
    assert names >= {"codes.py", "ects.py", "metrics.py", "terms.py"}


def test_domain_is_pure() -> None:
    bad = [v for p in sorted(DOMAIN_DIR.rglob("*.py")) for v in violations(p.read_text(), str(p))]
    assert bad == []


def test_checker_flags_bad_code() -> None:
    assert violations("import os") != []
    assert violations("import os.path as p") != []
    assert violations("from dtuca.db import x") != []
    assert violations("from dtuca.api import app") != []
    assert violations("import importlib") != []
    assert violations("from zoneinfo import ZoneInfo") != []
    assert violations("from . import x") != []
    assert violations("import datetime\ndatetime.datetime.now()") != []
    assert violations("import datetime\ndatetime.date.today()") != []
    assert violations("x = open('f')") != []


def test_checker_allows_pure_code() -> None:
    assert (
        violations("import re\nfrom dtuca.domain.terms import Term\nfrom enum import StrEnum") == []
    )
