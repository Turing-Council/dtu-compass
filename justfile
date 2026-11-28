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
test: test-backend test-domain-cov

lint-backend:
    cd backend && uv run --locked ruff check . && uv run --locked ruff format --check .

lint-web:
    cd web && pnpm lint

typecheck-backend:
    cd backend && uv run --locked mypy

typecheck-web:
    cd web && pnpm typecheck

# No web tests yet.
test-backend:
    cd backend && uv run --locked pytest --cov=dtuca --cov-report=

# OPS-02: domain/ keeps >= 90% coverage (passes while it is empty). Run after test-backend.
test-domain-cov: test-backend
    cd backend && uv run --locked coverage report --include='dtuca/domain/*' --fail-under=90

build-web:
    cd web && pnpm build

# Placeholder until the Alembic setup lands (db/).
migrate:
    @echo "migrate: not implemented yet (needs Alembic in backend/dtuca/db)"

# Placeholder until the REST layer is generated from the tool registry (AGT-05).
gen-openapi:
    @echo "gen-openapi: not implemented yet"

# Placeholder until the typed web client is generated from the OpenAPI schema.
gen-client:
    @echo "gen-client: not implemented yet"
