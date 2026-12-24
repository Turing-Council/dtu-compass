import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { arrowTarget } from "../lib/arrow-keys.ts";
import { moveHandle, rangePart } from "../lib/range.ts";
import { filterOptions } from "../lib/select-options.ts";

const scale = { min: 1, max: 5, step: 0.5 };

test("range: a handle at its own end is open (null), in between it is set", () => {
  const open = { min: null, max: null };
  assert.deepEqual(moveHandle(open, "max", 3, scale), { min: null, max: 3 });
  assert.deepEqual(moveHandle({ min: null, max: 3 }, "max", 5, scale), open);
  assert.deepEqual(moveHandle({ min: 2, max: null }, "min", 1, scale), open);
});

test("range: the handles never pass each other and stay on the scale", () => {
  assert.deepEqual(moveHandle({ min: null, max: 3 }, "min", 4.5, scale), { min: 3, max: 3 });
  assert.deepEqual(moveHandle({ min: 3, max: null }, "max", 2, scale), { min: 3, max: 3 });
  assert.deepEqual(moveHandle({ min: null, max: null }, "max", 99, scale), { min: null, max: null });
});

test("range: no binary dust in the value, and the place on the track", () => {
  assert.equal(moveHandle({ min: null, max: null }, "max", 0.1 + 0.2, { min: 0, max: 1, step: 0.1 }).max, 0.3);
  assert.equal(rangePart(3, 1, 5), 0.5);
  assert.equal(rangePart(9, 1, 5), 1);
  assert.equal(rangePart(1, 1, 1), 0);
});

test("arrow keys go round, Home and End jump, other keys are left alone", () => {
  assert.equal(arrowTarget("ArrowDown", -1, 3), 0);
  assert.equal(arrowTarget("ArrowDown", 2, 3), 0);
  assert.equal(arrowTarget("ArrowUp", 0, 3), 2);
  assert.equal(arrowTarget("ArrowUp", -1, 3), 2);
  assert.equal(arrowTarget("Home", 2, 3), 0);
  assert.equal(arrowTarget("End", 0, 3), 2);
  assert.equal(arrowTarget("Tab", 0, 3), null);
  assert.equal(arrowTarget("ArrowDown", 0, 0), null);
});

test("select list: every typed word has to fit, accents don't matter, the last row always stays", () => {
  const options = [
    { value: "a", label: "Another one", always: true },
    { value: "b", label: "Example programme in Møbler and Café design" },
    { value: "c", label: "Example programme in Chemistry" },
  ];
  const found = (q) => filterOptions(options, q).found.map((o) => o.value);
  assert.deepEqual(found(""), ["b", "c"]);
  assert.deepEqual(found("  design CAFE "), ["b"]);
  assert.deepEqual(found("another"), []);
  assert.deepEqual(filterOptions(options, "zzz").always.map((o) => o.value), ["a"]);
});

test("no part takes its own focus ring away: Tailwind's outline-none also turns off a focus-visible:outline-2 beside it (UX-01)", () => {
  const at = { cwd: new URL("..", import.meta.url).pathname };
  const both = globSync("{app,components}/**/*.tsx", at).filter((file) =>
    (readFileSync(new URL(`../${file}`, import.meta.url), "utf8").match(/"[^"\n]*"|`[^`]*`/g) ?? []).some((words) => /(?<![\w:-])outline-none(?![\w-])/.test(words) && /(?<![\w:-])(focus-visible|data-highlighted):outline-(\d|solid)/.test(words)),
  );
  assert.deepEqual(both, []);
});
