FROM ghcr.io/astral-sh/uv:python3.14-trixie-slim AS build
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project
COPY dtuca ./dtuca
# uv's cache of a source-tree wheel is keyed on pyproject.toml, so without --reinstall-package an
# edited or new module would be served from a stale wheel.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-editable --reinstall-package dtuca

FROM python:3.15-slim-trixie
# Owned by app so named volumes mounted there (snapshot cache, pipeline raw store) are writable.
RUN useradd --system --uid 10001 --no-create-home app \
    && mkdir -p /var/cache/dtuca /data/raw-store && chown app /var/cache/dtuca /data/raw-store
COPY --from=build /app/.venv /app/.venv
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 EMBEDDING_MODEL_DIR=/opt/dtuca-models
# The ONNX embedding model (semantic search, recommend_courses, ~120 MB): pinned revision and
# sha256 in dtuca/catalogue/embeddings.py, fetched here, never committed. Without it the api and
# the pipeline run, but search stays fuzzy and recommend_courses answers 503.
RUN --mount=type=cache,target=/tmp/model-cache \
    EMBEDDING_MODEL_DIR=/tmp/model-cache python -m dtuca.catalogue.embeddings fetch \
    && mkdir -p "$EMBEDDING_MODEL_DIR" && cp -r /tmp/model-cache/. "$EMBEDDING_MODEL_DIR/"
# After the model fetch, so a new release does not invalidate that expensive layer.
ARG SENTRY_RELEASE
ENV SENTRY_RELEASE=$SENTRY_RELEASE SENTRY_AGENT_HINTS=0
USER app
EXPOSE 8000
CMD ["uvicorn", "dtuca.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
