#!/usr/bin/env bash
# Rebuild infra/seed/demo-release.jsonl.gz from a raw store (`just seed-demo-build`).
#
#   RAW_STORE_DIR   raw store made by `python -m dtuca.pipeline fetch` (default ./.raw-store)
#   YEARS           academic years to normalise (default 2020-2021..2026-2027); every year must be
#                   fully fetched, or courses missing from a half-fetched latest year read as
#                   discontinued
#
# Copies only the pages of the courses in demo-courses.txt to a temp store, normalises them in a
# throwaway Postgres container (the same code path as a real run, validation included) and exports
# the result. Needs docker and uv. Never writes to the raw store, never touches DTU.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
raw="${RAW_STORE_DIR:-$root/.raw-store}"
years="${YEARS:-2020-2021..2026-2027}"
out="$here/demo-release.jsonl.gz"
tmp="$(mktemp -d)"
name="dtuca-demo-build-$$"

cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

[ -d "$raw" ] || { echo "no raw store at $raw (run: python -m dtuca.pipeline fetch ...)"; exit 1; }

cd "$root/backend"
uv run --locked python "$here/subset_raw_store.py" "$raw" "$tmp/store" "$here/demo-courses.txt"

docker run -d --name "$name" -e POSTGRES_PASSWORD=demo -p 127.0.0.1::5432 postgres:18 >/dev/null
port="$(docker port "$name" 5432/tcp | head -n1 | sed 's/.*://')"
until docker exec "$name" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 2 # the entrypoint restarts the server once after its init scripts
export DATABASE_URL="postgresql+psycopg://postgres:demo@127.0.0.1:$port/postgres"

uv run --locked alembic upgrade head
uv run --locked python -m dtuca.pipeline --raw-store "$tmp/store" run --no-fetch --years "$years" --publish
uv run --locked python -m dtuca.pipeline export --release current --out "$out"
ls -l "$out"
