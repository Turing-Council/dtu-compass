// The rows of /plans, and which plan /plan opens (lib/my-plans.ts, PLAN-01).
import { test } from "node:test";
import assert from "node:assert/strict";
import { aboutText, afterRow, askedPlan, changedText, factsOf, firstPlan, onTop, openHash, rowsOf } from "../lib/my-plans.ts";
import { dictionaries } from "../lib/i18n.ts";

const now = new Date(2026, 11, 24, 14, 30);
const s = { en: dictionaries.en.plans.client, da: dictionaries.da.plans.client };
const w = { en: dictionaries.en.plan.windows, da: dictionaries.da.plan.windows };
const programmes = [{ code: "hcai", name: "Human-Centered Artificial Intelligence", intake_from: "2025-autumn" }];
const answer = (more = {}) => ({
  plan_id: "00000000-0000-4000-8000-0000000000c1",
  version: 3,
  title_untrusted: "My plan",
  programme_untrusted: "hcai",
  start_term: "2026-autumn",
  ects_target: 30,
  items: [{ item_id: "a", code: "02105", start_term: "2026-autumn", status: "passed", grade: 10 }],
  ects_by_term: [{ term: "2026-autumn", ects: 27.5, passed_ects: 5 }, { term: "2027-spring", ects: 20, passed_ects: 0 }],
  requirements: null,
  ...more,
});

test("a row's sums come from the server's own terms, thesis included; the degree from its rules or its name", () => {
  const f = factsOf(answer(), now);
  assert.deepEqual([f.planned, f.passed, f.total], [47.5, 5, null]);
  assert.equal(factsOf(answer({ requirements: { total_ects: 120, categories: [] } }), now).total, 120);
  assert.equal(factsOf(answer({ programme_untrusted: "bsc-software-technology" }), now).total, 180);
  assert.equal(f.account.plan.items[0].grade, 10); // the owner's own, for a copy
  assert.equal(factsOf({ plan_id: "x" }, now), null);
});

test("the programme and the start in words, begun or not", () => {
  const about = (more, l) => aboutText(s[l], w[l], factsOf(answer(more), now), programmes, now, l);
  assert.equal(about({}, "en"), "MSc in Human-Centered Artificial Intelligence, started autumn 2026");
  assert.equal(about({}, "da"), "Kandidat i Human-Centered Artificial Intelligence, startet i efteråret 2026");
  assert.equal(about({ start_term: "2027-autumn" }, "en"), "MSc in Human-Centered Artificial Intelligence, starts autumn 2027");
  assert.equal(about({ programme_untrusted: null }, "en"), "Started autumn 2026");
});

test("when it was changed, as the end of a sentence", () => {
  const at = (...d) => new Date(...d).toISOString();
  const text = (changed, l) => changedText(s[l], changed, now, l, dictionaries[l].when);
  assert.equal(text("now", "en"), "saved now");
  assert.equal(text(at(2026, 11, 24, 9), "en"), "changed today");
  assert.equal(text(at(2026, 11, 18), "en"), "changed 18 December");
  assert.equal(text(at(2026, 11, 18), "da"), "ændret den 18. december");
});

test("a saved plan goes first and is there once; the focus goes to the next row when one is gone", () => {
  const rows = rowsOf(["a", "b", "c"].map((id) => ({ plan_id: id, title_untrusted: id, updated_at: "2026-12-01T10:00:00Z" })));
  assert.deepEqual(onTop(rows, { id: "c", name: "C", changed: "now" }).map((r) => r.name), ["C", "a", "b"]);
  assert.deepEqual(["a", "c", "x"].map((id) => afterRow(rows, id)), ["b", "b", "a"]);
  assert.equal(afterRow(rows.slice(0, 1), "a"), null);
});

test("the planner opens the plan a row asked for, else the last changed one; nothing else in the address counts", () => {
  const plans = [{ plan_id: "new" }, { plan_id: "old" }];
  assert.equal(askedPlan(openHash("acct:old")), "acct:old");
  for (const hash of ["", "#v1.abc", "#plan=", "#plan=a/b", "#plan=acct:%20"]) assert.equal(askedPlan(hash), null, hash);
  assert.equal(firstPlan("acct:old", plans, []), "old");
  assert.equal(firstPlan(null, plans, [{ id: "here" }]), "new");
  assert.equal(firstPlan("here", plans, [{ id: "here" }]), null); // the one of this browser stays
  assert.equal(firstPlan("acct:gone", plans, []), "new");
  assert.equal(firstPlan(null, [], []), null);
});
