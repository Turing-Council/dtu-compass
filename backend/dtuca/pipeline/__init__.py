"""Data pipeline (docs/rebuild/02-architecture.md section 8):
fetch -> raw store -> parse -> normalise -> validate -> publish.

    uv run python -m dtuca.pipeline fetch --years 2026-2027 --sources info,grades,evals --limit 20
    uv run python -m dtuca.pipeline parse
    uv run python -m dtuca.pipeline run --years 2020-2021..2026-2027 [--limit 40] [--publish]
    uv run python -m dtuca.pipeline publish RELEASE_ID [--force]
    uv run python -m dtuca.pipeline rollback

Raw pages go to ``$RAW_STORE_DIR`` (default ``./.raw-store``, gitignored). ``run``, ``publish``
and ``rollback`` need ``DATABASE_URL`` (run ``just migrate`` first). ``run`` normalises whatever
the raw store holds for the requested years, so give a limited run its own ``--raw-store``.
"""
