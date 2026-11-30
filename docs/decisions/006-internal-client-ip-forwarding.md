# ADR-006: Forwarding the client IP from web to API with a shared secret

- **Status:** Accepted (by the orchestrator, under the maintainer's standing instruction)
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `#74`, `SEC-03`, `SEC-04`

## Context

Pages and server functions call the API from the web server, so the API's socket peer is always the web
container and its per-client limits (SEC-03) would count every student as one client. SEC-03 says the real
IP is read only from the CDN's header and only from the CDN's ranges; that covers requests that come through
Traefik, not calls the web makes itself.

## Decision

- The web server adds `X-Client-IP: <visitor address>` and `X-Internal-Auth: <INTERNAL_API_SECRET>` to every
  server-side API call made for a browser request (`web/lib/api/client.ts` via `web/lib/client-ip.ts`). The
  visitor address is the web's existing client key (`TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip`, or
  `TRUSTED_PROXY`). With no key or no secret nothing is sent.
- The API believes `X-Client-IP` only when `X-Internal-Auth` equals `INTERNAL_API_SECRET` (constant-time
  compare) and, if `INTERNAL_PEER_CIDRS` is set, the peer is inside it. Otherwise both headers are ignored and
  the existing `TRUSTED_PROXY_CIDRS` logic applies. No secret configured: feature off.
- The secret must be at least 32 characters (after stripping whitespace) or the API refuses to start. The API
  logs once at startup whether forwarding is on, never the value.
- The web proxy deletes `x-client-ip` and `x-internal-auth` from every incoming browser request.

### Trust sources vs SEC-03

SEC-03 stays true for the public edge: from the browser side, the client IP is still read only from
`CF-Connecting-IP` behind trusted proxy ranges. This ADR adds a second trust source for one internal hop: a
caller that proves it is our web server by knowing the secret. The secret, not the peer address, is the
authentication, because the web reaches the API over the Docker network where its address is not a stable
identity; `INTERNAL_PEER_CIDRS` is an optional second factor.

### Threat model

- Browser forges `X-Client-IP`: ignored by the API (no secret) and stripped by the web proxy.
- Browser reaches the API directly: the API is not exposed to browsers (CSP `connect-src 'self'`, origin only
  through the tunnel); a forged header without the secret is ignored anyway.
- Secret leak (log, Sentry, env dump): an attacker who also reaches the API could choose their own client IP and
  so dodge or poison per-IP limits. They gain no data or write access: limits only. Rotate (below).
- Secret in transit: `API_URL` must be the internal URL (Docker network), never a public hostname, so the
  secret never crosses Cloudflare.

### Operating rules

- Rotation: generate a new value; set it on the API first only if it can accept both (it cannot: one value), so
  roll both services in the same deploy. During the gap the API ignores the web's headers and falls back to the
  web's address (limits become shared, nothing breaks). Then confirm the startup log says forwarding is on.
- Observability: scrub `x-internal-auth` (and `x-client-ip` if desired) in Sentry's `before_send` when Sentry is
  added to the API or web; never log request headers wholesale.

## Alternatives Considered

- **mTLS / private network only:** strongest, but more infrastructure than one shared secret needs here.
- **Trust the peer CIDR alone:** simpler, but anything on that network could then set any client IP.
- **Signed (HMAC) header per request:** resists replay of a leaked header; over-engineered for a limit-only risk.

## Consequences

Per-client limits work for server-side calls once both services share the secret. One more secret to rotate.

## Revisit Trigger

If the API becomes reachable by untrusted networks beside the web, or the limits start protecting something
more valuable than cost and availability, move to mTLS or per-request signatures.

## Addendum (2026-11-30): the per-client tool limit

The SEC-03 limiter that uses this address is one check in `registry.invoke`
(`backend/dtuca/tools/ratelimit.py`), so REST, MCP and the `/v1/tools` calls share it (AGT-05). It keys on
`ToolCtx.client_ip` as resolved above (IPv6 per /64), charges `ToolDef.cost_for(input)` against a token
bucket of `API_RATE_LIMIT_PER_MINUTE` units refilled over a minute, and exempts `API_RATE_ALLOWLIST_CIDRS`
(else `FEEDBACK_ALLOWLIST_CIDRS`). It is off unless that variable is set, because with the secret or the proxy
ranges missing every visitor would share one bucket. Counts are per process; a shared store (Postgres or
Redis) comes when replicas times workers make that too loose. The web's interim `/discover` limiter
(`web/lib/rate-limit.ts`) stays until this is on in production. Enabling steps: `docs/runbook.md`.
