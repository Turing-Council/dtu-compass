import { test } from "node:test";
import assert from "node:assert/strict";
import { choiceState, isTime, NOTHING, toggle, workloadWords } from "../lib/filter-menus.ts";
import { otherSlots, slotsAt } from "../lib/format.ts";

test("a choice becomes the address of /search, in one order whatever was pressed first (SRCH-02, SRCH-07)", () => {
  assert.deepEqual(choiceState(NOTHING), {});
  assert.deepEqual(choiceState({ terms: ["summer", "spring"], levels: ["PhD", "BSc"], times: ["1-1", "0-0"], workload: 3.1 }), {
    period: ["spring", "jul", "aug"],
    level: ["BSc", "PhD"],
    slot: ["E1A", "F1A", "E4A", "F4A"],
    workload_max: ["3.1"],
  });
});

test("toggle adds and takes away", () => {
  assert.deepEqual(toggle(["a"], "b"), ["a", "b"]);
  assert.deepEqual(toggle(["a", "b"], "a"), ["b"]);
});

test("the week: Tuesday is the only evening with teaching", () => {
  assert.deepEqual(slotsAt(1, 2), ["E7", "F7"]);
  assert.deepEqual([0, 1, 2, 3, 4].map((d) => isTime(d, 2)), [false, true, false, false, false]);
  assert.equal(otherSlots([]).length, 22);
  assert.ok(!otherSlots(["E7"]).includes("E7"));
});

test("the most work in words follows the limits on the cards; without limits it is the number", () => {
  const s = { any: "Any", light: "Light", upToNormal: "Up to normal", upToHeavy: "Up to heavy", upTo: "Up to {n}" };
  const limits = { low_max: 3.1, high_min: 3.7 };
  assert.deepEqual([null, 3.1, 3.2, 3.7].map((n) => workloadWords(n, limits, s, "en")), ["Any", "Light", "Up to normal", "Up to heavy"]);
  assert.equal(workloadWords(3.5, null, s, "da"), "Up to 3,5");
});
