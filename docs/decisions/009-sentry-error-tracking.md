# ADR-009: Sentry for errors and tracing

- **Status:** Accepted (maintainer decisions 2026-11-29; drafted by an agent)
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `OPS-03`, `PRIV-01`, `#110`, `#113` (also `PRIV-02`, `PRIV-03`, `FDB-04`, `PERF-03`, `COST-01`)

## Context

`OPS-03` asks for error tracking and tracing in the api and web. Constraints:

- ADR-002: the CSP has `connect-src 'self'`; no other origin may be added.
- ADR-006: internal headers (`x-internal-auth`, `x-client-ip`) must never leave the stack.
- ADR-008: every merge to `main` deploys to production and there is no staging environment.
- `PRIV-01..03`, `FDB-04`: personal data is minimised, and shared plan links (`#v1.<payload>`, `/s/<slug>`) and feedback webhooks must not reach a third party.
- `PERF-03`: first-load JS stays within the budget (152 KB per route; the course page stays under 150 KB).
- `COST-01`: the budget includes "Sentry Team" and nothing more.
- ADR-001: no Session Replay.

Sentry org `turing-development-hub` (EU, `https://de.sentry.io`), projects `dtu-compass-api` and `dtu-compass-web`.

## Decision

- **SDKs.** `sentry-sdk>=3.0.1` (api) and `@sentry/nextjs` pinned exact `11.20.0` (web). Both are brand-new majors that collect everything by default (`data_collection` / `dataCollection`; `send_default_pii` is removed), so the privacy config below is mandatory. Fallbacks if a major misbehaves:
  - Python `2.77.0` with `send_default_pii=False`, `include_local_variables=False`, `max_request_body_size="never"`.
  - JS `10.78.0` with `sendDefaultPii: false` and a fixed `tunnelRoute` excluded in the `proxy.ts` matcher.
- **Inert by default.** Sentry is on only when `SENTRY_DSN` is set, read at runtime, per service (own DSN per project). Env vars: `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_TRACES_SAMPLE_RATE` (default `0.01`; `1` for staging/local), `SENTRY_RELEASE` (baked into the images from the git SHA via a build arg), `SENTRY_AUTH_TOKEN` (web build only, BuildKit secret, GitHub repo secret, scope `org:ci`).
- **Web DSN at runtime.** It reaches the browser through `<meta name="sentry">` rendered by `app/layout.tsx` (already force-dynamic), not a build-time `NEXT_PUBLIC_` variable, so one image runs everywhere.
- **Lazy browser SDK.** Loaded with `import()` into its own chunk, outside first-load JS (`PERF-03`). Trade-off: early hydration errors are missed.
- **Same-origin tunnel.** `tunnel: true` plus `serveTunnelIntegration()`. The CSP is unchanged (ADR-002 is not edited): the browser only talks to `'self'`. Cost: browser envelopes pass through the web container. The tunnel forwards the visitor IP, so the project setting "Prevent storing IP addresses" is required.
- **Privacy in four layers.**
  1. SDK collection baseline: user info off, cookies off, request/response bodies off, header denylist terms `forwarded`, `-ip`, `remote-`, `via`, `-user`, a query-param denylist, stack-frame variables off, MCP and gen-AI inputs and outputs off.
  2. A `scrub` redaction of `#v1.<payload>`, `/s/<slug>` and `/api/webhooks/<id>/<token>` in events and spans (`FDB-04`).
  3. Project settings: `dataScrubber`, default scrubbers, `scrubIPAddresses`, `sensitiveFields`.
  4. No Session Replay, no feedback widget, no Logs.
- **Releases.** Release = full git SHA = image tag. Source maps are uploaded inside `docker build` through a BuildKit secret; client `.map` files are deleted after upload so the image ships none.
- **Sampling.** Errors 1.0, traces 0.01 in production. Health checks are excluded: `/healthz`, `/readyz` (api), `/about` (web).
- **Template for other TC projects.** A guide at `docs/templates/sentry/`, not `repo-template` (see `#120`).

## Alternatives Considered

- **`connect-src` to the Sentry ingest host:** simpler, but breaks ADR-002's no-other-origin guarantee and is blocked by ad blockers.
- **Build-time `NEXT_PUBLIC_` DSN:** needs one image per environment.
- **Static (non-lazy) client SDK:** adds to first-load JS, over the `PERF-03` budget.
- **Uploading source maps outside Docker:** the maps and the image could drift apart.
- **Self-hosted Sentry or GlitchTip:** operational load we do not want; `COST-01` already covers Sentry Team.
- **Transaction mode (trace everything):** quota and cost, little extra value at our size.

## Consequences

- `SENTRY_AUTH_TOKEN` is a GitHub repo secret (scope `org:ci`), readable by `workflow_dispatch` and branch pushes (ADR-008). Accepted for this scope; only the `build` job of `images.yml` uses it.
- Sentry becomes a new processor: add it to the `PRIV-01` processing record. A new secret needs a rotation routine.
- The web container serves the tunnel. It forwards the visitor IP to Sentry (SDK 11.20 cannot turn this off), and Sentry derives an approximate location (country/city) from it before dropping the IP, so error reports carry that location.
- Early client errors are missed (lazy load). Client render errors caught by `error.tsx` are reported through the same lazy import (`lib/report-error.ts`, `#138`); only when Sentry is on. `app/global-error.tsx` (root layout failures) reports the same way and shows a calm en/da page instead of Next's built-in one. It costs about 0.8 KB of first-load JS on every route (`PERF-03`), accepted by a maintainer, who raised the per-route budget from 150 to 152 KB for it (2026-12-01).
- A release names the running SHA, so an event maps to exact code.
- No staging: end-to-end checks run locally against CI-built images before a DSN is set in production.

## Revisit Trigger

- A quota or bill surprise.
- Sign-in ships (`userInfo`, cookies become relevant).
- A request for Session Replay.
- A staging environment exists (revisit sampling, environments and the verification path).
