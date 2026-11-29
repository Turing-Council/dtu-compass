# Sentry setup guide for Turing Council projects

Errors and light tracing for a FastAPI api and a Next.js web, private by default. Copy it from
DTU Compass (OPS-03, [ADR-009](../../decisions/009-sentry-error-tracking.md)); the linked files
are the tested source of truth, so copy them rather than this page. It lives here and not in
`repo-template` so it sits next to tested code and only repos that want Sentry get it.

**You get:** unhandled errors and 1% of traces from both services, release = git SHA, source maps
for the web, an email alert on new or regressed issues.
**Stays off:** everything without `SENTRY_DSN`, Session Replay, the feedback widget, Logs, cookies, request
bodies, user info, client IPs, stack-frame variables.

SDK majors collect everything by default, so the privacy config is mandatory: Python `sentry-sdk>=3.0.1`,
JS `@sentry/nextjs` pinned `11.20.0`. Replace `dtu-compass` and `my-app` below with your project. Another stack: pick its
Sentry SDK and apply the same privacy checklist (section 6) and verification (section 7).

## 1. Sentry setup (once per project)

Org `turing-development-hub` (EU, `https://de.sentry.io`). Never commit DSNs or tokens.

```sh
ORG=turing-development-hub; PROJECT=my-app-api   # repeat per service; platform python-fastapi or javascript-nextjs
sentry project create $ORG/$PROJECT:python-fastapi --team $ORG --dry-run   # then without --dry-run
sentry api --method PUT /projects/$ORG/$PROJECT/ --data '{"dataScrubber":true,"dataScrubberDefaults":true,"scrubIPAddresses":true,"sensitiveFields":["x-internal-auth","x-client-ip","cf-connecting-ip"]}'   # sensitiveFields: Compass examples, list your own
sentry api /projects/$ORG/$PROJECT/ | jq '{dataScrubber,dataScrubberDefaults,scrubIPAddresses,sensitiveFields}'   # read back
sentry dsn list $ORG/$PROJECT --json --fields name,dsn,isActive   # one active DSN; keep it out of logs and issues
# web project only: drop crawler and extension noise
for f in browser-extensions web-crawlers; do sentry api --method PUT /projects/$ORG/my-app-web/filters/$f/ --data '{"active":true}'; done
```

CI token (scope `org:ci`), stored without printing it:

```sh
REPO=Turing-Council/my-repo
t=$(sentry token create $ORG/gh-actions-my-app --json | jq -r '.token // empty')
[ "${#t}" -gt 30 ] && printf %s "$t" | gh secret set SENTRY_AUTH_TOKEN -R $REPO; unset t
```

Alerts: email now; a human adds a Discord action later (Sentry, Settings, Integrations).

```sh
OWNER=$(sentry api /organizations/$ORG/members/ | jq -r '.[] | select(.orgRole=="owner") | .user.id' | head -1)
EMAIL='{"type":"email","data":{},"config":{"targetType":"user","targetIdentifier":"'"$OWNER"'"}}'
sentry alert issues create $ORG/$PROJECT --name "$PROJECT: new or regressed issue" \
  --condition first-seen,regression --action "$EMAIL" --frequency 30 --json --fields id   # the id is $WF
sentry alert metrics create $ORG/ --project $PROJECT --environment production --name "$PROJECT: >20 errors / 10 min" \
  --dataset errors --aggregate 'count()' --query 'event.type:error' --time-window 10 \
  --trigger '{"alertThreshold":20,"resolveThreshold":5}' --workflow $WF
```

Add `--dry-run` first. Compass also has p95 monitors (api 1 s, web 2.5 s); tune thresholds after a week.
If the CLI cannot attach a monitor to the alert, open the alert in the UI, add it under Connected monitors, send a test.

## 2. Environment variables

| Variable | Meaning |
| --- | --- |
| `SENTRY_DSN` | One per service (own DSN per project). Unset means off; the api also trims whitespace-only values, the web does not. Read at runtime. |
| `SENTRY_ENVIRONMENT` | Tag, default `production`. |
| `SENTRY_TRACES_SAMPLE_RATE` | 0 to 1, default `0.01`. Api: empty means unset, an invalid value stops startup (`ConfigError`). Web: an invalid value silently becomes 0.01. Validate env in your own code. |
| `SENTRY_RELEASE` | Git SHA, baked into the image by a build arg. Not set at runtime. |
| `SENTRY_AUTH_TOKEN` | Web build only: BuildKit secret from a GitHub repo secret. Never in a layer or a runtime env. |

Compose passes them through with empty defaults, one DSN variable per service
(`SENTRY_DSN: ${SENTRY_DSN_API:-}`, `${SENTRY_DSN_WEB:-}`), so empty means off.
This passthrough is still pending in draft [PR #121](https://github.com/Turing-Council/dtu-compass/pull/121).

## 3. Python / FastAPI

- Dependency: `sentry-sdk>=3.0.1` ([`pyproject.toml`](../../../backend/pyproject.toml)).
- Copy [`observability.py`](../../../backend/dtuca/api/observability.py). Swap the `ConfigError` import for your own error and
  adjust `_SECRETS` (`#v1.`, `/s/`, `/api/webhooks/`) to the secrets that appear in your URLs.
- Wiring, two lines in [`app.py`](../../../backend/dtuca/api/app.py); `init()` goes first so the FastAPI integration sees the app:

  ```python
  observability.init()
  app = create_app()
  ```

- Tests never report: [`conftest.py`](../../../backend/tests/conftest.py) has `os.environ.pop("SENTRY_DSN", None)`.
- Copy [`test_observability.py`](../../../backend/tests/api/test_observability.py). Its integration test swaps in a recording transport,
  triggers a 500 with fake secrets in headers, body and query, and asserts none appear in the envelopes. Build the
  sentinels at runtime (`"s3cret" + "-internal"`): the test file's own source lines land in the event's source context.
- Health checks are dropped with `ignore_spans=[re.compile(r".*/(?:healthz|readyz)$")]` (end-anchored: a plain string fails).
- Dockerfile: `ARG SENTRY_RELEASE`, then `ENV SENTRY_RELEASE=$SENTRY_RELEASE` ([`backend/Dockerfile`](../../../backend/Dockerfile)).

## 4. Next.js

| File | Does |
| --- | --- |
| [`instrumentation.ts`](../../../web/instrumentation.ts) | Loads the server config only when `SENTRY_DSN` is set; exports `onRequestError`. |
| [`sentry.server.config.ts`](../../../web/sentry.server.config.ts) | `Sentry.init` with `serveTunnelIntegration()` and the health-check span ignore (attribute form: on 11.20.0 only that drops the span; `/about` is Compass's health path, use yours). |
| [`instrumentation-client.ts`](../../../web/instrumentation-client.ts) | Reads the meta tag; if present, lazy `import()`s the SDK. |
| [`lib/sentry.ts`](../../../web/lib/sentry.ts) | `PRIVACY` options, `scrub`, `tracesSampleRate`, `browserConfig`, `clientOptions` (`tunnel: true`). No runtime `@sentry` import, it is loaded eagerly. |
| [`next.config.ts`](../../../web/next.config.ts) | `withSentryConfig` wrapper (`org`, `project`, `authToken`, `release`, `telemetry: false`). |
| [`tests/sentry.test.mjs`](../../../web/tests/sentry.test.mjs) | Unit tests for scrub, sample rate, browser config and client options. |

- **`experimental.clientTraceMetadata = []`** after the wrapper. Otherwise `sentry-trace` and `baggage` meta tags go
  into every SSR page, and on CDN-cached pages one trace is shared by all visitors.
- **Meta tag:** [`app/layout.tsx`](../../../web/app/layout.tsx) renders `<meta name="sentry" content={browserConfig()}>` only when set.
  The DSN is read at runtime, so one image runs everywhere; no `NEXT_PUBLIC_` variable. The root layout must be dynamic
  (compass: `export const dynamic = "force-dynamic"`), or the tag is frozen at build time.
- **Same-origin tunnel:** `tunnel: true` in the browser, `serveTunnelIntegration()` on the server. The browser only talks to
  its own origin, so the CSP keeps `connect-src 'self'`. It is not an open relay: the server side forwards only to
  your configured DSN, never to a URL the sender picks. If a proxy or middleware gates requests, let the tunnel route through.
- **Lazy load:** the browser SDK is its own chunk, outside first-load JS (PERF-03). Cost: errors before it
  loads are missed. Client render errors caught by `error.tsx` are not reported either.
- In 11.20 `tunnelRoute` and `beforeSendTransaction` are deprecated, not removed; this setup uses neither.

## 5. Docker and CI

Web image ([`web/Dockerfile`](../../../web/Dockerfile)): the token is a BuildKit secret, so it never reaches a layer, and the build passes without it:

```dockerfile
ARG SENTRY_RELEASE
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null)" pnpm build
# runtime stage: ARG SENTRY_RELEASE, ENV SENTRY_RELEASE=$SENTRY_RELEASE
```

Workflow ([`images.yml`](../../../.github/workflows/images.yml)), per image; the api gets only the build arg:

```yaml
build-args: |
  SENTRY_RELEASE=${{ github.sha }}
secrets: |
  sentry_auth_token=${{ secrets.SENTRY_AUTH_TOKEN }}
```

Compass also prints a `::notice::` when the secret is empty. Release = git SHA = image tag, so an event names exact code.

## 6. Privacy rules (four layers, ADR-009)

1. **SDK baseline.** User info, cookies, request and response bodies, stack-frame variables, MCP and gen-AI inputs and
   outputs off; header denylist terms `forwarded`, `-ip`, `remote-`, `via`, `-user`. The shapes differ: Python
   `data_collection={...}` (`{"mode": "off"}`, `{"mode": "denylist", "terms": [...]}`) and JS `dataCollection: {...}`
   (booleans, `{ deny: [...] }`). Api: query values are redacted, names stay (`_QUERY`). Web: the SDK drops the whole query (`urlQueryParams: false`) and `scrub` also filters values in URLs inside other strings (`QUERY`).
2. **`scrub` in `before_send`, `before_send_span`, `beforeSend`, `beforeSendSpan`.** Redacts app-specific URL secrets
   (share links, webhook tokens, magic links: add yours) and query values in events and spans.
3. **Project settings** from section 1: `scrubIPAddresses`, `sensitiveFields`, default scrubbers.
4. **No Replay, feedback widget or Logs.**

Empty env strings must mean unset (`or default` in Python; `Number("")` is 0 in JS). The tunnel forwards the visitor
IP, so Sentry derives an approximate location (country, city) before it drops the IP: disclose that.

GDPR checklist:

- [ ] Privacy page names Sentry, the EU region, the error data it gets and the approximate location.
- [ ] Sentry is in the project's processing record (compass: `PRIV-01`), with the DPA.
- [ ] A rotation routine exists for the token and DSNs (compass: the "Sentry" section of [`runbook.md`](../../runbook.md)).

## 7. Verification (with a real DSN, locally first if there is no staging)

- [ ] DSN set on a local build: trigger an error in the api and in the web. Each lands in its own project.
- [ ] In the event: no request body, cookies, `Authorization`, internal headers, client IP or `user` block;
  query values read `[Filtered]`; app secrets read `[redacted]`; the location is country or city only.
- [ ] Release equals the image's git SHA; `environment` is what you set.
- [ ] Web stack trace shows original source (needs `SENTRY_AUTH_TOKEN` at build) and the image ships no `.map` files.
- [ ] A health-check request creates no span; browser reports go to your own origin, nothing else.
- [ ] `SENTRY_DSN` unset: no meta tag, no Sentry network calls, the app works.
- [ ] The alert email arrives ("Send test notification"). Resolve test issues afterwards.
