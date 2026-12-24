// Questions while you type or point (lib/one-at-a-time.ts, PERF-03): one out at a time, only the newest waits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { oneAtATime } from "../lib/one-at-a-time.ts";

const tick = () => new Promise((r) => setTimeout(r));

test("only the newest question waits; those it replaces give undefined", async () => {
  const asked = [];
  const ask = oneAtATime((q) => new Promise((answer) => asked.push({ q, answer })));
  const answers = ["a", "b", "c", "d"].map((q) => ask(q));
  assert.deepEqual(asked.map((x) => x.q), ["a"]);
  assert.deepEqual(await Promise.all(answers.slice(1, 3)), [undefined, undefined]);
  asked[0].answer("A");
  assert.equal(await answers[0], "A");
  await tick();
  assert.deepEqual(asked.map((x) => x.q), ["a", "d"]);
  asked[1].answer("D");
  assert.equal(await answers[3], "D");
  await tick();
  void ask("e");
  assert.deepEqual(asked.map((x) => x.q), ["a", "d", "e"]);
});

test("a question that fails gives null and lets the next one go", async () => {
  const ask = oneAtATime(async (q) => {
    if (q === "bad") throw new Error("no connection");
    return q;
  });
  assert.deepEqual(await Promise.all([ask("bad"), ask("good")]), [null, "good"]);
});
