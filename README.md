<p align="center">
  <img src="assets/brand/dtu-compass-mark.svg" alt="DTU Compass logo" width="88" height="88" />
</p>

<h1 align="center">DTU Compass</h1>

<p align="center">
  Course browser and study planner for DTU students, maintained by <strong>Turing Council</strong>.
</p>

---

## Development

Needs [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io/), [just](https://just.systems/) and Docker.

```sh
just up          # db + api (:8000) + web (:3000) via docker compose; `just down` stops it
just lint        # ruff + eslint
just typecheck   # mypy + tsc
just test        # pytest
```

`just --list` shows every task. Run `uv sync` in `backend/` and `pnpm install` in `web/` first for the local checks.

- **Architecture & Planning:** [`docs/rebuild/`](docs/rebuild/README.md)
- **Contributing:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · AI agents: [`AGENTS.md`](AGENTS.md) · [Security](SECURITY.md)
- **License:** [MIT](LICENSE)
