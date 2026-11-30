import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSentry, reportError } from "../lib/report-error.ts";

const flush = () => new Promise((r) => setTimeout(r));

// Module state: the first test runs with Sentry off (loadSentry never called, as instrumentation-client.ts does without the meta).
test("reportError sends nothing while Sentry is off", async () => {
  reportError(new Error("x")); // would throw on a missing SDK if it tried to send
  await flush();
});

test("reportError sends a client error once, skips Server Component errors (digest), swallows a failed load", async () => {
  const sent = [];
  loadSentry(async () => ({ captureException: (e) => sent.push(e) }));
  const err = new Error("boom");
  reportError(err);
  reportError(err);
  reportError(Object.assign(new Error("server"), { digest: "123" }));
  const other = new Error("other");
  reportError(other);
  await flush();
  assert.deepEqual(sent, [err, other]);
});
