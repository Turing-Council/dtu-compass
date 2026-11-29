"""Data pipeline (docs/rebuild/02-architecture.md section 8): fetch -> raw store -> parse.

    uv run python -m dtuca.pipeline fetch --years 2026-2027 --sources info,grades,evals --limit 20
    uv run python -m dtuca.pipeline parse

Raw pages go to ``$RAW_STORE_DIR`` (default ``./.raw-store``, gitignored).
"""
