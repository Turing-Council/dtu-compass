import { test } from "node:test";
import assert from "node:assert/strict";
import { PRIVACY, browserConfig, clientOptions, scrub, tracesSampleRate } from "../lib/sentry.ts";

test("scrub redacts plan links, share slugs and webhook paths, and keeps route patterns", () => {
  const cases = [
    ["https://compass.example/plan#v1.eJxSECRET-_x", "https://compass.example/plan#v1.[redacted]"],
    ["/plan%23v1.eJxSECRET", "/plan%23v1.[redacted]"],
    ["/s/Ab3_x?y=1", "/s/[redacted]?y=1"],
    ["app/s/[slug]/page.tsx", "app/s/[slug]/page.tsx"],
    ["POST /api/webhooks/github/abc123?x=1", "POST /api/webhooks/[redacted]?x=1"],
    ["/course/02105", "/course/02105"],
  ];
  for (const [input, want] of cases) assert.equal(scrub(input), want);
});

test("scrub walks nested objects and arrays in place", () => {
  const event = { request: { url: "/s/abc" }, breadcrumbs: [{ message: "go #v1.xyz" }, 3, null], n: 1 };
  assert.equal(scrub(event), event);
  assert.deepEqual(event, { request: { url: "/s/[redacted]" }, breadcrumbs: [{ message: "go #v1.[redacted]" }, 3, null], n: 1 });
});

test("browserConfig is null without a DSN and JSON with dsn, environment and rate with one", () => {
  assert.equal(browserConfig({}), null);
  // Dokploy passes unset variables as empty strings (infra PR #121): "" must mean unset.
  assert.equal(browserConfig({ SENTRY_DSN: "", SENTRY_ENVIRONMENT: "", SENTRY_TRACES_SAMPLE_RATE: "" }), null);
  assert.deepEqual(JSON.parse(browserConfig({ SENTRY_DSN: "d", SENTRY_ENVIRONMENT: "", SENTRY_TRACES_SAMPLE_RATE: "" })), {
    dsn: "d",
    environment: "production",
    tracesSampleRate: 0.01,
  });
  assert.deepEqual(JSON.parse(browserConfig({ SENTRY_DSN: "https://k@example.invalid/1" })), {
    dsn: "https://k@example.invalid/1",
    environment: "production",
    tracesSampleRate: 0.01,
  });
  const cfg = JSON.parse(browserConfig({ SENTRY_DSN: "d", SENTRY_ENVIRONMENT: "local", SENTRY_TRACES_SAMPLE_RATE: "1" }));
  assert.equal(cfg.environment, "local");
  assert.equal(cfg.tracesSampleRate, 1);
});

test("tracesSampleRate defaults to 0.01 for missing or invalid values", () => {
  assert.equal(tracesSampleRate(undefined), 0.01);
  assert.equal(tracesSampleRate(""), 0.01); // not Number("") = 0
  assert.equal(tracesSampleRate(" "), 0.01);
  assert.equal(tracesSampleRate("1"), 1);
  assert.equal(tracesSampleRate("0"), 0);
  assert.equal(tracesSampleRate("x"), 0.01);
  assert.equal(tracesSampleRate("2"), 0.01);
});

test("clientOptions keeps the privacy options and uses the same-origin tunnel (PRIV-02, ADR-002)", () => {
  const opts = clientOptions({ dsn: "d", environment: "local", tracesSampleRate: 1 });
  assert.equal(opts.tunnel, true);
  assert.equal(opts.dsn, "d");
  assert.equal(opts.beforeSend, scrub);
  assert.equal(opts.beforeSendSpan, scrub);
  assert.equal(opts.dataCollection.userInfo, false);
  assert.equal(opts.dataCollection.cookies, false);
  assert.deepEqual(opts.dataCollection.httpBodies, []);
  assert.equal(PRIVACY.dataCollection.stackFrameVariables, false);
});
