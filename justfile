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
test: test-backend

lint-backend:
    cd backend && uv run ruff check . && uv run ruff format --check .

lint-web:
    cd web && pnpm lint

typecheck-backend:
    cd backend && uv run mypy

typecheck-web:
    cd web && pnpm typecheck

# No web tests yet.
test-backend:
    cd backend && uv run pytest --cov=dtuca

# Placeholder until the Alembic setup lands (db/).
migrate:
    @echo "migrate: not implemented yet (needs Alembic in backend/dtuca/db)"

# Placeholder until the REST layer is generated from the tool registry (AGT-05).
gen-openapi:
    @echo "gen-openapi: not implemented yet"

# Placeholder until the typed web client is generated from the OpenAPI schema.
gen-client:
    @echo "gen-client: not implemented yet"
