// The assistant panel's logic (AGT-06, AGT-08, PRIV-05, SEC-06; lib/assistant.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { problem, segments, sseParser, trimHistory, undoTarget } from "../lib/assistant.ts";

test("sseParser reassembles events split anywhere, including inside a line break", () => {
  const feed = sseParser();
  const wire = 'event: delta\ndata: {"text":"Hej"}\n\nevent: tool_call\r\ndata: {"name":"get_plan"}\r\n\r\nevent: done\ndata: {"tokens_in":1,"tokens_out":2}\n\n';
  const want = [
    { event: "delta", data: { text: "Hej" } },
    { event: "tool_call", data: { name: "get_plan" } },
    { event: "done", data: { tokens_in: 1, tokens_out: 2 } },
  ];
  assert.deepEqual([...wire].flatMap(feed), want); // one character at a time: every possible split
  assert.deepEqual(sseParser()(wire), want);
});

test("sseParser keeps an unfinished event and drops data that isn't JSON", () => {
  const feed = sseParser();
  assert.deepEqual(feed('event: delta\ndata: {"text":"a"}\n'), []);
  assert.deepEqual(feed('\nevent: x\ndata: <b>\n\n: comment\n\n'), [{ event: "delta", data: { text: "a" } }]);
});

test("trimHistory drops the oldest turns to stay within 10,000 characters and 40 turns", () => {
  const turns = [
    { role: "user", content: "a".repeat(4000) },
    { role: "assistant", content: "b".repeat(4000) },
    { role: "user", content: "c".repeat(3000) },
    { role: "assistant", content: "d".repeat(2000) },
  ];
  assert.deepEqual(trimHistory(turns).map((t) => t.content[0]), ["b", "c", "d"]);
  assert.equal(trimHistory(turns).reduce((n, t) => n + t.content.length, 0), 9000);
  assert.equal(trimHistory(Array.from({ length: 50 }, () => ({ role: "user", content: "hi" }))).length, 40);
  assert.equal(trimHistory([{ role: "assistant", content: "y".repeat(9000) }])[0].content.length, 8000); // one turn's cap
});

test("segments: only internal course links and bold; injected links stay literal text", () => {
  assert.deepEqual(segments("Take [02105 Algorithms](/course/02105) and **relax**."), [
    { text: "Take " },
    { code: "02105", label: "02105 Algorithms" },
    { text: " and " },
    { bold: "relax" },
    { text: "." },
  ]);
  for (const evil of [
    "[x](https://evil.test/?d=secret)",
    "![](https://evil.test/p.png?d=secret)",
    "[x](//evil.test/course/02105)",
    "[x](/course/02105.evil.test)",
    "[x](/course/02105?d=secret)",
    "[x](javascript:alert(1))",
    "[x](/course/abcde)",
    "<a href='https://evil.test'>x</a><img src=x onerror=alert(1)>",
    "https://evil.test/?d=secret",
  ]) {
    const segs = segments(evil);
    assert.ok(segs.every((s) => !("code" in s)), evil);
    assert.equal(segs.map((s) => s.text).join(""), evil);
  }
  // a course link inside an injected external link's text is still only ever an internal link
  assert.deepEqual(segments("[[a](/course/01005)](https://evil.test)"), [{ code: "01005", label: "[a" }, { text: "](https://evil.test)" }]);
});

test("problem: quota, budget, busy, signed out and not configured each get their own message", () => {
  assert.equal(problem(429, "assistant_quota_exceeded"), "quota");
  assert.equal(problem(200, "assistant_budget_exhausted"), "budget"); // as an SSE error event
  assert.equal(problem(429, "assistant_busy"), "busy");
  assert.equal(problem(429, "rate_limited"), "busy");
  assert.equal(problem(401, "auth_required"), "signedOut");
  assert.equal(problem(503, "assistant_not_configured"), "off");
  assert.equal(problem(200, "assistant_unavailable"), "failed");
  assert.equal(problem(0, undefined), "failed");
});

test("undoTarget: back past the assistant's newest run since the turn began, never past someone else's edit", () => {
  const h = (...v) => v.map(([version, actor_kind]) => ({ version, actor_kind }));
  assert.equal(undoTarget(4, h([5, "assistant"], [4, "web"])), 4);
  assert.equal(undoTarget(4, h([7, "assistant"], [6, "assistant"], [5, "assistant"], [4, "web"])), 4);
  assert.equal(undoTarget(4, h([7, "assistant"], [6, "web"], [5, "assistant"])), 6); // the student's 6 stays
  assert.equal(undoTarget(4, h([5, "web"], [4, "assistant"])), null); // the newest change isn't the assistant's
  assert.equal(undoTarget(4, h([4, "assistant"])), null); // nothing new: a request filed for approval
  assert.equal(undoTarget(4, null), null);
});
