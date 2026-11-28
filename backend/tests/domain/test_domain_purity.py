"""domain/ is pure (02-architecture §2): no I/O imports, no clock, no env reads."""

import ast
from pathlib import Path

import dtuca.domain

DOMAIN_DIR = Path(dtuca.domain.__file__).parent
FORBIDDEN_MODULES = {
    "os",
    "sys",
    "io",
    "pathlib",
    "shutil",
    "tempfile",
    "subprocess",
    "socket",
    "ssl",
    "http",
    "urllib",
    "httpx",
    "requests",
    "aiohttp",
    "sqlalchemy",
    "psycopg",
    "alembic",
    "fastapi",
    "logging",
    "time",
    "random",
    "uuid",
}
CLOCK_CALLS = {"now", "today", "utcnow", "time", "monotonic", "getenv"}


def _sources() -> list[tuple[Path, ast.Module]]:
    return [(p, ast.parse(p.read_text())) for p in sorted(DOMAIN_DIR.glob("*.py"))]


def test_domain_has_modules() -> None:
    assert {p.name for p, _ in _sources()} >= {"codes.py", "ects.py", "metrics.py", "terms.py"}


def test_domain_imports_no_io_modules() -> None:
    bad: list[str] = []
    for path, tree in _sources():
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                names = [node.module]
            else:
                continue
            bad += [f"{path.name}: {n}" for n in names if n.split(".")[0] in FORBIDDEN_MODULES]
    assert bad == []


def test_domain_does_not_read_clock_or_env() -> None:
    bad: list[str] = []
    for path, tree in _sources():
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                if node.func.attr in CLOCK_CALLS:
                    bad.append(f"{path.name}:{node.lineno} .{node.func.attr}()")
            if isinstance(node, ast.Name) and node.id in {"open", "print", "environ"}:
                bad.append(f"{path.name}:{node.lineno} {node.id}")
    assert bad == []
