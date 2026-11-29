<p align="center">
  <img src="assets/brand/dtu-compass-mark.svg" alt="DTU Compass logo" width="88" height="88" />
</p>

<h1 align="center">DTU Compass</h1>

<p align="center">
  Course browser and study planner for DTU students, maintained by <strong>Turing Council</strong>.
</p>

---

## Run locally

Needs Docker and [just](https://just.systems/).

```sh
just up          # db, migrate, seed, api, web; `just down` stops it
```

Then open <http://localhost:3000> (web) or <http://localhost:8000/readyz> (api; reports the loaded release id). The stack starts with a small committed demo of about 60 courses (`infra/seed/`), so nothing is scraped. Options (ports, passwords, seed file) are in `infra/.env.example`.

### Use real data

The full catalogue is not committed (the licence for redistributing DTU's data is undecided, #28). Build it from DTU's public pages once, and keep it locally:

```sh
cd backend && RAW_STORE_DIR=../.raw-store uv run python -m dtuca.pipeline fetch --years 2020-2021..2026-2027   # polite fetch, about 3-4 hours
just seed-full                                           # normalise the raw store, validate, export to infra/seed/local/ (gitignored)
just seed infra/seed/local/full-release.jsonl.gz         # import and publish it; the api switches within 30 s
```

`seed-full` stops and prints the validation report if it fails; a human reads the first report before anything is published. Any release can be moved between databases with `python -m dtuca.pipeline export --release current --out FILE` and `import --in FILE --publish` (idempotent). `just seed-demo-build` regenerates the demo seed from a raw store.

### Semantic search and recommendations

Meaning-based search (`search_courses` with `mode="semantic"`) and `recommend_courses` use a small ONNX embedding model that runs on the CPU. It is not committed: the api image fetches it at build time (pinned revision and sha256), and the pipeline embeds each release's courses with it. Locally, `just fetch-model` downloads it to `~/.cache/dtuca/models` (override with `EMBEDDING_MODEL_DIR`); `python -m dtuca.pipeline.embed --download` adds vectors to a release that has none (run it before publishing: the api reloads only when the release changes). `RECOMMEND_TEXT_WEIGHT` (default 0.5) sets the share of the interests text when `recommend_courses` gets a basket too. The model loads only for a release whose vectors come from it. `EMBEDDING_MODEL` picks `multilingual-e5-small` (default, about 420 MB per worker) or `all-MiniLM-L6-v2` (about 50 MB, English only); switching means setting it on the pipeline and the api and publishing a new release (see ADR-004). Without the model everything else works, search stays fuzzy and `recommend_courses` answers 503.

## Connect your AI (MCP)

The api serves the public tools (search, recommendations, course details, dataset info) at `http://localhost:8000/mcp/public`.

```sh
claude mcp add --transport http dtu-compass http://localhost:8000/mcp/public
```

Cursor (`~/.cursor/mcp.json`):

```json
{ "mcpServers": { "dtu-compass": { "url": "http://localhost:8000/mcp/public" } } }
```

Claude Desktop (`claude_desktop_config.json`) reaches a local HTTP server through the `mcp-remote` bridge:

```json
{ "mcpServers": { "dtu-compass": { "command": "npx", "args": ["mcp-remote", "http://localhost:8000/mcp/public"] } } }
```

## Development

Needs [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io/), [just](https://just.systems/) and Docker.

```sh
just lint        # ruff + eslint
just typecheck   # mypy + tsc
just test        # pytest
```

`just --list` shows every task. Run `uv sync` in `backend/` and `pnpm install` in `web/` first for the local checks.

- **Architecture & Planning:** [`docs/rebuild/`](docs/rebuild/README.md)
- **Contributing:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · AI agents: [`AGENTS.md`](AGENTS.md) · [Security](SECURITY.md)
- **License:** [MIT](LICENSE)
