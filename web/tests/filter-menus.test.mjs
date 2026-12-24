import { test } from "node:test";
import assert from "node:assert/strict";
import { choiceState, isTime, NOTHING, toggle, workloadStops, workloadWords } from "../lib/filter-menus.ts";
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

const s = { any: "Any", light: "Light", upToNormal: "Light to normal", upTo: "Up to {n}" };
const limits = { low_max: 3.1, high_min: 3.7 };

test("the most work in words follows the limits on the cards; above them and without limits it is the number, as on /search", () => {
  assert.deepEqual([null, 3.1, 3.2, 3.6, 3.7].map((n) => workloadWords(n, limits, s, "en")), ["Any", "Light", "Light to normal", "Light to normal", "Up to 3.7"]);
  assert.equal(workloadWords(3.5, null, s, "da"), "Up to 3,5");
});

test("no two stops of the workload slider say the same (SRCH-02)", () => {
  const stops = workloadStops(limits, s, "en");
  assert.deepEqual(stops, [3.1, 3.6, 3.7, 3.8, 3.9, 4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 5]);
  assert.equal(new Set(stops.map((n) => workloadWords(n === 5 ? null : n, limits, s, "en"))).size, stops.length);
  assert.equal(workloadStops(null, s, "en").length, 41); // without limits every number has its own words
});
