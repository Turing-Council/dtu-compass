// New plans: pasted and the first visit's example (lib/plan-new.ts; ACC-01, REC-06).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { exampleInfo, examplePlan, pastedPlan, startOptions } from "../lib/plan-new.ts";

const EXAMPLE = JSON.parse(readFileSync(new URL("../lib/example-plan.json", import.meta.url), "utf8"));

test("start options are the next autumn and spring terms", () => {
  assert.deepEqual(startOptions("2027-spring").slice(0, 3), ["2027-spring", "2027-autumn", "2028-spring"]);
});

test("a paste starts at its earliest term; rows without one go in the coming term", () => {
  const rows = [
    { code: "02450", term: "2027-autumn", status: "passed", grade: 10 },
    { code: "02105", term: null, status: "planned", grade: null },
    { code: "01005", term: "2026-autumn", status: "passed", grade: null },
  ];
  const { plan, noTerm } = pastedPlan(rows, "Untitled", "2028-spring");
  assert.equal(plan.start_term, "2026-autumn");
  assert.deepEqual(plan.items.map((i) => [i.item_id, i.start_term, i.grade]), [["i1", "2027-autumn", 10], ["i2", "2028-spring", undefined], ["i3", "2026-autumn", undefined]]);
  assert.equal(noTerm, true);
  assert.equal(pastedPlan(rows.slice(0, 1), "t", "2028-spring").noTerm, false);
});

test("the example moves by whole years and brings its own course facts", () => {
  const plan = examplePlan(EXAMPLE, "Example", "2029-spring");
  assert.equal(plan.start_term, "2029-autumn");
  assert.equal(plan.items.length, EXAMPLE.plan.items.length);
  assert.ok(plan.items.every((i) => i.status === "planned"));
  const info = exampleInfo(EXAMPLE, "da");
  assert.ok(plan.items.every((i) => info[i.code]?.title));
  assert.equal(info["01001"].title, EXAMPLE.courses["01001"].title_da);
});
