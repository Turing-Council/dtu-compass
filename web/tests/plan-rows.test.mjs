// The rows of "Plan checks": every finding in words, in both languages, with what can be done about it (PLAN-05, UX-04).
import assert from "node:assert/strict";
import { test } from "node:test";
import { dictionaries } from "../lib/i18n.ts";
import { groupKey, groupsText, movable, planRows } from "../lib/plan-rows.ts";

const now = new Date(2026, 11, 24);
const info = {
  "02805": { code: "02805", title: "Social graphs and interactions", ects: 10, periods: ["autumn"] },
  "02561": { code: "02561", title: "Computer Graphics", ects: 5, periods: ["autumn"] },
  "02582": { code: "02582", title: "Computational Data Analysis", ects: 5, periods: ["spring"] },
};
const item = (item_id, code, start_term, status = "planned") => ({ item_id, code, start_term, status });
const plan = { title: "Mine", programme: null, start_term: "2026-autumn", ects_target: 30, items: [item("a", "02805", "2027-autumn"), item("b", "02561", "2027-autumn"), item("c", "02582", "2026-autumn"), item("d", "02582", "2027-spring")] };
const terms = ["2026-autumn", "2027-jan", "2027-spring", "2027-jun", "2027-autumn", "2028-jan", "2028-spring", "2028-jun"];
const issue = (code, severity, more = {}) => ({ code, severity, item_id: null, related: [], codes: [], term: null, missing_any_of: [], slot: null, exam_slot: null, offered_periods: [], ects: null, target: null, fix_ops: [], ...more });
const rows = (issues, { locale = "en", taken = new Set(), p = plan } = {}) => planRows(issues, taken, { s: dictionaries[locale].plan.client, locale, plan: p, info, terms, now });
const labels = (r) => r.actions.map((a) => a.label);

const clash = issue("schedule_clash", "error", { item_id: "b", related: ["a"], codes: ["02805", "02561"], term: "2027-autumn", slot: "E5A", fix_ops: [{ type: "update", item_id: "b", start_term: "2028-autumn" }] });

test("two courses at the same time: when, why moving is not free, and every way out", () => {
  const [en] = rows([clash]);
  assert.equal(en.title, "Two courses at the same time in autumn 2027");
  assert.equal(en.text, "02805 and 02561 both run Wednesday 8–12. Computer Graphics only runs in autumn, so moving it adds a semester.");
  assert.deepEqual(en.short, { title: "Two courses at the same time", text: "02805 and 02561 both run Wed 8–12." });
  assert.deepEqual(labels(en), ["Move 02561 to autumn 2028", "Remove 02561"]);
  assert.equal(en.fixes.title, "Wednesday morning is taken twice");
  assert.equal(en.fixes.text, "02805 and 02561 both run Wed 8–12. Choose a fix. You can undo it.");
  assert.deepEqual(en.fixes.options.map((o) => [o.label, o.detail]), [["Remove 02561", "Computer Graphics, 5 ECTS"], ["Remove 02805", "Social graphs and interactions, 10 ECTS"], ["Move 02561 to autumn 2028", "Your plan gets a semester longer."]]);
  const moved = en.actions[0].change;
  assert.equal(moved.said, "02561 moved to autumn 2028");
  assert.equal(moved.edit(plan).items[1].start_term, "2028-autumn");

  const [da] = rows([clash], { locale: "da" });
  assert.equal(da.title, "To kurser på samme tid i efteråret 2027");
  assert.equal(da.text, "02805 og 02561 ligger begge onsdag 8–12. Computer Graphics kører kun om efteråret, så hvis du flytter det, får du et semester mere.");
  assert.deepEqual(labels(da), ["Flyt 02561 til efteråret 2028", "Fjern 02561"]);
  assert.equal(da.fixes.title, "Onsdag formiddag er optaget to gange");
});

test("a clash the server knows no move for can still be solved: a course goes", () => {
  assert.deepEqual(labels(rows([{ ...clash, fix_ops: [] }])[0]), ["Remove 02561"]);
});

test("three-week courses, three courses together and exams have their own words", () => {
  const [short] = rows([{ ...clash, term: "2028-jan", slot: null }]);
  assert.equal(short.title, "Two courses in January 2028");
  assert.equal(short.term, "2027-autumn"); // it stands in the semester before it
  const [joint] = rows([{ ...clash, codes: ["01001", "01017", "02157"] }]);
  assert.equal(joint.title, "These three courses can’t fit together in autumn 2027");
  assert.match(joint.text, /^01001, 01017 and 02157\. Any two/);
  const [exam] = rows([{ ...clash, code: "exam_clash", slot: null, exam_slot: "E2B" }]);
  assert.equal(exam.title, "Two exams at the same time in autumn 2027");
});

test("a course before another one: not in the plan, or in it too late", () => {
  const needs = issue("mandatory_prereq_missing", "error", { item_id: "b", codes: ["02561"], term: "2027-autumn", missing_any_of: ["02105", "02326"], fix_ops: [{ type: "add", code: "02105", start_term: "2027-spring" }] });
  const [r] = rows([needs]);
  assert.equal(r.title, "02561 needs 02105 or 02326 first");
  assert.deepEqual(labels(r), ["Add 02105 to spring 2027"]);
  assert.deepEqual(r.actions[0].change.edit(plan).items.at(-1), { item_id: r.actions[0].change.edit(plan).items.at(-1).item_id, code: "02105", start_term: "2027-spring", status: "planned" });
  const [later] = rows([{ ...needs, related: ["a"], fix_ops: [{ type: "update", item_id: "b", start_term: "2028-autumn" }] }]);
  assert.equal(later.title, "02561 needs 02105 or 02326 first, and it is planned later");
  assert.deepEqual(labels(later), ["Move 02561 to autumn 2028"]);
  assert.deepEqual(labels(rows([{ ...needs, fix_ops: [] }])[0]), ["Remove 02561"]);
});

test("ECTS: every semester with too few in one row, too many in another; the button goes to one that is not over", () => {
  const off = (term, ects) => issue("ects_off_target", "warning", { term, ects, target: 30 });
  const [few, many] = rows([off("2027-autumn", 15), off("2026-autumn", 20), off("2027-spring", 17.5), off("2029-jan", 40)]);
  assert.equal(few.title, "3 semesters have fewer than 30 ECTS");
  assert.equal(few.text, "Autumn 2026 has 20, spring 2027 has 17.5 and autumn 2027 has 15. 25 or more is fine.");
  assert.deepEqual(few.actions, [{ kind: "add", label: "Add courses", term: "2026-autumn" }]);
  assert.equal(many.title, "1 semester has more than 30 ECTS");
  assert.equal(many.text, "Autumn 2028 has 40. Up to 35 is fine."); // January belongs to the autumn before it
  assert.equal(many.actions[0].kind, "moveCourse");
  assert.deepEqual(rows([off("2026-spring", 5)])[0].actions, []); // over: nothing to add
  assert.equal(rows([off("2026-autumn", 20), off("2027-spring", 17.5)], { locale: "da" })[0].text, "Efteråret 2026 har 20 og foråret 2027 har 17,5. 25 eller flere er fint.");
});

test("a course in the plan twice names both semesters, and takes the later one out", () => {
  const [r] = rows([issue("duplicate_course", "warning", { item_id: "d", related: ["c"], codes: ["02582", "02582"], fix_ops: [{ type: "remove", item_id: "d" }] })]);
  assert.equal(r.title, "02582 is in your plan twice");
  assert.equal(r.text, "It is in autumn 2026 and spring 2027. Computational Data Analysis counts once.");
  assert.deepEqual(labels(r), ["Remove from spring 2027"]);
});

test("recommended courses are one row per course, and go once they are taken", () => {
  const builds = [["02105", "02326"], ["02110"]].map((missing_any_of) => issue("recommended_prereq_missing", "info", { item_id: "b", codes: ["02561"], missing_any_of }));
  const [r, ...more] = rows(builds);
  assert.equal(more.length, 0);
  assert.equal(r.title, "02561 builds on two courses");
  assert.equal(r.text, "02105 or 02326, and 02110. Recommended, not required. Have you taken them?");
  assert.deepEqual(r.actions[0].groups, ["02105|02326", "02110"]);
  assert.equal(rows(builds, { taken: new Set([groupKey(["02105", "02326"])]) })[0].text, "02110. Recommended, not required. Have you taken it?");
  assert.deepEqual(rows(builds, { taken: new Set(r.actions[0].groups) }), []);
  assert.equal(groupsText([["02105"], ["02110"]], dictionaries.da.plan.client, "da"), "02105 og 02110");
});

test("every other check has words and a way on, in both languages; an unknown one too", () => {
  const some = [
    issue("point_lock_overlap", "error", { item_id: "a", related: ["b"], codes: ["02805", "02561"], fix_ops: [{ type: "remove", item_id: "b" }] }),
    issue("unknown_course", "error", { item_id: "a", codes: ["02805"] }),
    issue("not_offered", "warning", { item_id: "c", codes: ["02582"], term: "2026-autumn", offered_periods: ["spring"], fix_ops: [{ type: "update", item_id: "c", start_term: "2027-spring" }] }),
    issue("beng_not_allowed", "warning", { item_id: "a", codes: ["02805"] }),
    issue("bsc_elective_cap", "warning", { item_id: "a", codes: ["02805"], ects: 5, target: 10 }),
    issue("thesis_too_early", "warning", { term: "2028-spring", ects: 17.5, target: 15 }),
    issue("schedule_unknown", "info", { item_id: "a", codes: ["02805"], term: "2027-autumn" }),
    issue("ects_unknown", "info", { item_id: "a", codes: ["02805"] }),
    issue("something_new", "error", { item_id: "a", codes: ["02805"] }),
  ];
  for (const locale of ["en", "da"]) {
    const all = rows(some, { locale });
    assert.equal(all.length, some.length);
    for (const r of all) {
      assert.ok(r.title && r.text && r.actions.length, r.key);
      assert.doesNotMatch(JSON.stringify([r.title, r.text, r.short, labels(r)]), /[{}]\w|undefined|null/, r.key);
    }
    assert.equal(new Set(all.map((r) => r.key)).size, all.length);
  }
  const kinds = rows(some).map((r) => r.kind);
  assert.deepEqual(kinds, [...kinds].sort((a, b) => ["problem", "warning", "tip"].indexOf(a) - ["problem", "warning", "tip"].indexOf(b)));
  assert.equal(rows(some).find((r) => r.kind === "warning" && r.key.startsWith("not_offered")).text, "Computational Data Analysis only runs in spring.");
});

test("the courses of a semester that can move: its three weeks too, failed ones not", () => {
  const p = { ...plan, items: [item("a", "1", "2027-autumn"), item("b", "2", "2028-jan"), item("c", "3", "2027-autumn", "failed"), item("d", "4", "2028-spring")] };
  assert.deepEqual(movable(p, "2027-autumn").map((i) => i.code), ["1", "2"]);
});

test("no fix into a semester that is over or before the plan starts, whatever the server says", () => {
  const to = (start_term, p = plan) => labels(rows([{ ...clash, fix_ops: [{ type: "update", item_id: "b", start_term }] }], { p })[0]);
  assert.deepEqual(to("2026-spring"), ["Remove 02561"]); // over
  assert.deepEqual(to("2027-jan", { ...plan, start_term: "2027-spring" }), ["Remove 02561"]); // before the start
  assert.deepEqual(to("2027-spring", { ...plan, start_term: "2027-spring" }), ["Move 02561 to spring 2027", "Remove 02561"]);
  const needs = issue("mandatory_prereq_missing", "error", { item_id: "b", codes: ["02561"], term: "2027-autumn", missing_any_of: ["02105"], fix_ops: [{ type: "add", code: "02105", start_term: "2026-spring" }] });
  assert.deepEqual(labels(rows([needs])[0]), ["Remove 02561"]);
});

test("a finding keeps its key when another one goes, and no two have the same", () => {
  const unknown = issue("unknown_course", "error", { item_id: "c", codes: ["02582"], term: "2026-autumn" });
  const [alone] = rows([clash]);
  const both = rows([unknown, clash, clash]);
  assert.equal(both.filter((r) => r.key === alone.key).length, 1);
  assert.equal(new Set(both.map((r) => r.key)).size, 3);
});
