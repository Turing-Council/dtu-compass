// The assistant panel's logic (AGT-06, AGT-08, PRIV-05, SEC-06; lib/assistant.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { courseLine, MAX_BODY_BYTES, namedCourses, newId, plainMarkup, plainText, problem, requestBody, segments, sseParser, toolStep, trimHistory, undoTarget } from "../lib/assistant.ts";
import { dictionaries } from "../lib/i18n.ts";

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
  const cr = wire.replace(/\r?\n/g, "\r"); // bare CR line ends, also split anywhere
  assert.deepEqual([...cr].flatMap(sseParser()), want);
  assert.deepEqual(sseParser()(cr), want);
});

test("sseParser: a CR ending one chunk and the LF starting the next are one line break", () => {
  const feed = sseParser();
  assert.deepEqual(feed('event: delta\r\ndata: {"text":"a"}\r'), []);
  assert.deepEqual(feed('\ndata: {"more":1}\r\n\r\n'), []); // two data lines: not JSON together, dropped, not split
  assert.deepEqual(feed('data: {"text":"b"}\n\n'), [{ event: "message", data: { text: "b" } }]);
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
  // it stops at the first turn that doesn't fit: never skips it to send older ones (they'd read out of context)
  const gap = [{ role: "user", content: "old" }, { role: "assistant", content: "z".repeat(8000) }, { role: "user", content: "w".repeat(3000) }];
  assert.deepEqual(trimHistory(gap).map((t) => t.content[0]), ["w"]);
});

test("requestBody stays under the api's body limit in bytes, dropping the oldest turns first", () => {
  // JSON escapes count: "\u0001" is one character but six bytes on the wire
  const c = (n) => "\u0001".repeat(n);
  const turns = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `${i}${c(1599)}` }));
  const body = requestBody(c(4000), turns, { plan_id: "p" });
  assert.ok(new TextEncoder().encode(JSON.stringify(body)).length <= MAX_BODY_BYTES);
  assert.deepEqual(Object.keys(body), ["content", "history", "plan_id"]);
  assert.deepEqual(body.history.map((t) => t.content[0]), ["3", "4", "5"]); // the newest kept, in order
  assert.equal(requestBody("q", turns, {}).history.length, 6); // plain text: only the character limit applies
});

test("newId is a v4 UUID, also without crypto.randomUUID", () => {
  const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(newId(), v4);
  const real = crypto.randomUUID;
  try {
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    assert.match(newId(), v4);
  } finally {
    Object.defineProperty(crypto, "randomUUID", { value: real, configurable: true });
  }
});

test("toolStep words tool calls by what they do; unknown names get the generic step", () => {
  assert.equal(toolStep("get_plan"), "readPlan");
  assert.equal(toolStep("edit_plan"), "write");
  assert.equal(toolStep("set_sharing"), "write"); // it only closes a plan: nothing to approve (ADR-017)
  assert.equal(toolStep("delete_plan"), "approval");
  assert.equal(toolStep("decide_approval"), "write"); // your yes, given in the chat
  assert.equal(toolStep("search_courses"), "search");
  assert.equal(toolStep("constructor"), "other");
  assert.equal(toolStep("<img src=x>"), "other");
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

test("plainMarkup: headings, lists, code and tables of the model are plain words, the rest stays as it is (SEC-06)", () => {
  const answer = "## Heading\n\n- first **bold**\n- second *italic* `code`\n\n1. one\n2. two\n\n| Course | ECTS | Average |\n|---|---|---|\n| [00105](/course/00105) | 5 | 7.1 |\n| 00106 | 10 | 8.2 |\n";
  assert.equal(plainMarkup(answer), "**Heading**\n\n• first **bold**\n• second italic code\n\n1. one\n2. two\n\nCourse · ECTS · Average\n[00105](/course/00105) · 5 · 7.1\n00106 · 10 · 8.2\n");
  assert.equal(plainText(answer).includes("|"), false);
  assert.deepEqual(namedCourses(answer), ["00105"]);
  assert.equal(plainMarkup("* a\n  * b\n+ c"), "• a\n  • b\n• c");
  assert.equal(plainMarkup("### 1. **Best** choice ##"), "**1. Best choice**");
  assert.equal(plainMarkup("a\n---\nb\n```python\nx = 1\n```\nc"), "a\nb\nx = 1\nc");
  assert.equal(plainMarkup("|:--|--:|\nno table"), ":-- · --:\nno table");
  // a bold link or heading is a link, not its signs
  assert.deepEqual(segments("**[00105 Test](/course/00105)**\n"), [{ code: "00105", label: "00105 Test" }, { text: "\n" }]);
  assert.deepEqual(segments("# [00105 Test](/course/00105)\n"), [{ code: "00105", label: "00105 Test" }, { text: "\n" }]);
  // what only looks like it
  for (const same of ["5 * 3 * 2 = 30", "C# and F#", "grade 7* of 12", "a | b", "-3 is a grade", "#1 of 20", "02105 - Algorithms", "<b>x</b> <img src=x>", "[x](https://evil.test/?d=1)"])
    assert.equal(plainMarkup(`${same}\n`), `${same}\n`);
});

test("plainMarkup: signs that have only begun are not shown while an answer comes", () => {
  for (const [soFar, shown] of [
    ["Take *Algo", "Take Algo"],
    ["Take *", "Take "],
    ["Take **Algo", "Take Algo"],
    ["Take **Algo*", "Take Algo"],
    ["Take `02105", "Take 02105"],
    ["a\n#", "a\n"],
    ["a\n## Hea", "a\n**Hea**"],
    ["a\n-", "a\n"],
    ["a\n- b", "a\n• b"],
    ["|", ""],
    ["| Course | EC", "Course · EC"],
    ["| Course | ECTS |\n|", "Course · ECTS"],
    ["| Course | ECTS |\n|--", "Course · ECTS"],
    ["| Course | ECTS |\n|---|---|\n| 02105 |", "Course · ECTS\n02105"],
    ["a\n```py", "a"],
  ])
    assert.equal(plainMarkup(soFar), shown, soFar);
  // letter by letter no sign of a table, a heading or code is ever shown
  const answer = "## Two\n| *A* | `B` |\n|---|:-:|\n| **c** | d |\n* e\n";
  for (let n = 1; n <= answer.length; n++) assert.doesNotMatch(plainText(answer.slice(0, n)), /[|#`*]|--/, answer.slice(0, n));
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
  assert.equal(problem(413, "payload_too_large"), "tooLong");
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

test("plainText and namedCourses: what is heard, and the courses that stand under the answer, each once", () => {
  const text = "**Two** fit: [02105 Algorithms](/course/02105), [again](/course/02105) and [02450](/course/02450). [x](https://evil.test)";
  assert.equal(plainText(text), "Two fit: 02105 Algorithms, again and 02450. [x](https://evil.test)");
  assert.deepEqual(namedCourses(text), ["02105", "02450"]);
  assert.deepEqual(namedCourses(text, 1), ["02105"]);
  assert.deepEqual(namedCourses("02105 without a link"), []);
});

test("courseLine: one line with what is known, words only where they say something", () => {
  const limits = [
    { metric: "avg_grade", low_max: 7, high_min: 9, min_sample: 20, decimals: 1 },
    { metric: "workload", low_max: 2.8, high_min: 3.6, min_sample: 20, decimals: 1 },
  ];
  const course = (avg, students, workload, votes, more = {}) => ({
    ects: 7.5,
    offered_periods: ["spring"],
    slots: ["F5A"],
    schedule_groups: [["F5A"]],
    stats: { grade: { avg_grade: avg, students }, evaluations: { workload: { average: workload, votes } } },
    ...more,
  });
  const line = (c, locale = "en") => courseLine(c, limits, dictionaries[locale].assistant.course, dictionaries[locale].assistant.times, locale === "da" ? "da-DK" : "en");
  assert.equal(line(course(9.3, 100, 2.5, 100)), "7.5 ECTS, spring, Wed 8–12, average 9.3 High, light workload");
  assert.equal(line(course(8, 100, 3, 100), "da"), "7,5 ECTS, forår, ons 8–12, gennemsnit 8,0, normal arbejdsbyrde");
  assert.equal(line(course(9.3, 5, 2.5, 5)), "7.5 ECTS, spring, Wed 8–12, average 9.3"); // too few to say more
  assert.equal(line(course(null, null, null, null, { offered_periods: ["jan"], slots: [], schedule_groups: [] })), "7.5 ECTS, January, 3 weeks");
  assert.equal(line({ ects: null, offered_periods: [], slots: [], schedule_groups: [] }), "");
});
