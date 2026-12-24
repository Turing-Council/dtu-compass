# One entry point for local and CI tasks (docs/rebuild/02-architecture.md §9.1).
set shell := ["bash", "-euo", "pipefail", "-c"]
# Same file docker compose reads; optional (a missing file is ignored).
set dotenv-path := "infra/.env"

default:
    @just --list

compose := "docker compose -f infra/docker-compose.yml"

# Start the full local stack (db, migrate, seed, api, web) with the demo data; `just up -d` detaches.
up *args:
    {{compose}} up --build {{args}}

down:
    {{compose}} down

# Import a release export into the compose database and publish it (default: the committed demo; the api switches within 30 s).
seed file="":
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -z "{{file}}" ]; then
      {{compose}} run --rm seed python -m dtuca.pipeline import --in /seed/demo-release.jsonl.gz --publish
    else
      cd "{{invocation_directory()}}" && f="$(cd "$(dirname "{{file}}")" && pwd)/$(basename "{{file}}")"; cd "{{justfile_directory()}}"
      {{compose}} run --rm -v "$f:/import/seed.jsonl.gz:ro" seed \
        python -m dtuca.pipeline import --in /import/seed.jsonl.gz --publish
    fi

# Normalise a full raw store ($RAW_STORE_DIR, from `pipeline fetch`) plus the cached v1 history and export it to infra/seed/local/; stops on a failed report (DQ-01), then `just seed <file>`.
seed-full years="2020-2021..2026-2027":
    #!/usr/bin/env bash
    set -euo pipefail
    {{compose}} up -d --wait db
    {{compose}} run --rm migrate
    export DATABASE_URL="postgresql+psycopg://${POSTGRES_USER:-dtuca}:${POSTGRES_PASSWORD:-dtuca-dev-only}@127.0.0.1:${DB_PORT:-5433}/${POSTGRES_DB:-dtuca}"
    export RAW_STORE_DIR="${RAW_STORE_DIR:-$PWD/.raw-store}"
    cd backend
    uv run --locked python -m dtuca.pipeline fetch --sources v1 --years "{{years}}"
    uv run --locked python -m dtuca.pipeline run --no-fetch --sources v1,info,grades,evals --years "{{years}}"
    uv run --locked python -m dtuca.pipeline export --release latest --out ../infra/seed/local/full-release.jsonl.gz

# Export the public CC BY 4.0 dataset of a release (default: live) and attach it to a GitHub release `data-<id>-<date>` (CAT-14). Needs $DATABASE_URL and `gh`.
opendata-release release="current":
    #!/usr/bin/env bash
    set -euo pipefail
    out="$(mktemp -d)"; trap 'rm -rf "$out"' EXIT
    (cd backend && uv run --locked python -m dtuca.pipeline opendata --release "{{release}}" --out "$out")
    id="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$out/datapackage.json")"
    tag="data-${id}-$(date -u +%F)"
    gh release create "$tag" "$out"/courses.csv "$out"/courses_all_years.jsonl.gz "$out"/datapackage.json "$out"/README.md \
      --title "Open dataset, release ${id}" \
      --notes-file "$out/README.md"

# Rebuild the committed demo seed from a raw store ($RAW_STORE_DIR, default ./.raw-store). Needs docker.
seed-demo-build:
    infra/seed/build-demo.sh

# Build the compass-db image (WAL-G) and test it and the restore drill against a local S3 (SCAL-04). Needs docker, aws, python3.
test-db-drill:
    infra/db/test-restore-drill.sh

lint: lint-backend lint-web
typecheck: typecheck-backend typecheck-web
test: test-backend test-domain-cov test-web check-openapi

lint-backend:
    cd backend && uv run --locked ruff check . && uv run --locked ruff format --check .

lint-web:
    cd web && pnpm lint

typecheck-backend:
    cd backend && uv run --locked mypy

typecheck-web:
    cd web && pnpm typecheck

# One process per core, each with its own copy of the test database (backend/tests/conftest.py).
test-backend:
    cd backend && uv run --locked pytest -n auto --dist worksteal --cov=dtuca --cov-report=

# OPS-02: domain/ keeps >= 90% coverage (passes while it is empty). Run after test-backend.
test-domain-cov: test-backend
    cd backend && uv run --locked coverage report --include='dtuca/domain/*' --fail-under=90

# Token contrast (UX-01), grade maths, words, parts (node:test, no dependencies).
test-web:
    cd web && pnpm test

# Builds, then fails if any route's first-load JS exceeds the budget (PERF-03, web/scripts/check-bundle.mjs).
build-web:
    cd web && pnpm build && node scripts/check-bundle.mjs

# Apply catalogue migrations to $DATABASE_URL.
migrate:
    cd backend && uv run --locked alembic upgrade head

# Download the pinned ONNX embedding model (~120 MB, sha256-checked) to $EMBEDDING_MODEL_DIR (default ~/.cache/dtuca/models); semantic search, recommend_courses and `pytest -m model` use it.
fetch-model:
    cd backend && uv run --locked python -m dtuca.catalogue.embeddings fetch

# Write web/openapi.json from the registry-generated REST layer (AGT-05). Needs no server.
gen-openapi:
    cd backend && uv run --locked python -m dtuca.api.openapi

# FDB-04: delete feedback older than 90 days or resolved. Must be scheduled (see docs/runbook.md); needs DATABASE_URL.
feedback-purge:
    cd backend && uv run --locked python -m dtuca.pipeline feedback purge

# Fail when web/openapi.json is stale (also asserted by a backend test, so CI catches it).
check-openapi:
    cd backend && uv run --locked python -m dtuca.api.openapi --check

# Generate the typed web client (TypeScript types for openapi-fetch) from web/openapi.json.
gen-client:
    cd web && pnpm exec openapi-typescript openapi.json -o lib/api/schema.d.ts

# Post-deploy smoke test against a deployment, e.g. `just smoke https://compass.turingcouncil.com` (infra/dokploy/README.md).
smoke base_url:
    scripts/smoke.sh "{{base_url}}"

# Smoke test of the standalone server (as shipped) against a mock API serving fixtures (needs `just build-web` first). Arguments go to Playwright: `just test-web-e2e e2e/plan.spec.ts`, `just test-web-e2e --last-failed`.
test-web-e2e *args:
    cd web && cp -R .next/static .next/standalone/.next/ && cp -R public .next/standalone/
    cd web && pnpm exec playwright install ${CI:+--only-shell} chromium && pnpm exec playwright test {{args}}

# One of `parts` equal parts of the browser tests, counted from 0, as CI runs them. They are dealt out one by one: the slow ones stand next to each other.
test-web-e2e-part part parts:
    cd web && pnpm exec playwright test --list | grep " › " | awk 'NR % {{parts}} == {{part}}' > .next/e2e-part.txt
    just test-web-e2e --test-list=.next/e2e-part.txt
