# One entry point for local and CI tasks (docs/rebuild/02-architecture.md §9.1).
set shell := ["bash", "-euo", "pipefail", "-c"]

default:
    @just --list

# Start the full local stack (db, api, web).
up:
    docker compose -f infra/docker-compose.yml up --build

down:
    docker compose -f infra/docker-compose.yml down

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

test-backend:
    cd backend && uv run --locked pytest --cov=dtuca --cov-report=

# OPS-02: domain/ keeps >= 90% coverage (passes while it is empty). Run after test-backend.
test-domain-cov: test-backend
    cd backend && uv run --locked coverage report --include='dtuca/domain/*' --fail-under=90

# Token contrast (UX-01), grade maths, bit-grid files (node:test, no dependencies).
test-web:
    cd web && pnpm test

# Builds, then fails if any route's first-load JS exceeds the budget (PERF-03, web/scripts/check-bundle.mjs).
build-web:
    cd web && pnpm build && node scripts/check-bundle.mjs

# Apply catalogue migrations to $DATABASE_URL.
migrate:
    cd backend && uv run --locked alembic upgrade head

# Write web/openapi.json from the registry-generated REST layer (AGT-05). Needs no server.
gen-openapi:
    cd backend && uv run --locked python -m dtuca.api.openapi

# Fail when web/openapi.json is stale (also asserted by a backend test, so CI catches it).
check-openapi:
    cd backend && uv run --locked python -m dtuca.api.openapi --check

# Generate the typed web client (TypeScript types for openapi-fetch) from web/openapi.json.
gen-client:
    cd web && pnpm exec openapi-typescript openapi.json -o lib/api/schema.d.ts

# Smoke test of the standalone server (as shipped) against a mock API serving fixtures (needs `just build-web` first).
test-web-e2e:
    cd web && cp -R .next/static .next/standalone/.next/ && cp -R public .next/standalone/
    cd web && pnpm exec playwright install ${CI:+--with-deps} chromium && pnpm exec playwright test
