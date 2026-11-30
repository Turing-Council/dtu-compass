import { test } from "node:test";
import assert from "node:assert/strict";
import { reportError } from "../lib/report-error.ts";

// Sentry on = <meta name="sentry"> rendered (app/layout.tsx); off = absent (OPS-03).
const dom = (on) => (globalThis.document = { querySelector: () => (on ? {} : null) });
const sdk = () => {
  const sent = [];
  let loads = 0;
  return { sent, loads: () => loads, load: async () => (loads++, { captureException: (e) => sent.push(e) }) };
};
const flush = () => new Promise((r) => setTimeout(r));

test("reportError loads no SDK and sends nothing while Sentry is off", async () => {
  dom(false);
  const s = sdk();
  reportError(new Error("x"), s.load);
  await flush();
  assert.equal(s.loads(), 0);
  assert.deepEqual(s.sent, []);
});

test("reportError sends the error once while Sentry is on, even if reported again", async () => {
  dom(true);
  const s = sdk();
  const err = new Error("boom");
  reportError(err, s.load);
  reportError(err, s.load);
  await flush();
  assert.deepEqual(s.sent, [err]);
  const other = new Error("other");
  reportError(other, s.load);
  await flush();
  assert.deepEqual(s.sent, [err, other]);
});

test("reportError swallows a failed SDK load", async () => {
  dom(true);
  reportError(new Error("x"), () => Promise.reject(new Error("chunk")));
  await flush();
});
