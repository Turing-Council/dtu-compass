import { test } from "node:test";
import assert from "node:assert/strict";
import { lastSearches, withSearch } from "../lib/last-searches.ts";

const add = (raw, ...texts) => texts.reduce((r, t) => withSearch(r, t), raw);

test("newest first, five at most, the same words once whatever their case", () => {
  assert.deepEqual(lastSearches(add(null, "robots", "light  courses ", "Robots")), ["Robots", "light courses"]);
  assert.deepEqual(lastSearches(add(null, "1", "2", "3", "4", "5", "6")), ["6", "5", "4", "3", "2"]);
});

test("blank words are not kept", () => assert.deepEqual(lastSearches(add(null, "robots", "  ")), ["robots"]));

test("anything unreadable in storage counts as nothing", () => {
  for (const raw of [null, "", "{", "{}", '"x"', '[1,null,{"a":1},"  "]']) assert.deepEqual(lastSearches(raw), [], String(raw));
  assert.deepEqual(lastSearches(add("{", "robots")), ["robots"]);
});
