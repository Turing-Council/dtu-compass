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
test: test-backend test-domain-cov test-web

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

# Placeholder until the REST layer is generated from the tool registry (AGT-05).
gen-openapi:
    @echo "gen-openapi: not implemented yet"

# Placeholder until the typed web client is generated from the OpenAPI schema.
gen-client:
    @echo "gen-client: not implemented yet"
