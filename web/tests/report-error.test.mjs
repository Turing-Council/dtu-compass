import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSentry, reportError } from "../lib/report-error.ts";

const flush = () => new Promise((r) => setTimeout(r, 5));

// Module state: the first test runs with Sentry off (loadSentry never called, as instrumentation-client.ts does without the meta).
test("reportError sends nothing while Sentry is off", async () => {
  reportError(new Error("x")); // would throw on a missing SDK if it tried to send
  await flush();
});

test("reportError waits for init, sends a client error once, skips Server Component errors (digest)", async () => {
  const log = [];
  // The chunk is still downloading when the first error is reported; load() inits before it resolves.
  loadSentry(async () => {
    await flush();
    log.push("init");
    return { captureException: (e) => log.push(e) };
  });
  const err = new Error("boom");
  reportError(err);
  reportError(err);
  reportError(Object.assign(new Error("server"), { digest: "123" }));
  const other = new Error("other");
  reportError(other);
  await flush();
  await flush();
  assert.deepEqual(log, ["init", err, other]);
});
