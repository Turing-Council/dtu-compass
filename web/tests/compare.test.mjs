import { test } from "node:test";
import assert from "node:assert/strict";
import { readCodes, readCompareHere, setCompareHere, subscribeCompare, toggleCompare } from "../lib/compare.ts";

test("readCodes accepts c or codes, commas, spaces and repeats; upper-cases and de-duplicates", () => {
  assert.deepEqual(readCodes({ c: "02105, 01017" }), { codes: ["02105", "01017"], invalid: [] });
  assert.deepEqual(readCodes({ codes: "02105,01017" }).codes, ["02105", "01017"]);
  assert.deepEqual(readCodes({ c: ["02105", "01017 02105", "kb"] }).codes, ["02105", "01017", "KB"]);
  assert.deepEqual(readCodes({}), { codes: [], invalid: [] });
});

test("readCodes separates malformed entries and caps at four, or at as many as are asked for", () => {
  assert.deepEqual(readCodes({ c: "02105,<b>,0210501017xx" }), { codes: ["02105"], invalid: ["<B>", "0210501017XX"] });
  assert.deepEqual(readCodes({ c: "1,2,3,4,5,6" }).codes, ["1", "2", "3", "4"]);
  // The page asks for more than it shows: a code that is no course must not push one that is out.
  assert.deepEqual(readCodes({ c: "1,2,3,4,5,6" }, 8).codes, ["1", "2", "3", "4", "5", "6"]);
});

test("the tray in this browser: kept, everyone who listens hears it, and a full or closed storage says no", () => {
  const kept = new Map();
  const events = new EventTarget();
  const before = ["localStorage", "addEventListener", "removeEventListener"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  put("localStorage", { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
  put("addEventListener", events.addEventListener.bind(events));
  put("removeEventListener", events.removeEventListener.bind(events));
  try {
    let heard = 0;
    const stop = subscribeCompare(() => heard++);
    assert.equal(setCompareHere(["02105"]), true);
    assert.equal(readCompareHere(), '["02105"]');
    assert.equal(heard, 1);
    events.dispatchEvent(Object.assign(new Event("storage"), { key: "theme" }));
    assert.equal(heard, 1);
    events.dispatchEvent(Object.assign(new Event("storage"), { key: "compare" })); // another tab
    assert.equal(heard, 2);
    stop();
    setCompareHere([]);
    assert.equal(heard, 2);
    put("localStorage", { getItem: () => { throw new Error("closed"); }, setItem: () => { throw new Error("full"); } });
    assert.equal(setCompareHere(["02105"]), false);
    assert.equal(readCompareHere(), null);
  } finally {
    for (const [k, d] of before) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
  }
});

test("a press puts a course in or takes it out; a fifth one is refused, but any of the four can go", () => {
  assert.deepEqual(toggleCompare(["1"], "2"), { codes: ["1", "2"], full: false });
  assert.deepEqual(toggleCompare(["1", "2"], "1"), { codes: ["2"], full: false });
  const four = ["1", "2", "3", "4"];
  assert.deepEqual(toggleCompare(four, "5"), { codes: four, full: true });
  assert.deepEqual(toggleCompare(four, "3"), { codes: ["1", "2", "4"], full: false });
});
