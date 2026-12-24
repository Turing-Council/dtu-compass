import assert from "node:assert/strict";
import { test } from "node:test";
import { EN, makeI18n } from "../lib/i18n.ts";
import { freeTerm, hasResults, linkPart, noTermRow, previewLines, takeOver } from "../lib/plan-import.ts";

const w = EN.t.plan.windows;
const da = makeI18n("da").t.plan.windows;
const item = (code, start_term, rest = {}) => ({ item_id: code, code, start_term, status: "planned", ...rest });
const plan = (...items) => ({ title: "P", programme: null, start_term: "2026-autumn", ects_target: 30, items });

test("a pasted plan link gives its plan part, other text does not (SHR-01)", () => {
  assert.equal(linkPart("see https://compass.example/plan/import#v1.eJx-_9 thanks"), "v1.eJx-_9");
  assert.equal(linkPart("02105 autumn 2026"), null);
});

test("a copy starts as planned, the student's own plan keeps its results (SHR-03)", () => {
  const p = plan(item("02105", "2026-autumn", { status: "passed", grade: 7 }), item("02110", "2027-spring"));
  assert.equal(hasResults(p), true);
  assert.deepEqual(takeOver(p, false).items.map((i) => [i.status, i.grade ?? null]), [["planned", null], ["planned", null]]);
  assert.deepEqual(takeOver(p, true).items.map((i) => [i.status, i.grade ?? null]), [["passed", 7], ["planned", null]]);
  assert.equal(hasResults(takeOver(p, false)), false);
});

test("the preview has a line per semester, with the short periods named (ACC-01)", () => {
  const p = plan(item("02452", "2026-autumn"), item("02456", "2026-autumn"), item("38400", "2027-jan"), item("02110", "2027-spring"), item("02170", "2028-jun"));
  assert.deepEqual(previewLines(w, p, "en").map((l) => [l.name, l.text]), [
    ["Autumn 2026", "02452, 02456 and 38400 in January"],
    ["Spring 2027", "02110"],
    ["June 2028", "02170"],
  ]);
  assert.equal(previewLines(da, p, "da")[0].text, "02452, 02456 og 38400 i januar");
});

test("courses without a semester go in the first free one, and it says so (ACC-01)", () => {
  assert.equal(freeTerm([{ term: "2027-spring" }, { term: null }], "2027-spring"), "2027-autumn");
  assert.equal(freeTerm([{ term: null }], "2027-spring"), "2027-spring");
  assert.equal(noTermRow(w, [], "2027-spring", "en"), null);
  assert.equal(noTermRow(w, ["02105"], "2027-spring", "en").text, "We put 02105 in spring 2027. You can move them after you add the plan.");
});
