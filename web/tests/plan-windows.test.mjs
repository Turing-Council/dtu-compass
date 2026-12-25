// What the planner's windows work out (PLAN-01, PLAN-02, PLAN-07, PLAN-08, PLAN-10, PLAN-13, SHR-01, ACC-01).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EN, makeI18n } from "../lib/i18n.ts";
import { latest } from "../lib/latest.ts";
import { addCoursesChange, canAddThesis, rowState, sortPicks, startStatus, thesisChange, weekSoFar } from "../lib/plan-add.ts";
import { calendarFileName, calendarPlan, calendarStart, calendarTerms, onlyShort } from "../lib/plan-calendar.ts";
import { aboutPlan, editChange, firstValues, formPlan, lengthOf, OTHER, proposedName, shortName, startFor, startTerms, valuesOf } from "../lib/plan-form.ts";
import { accountVersions, localVersions, stepText } from "../lib/plan-history.ts";
import { linkKey, linkNow, NOTHING_MORE, switchChoice } from "../lib/plan-share.ts";
import { cellTime, checkedWhen, freeText, onlyIn, planEcts, planSumText, whenText } from "../lib/plan-words.ts";
import { commit, COURSES_KEY, DELETED_KEY, forgetCourses, forgetDeleted, newLocal } from "../lib/plan.ts";

const en = EN.t.plan.windows;
const da = makeI18n("da").t.plan.windows;
const NOW = new Date("2026-12-24T12:00:00");
const item = (item_id, code, start_term, more = {}) => ({ item_id, code, start_term, status: "planned", ...more });
const course = (code, slots, more = {}) => ({ code, title: code, ects: 5, slots, periods: ["autumn"], weeks: 13, span: 1, ...more });
const plan = (items = [], more = {}) => ({ title: "My plan", programme: null, start_term: "2026-autumn", ects_target: 30, items, ...more });
const PROGRAMMES = [{ code: "msc-hcai", name: "Human-Centered Artificial Intelligence", intake_from: "2024-autumn" }];
const T = "2027-autumn";
const cells = (s) => s.free.map((c) => `${c.day}-${c.half}`);

test("a time inside a sentence", () => {
  assert.equal(cellTime({ day: 2, half: 0 }, "en"), "Wed 8–12");
  assert.equal(cellTime({ day: 2, half: 0 }, "da"), "ons 8–12");
  assert.equal(freeText(en, [{ day: 1, half: 2 }], "en"), "Tuesday evening is free");
  assert.equal(freeText(en, [{ day: 2, half: 1 }, { day: 2, half: 0 }], "en"), "Wednesday is free");
  assert.equal(freeText(en, [{ day: 1, half: 2 }, { day: 0, half: 0 }], "en"), "Monday morning and Tuesday evening are free");
  assert.equal(freeText(da, [{ day: 1, half: 2 }], "da"), "tirsdag aften er ledig");
  assert.equal(onlyIn(en, ["autumn"], "en"), "Autumn only");
  assert.equal(onlyIn(en, ["jan", "jun"], "en"), "January or June only");
  assert.equal(onlyIn(da, ["spring"], "da"), "Kun forår");
});

test("when something was changed", () => {
  const at = (t) => new Date(t).getTime();
  assert.equal(whenText(en, at("2026-12-24T09:05:00"), NOW.getTime(), "en"), "Today 09:05");
  assert.equal(whenText(en, at("2026-12-23T23:59:00"), NOW.getTime(), "en"), "Yesterday 23:59");
  assert.equal(whenText(en, at("2026-12-12T14:05:00"), NOW.getTime(), "en"), "12 Dec 14:05");
  assert.equal(whenText(en, at("2025-12-12T14:05:00"), NOW.getTime(), "en"), "12 Dec 2025 14:05");
  assert.equal(whenText(en, 0, NOW.getTime(), "en"), "");
});

test("when a plan was last checked, inside a sentence: the time only while it is recent (PLAN-05)", () => {
  const when = (t, s, locale) => checkedWhen(s, new Date(t).getTime(), NOW.getTime(), locale);
  assert.equal(when("2026-12-24T09:05:00", en, "en"), "today 09:05");
  assert.equal(when("2026-12-23T23:59:00", da, "da"), "i går 23:59");
  assert.equal(when("2026-12-12T14:05:00", en, "en"), "12 December");
  assert.equal(when("2025-12-12T14:05:00", da, "da"), "12. december 2025");
});

test("the ECTS of a plan: the thesis counts, a failed course does not, and an unknown one is not guessed", () => {
  const info = { A: course("A", []), B: course("B", [], { ects: 7.5 }) };
  const p = plan([item("1", "A", T), item("2", "B", T), item("3", "A", T, { status: "failed" })], { thesis: { start_term: T, ects: 30 } });
  assert.equal(planEcts(p, info), 42.5);
  assert.equal(planEcts(plan([item("1", "X", T)]), info), null);
  assert.equal(planSumText(en, p, info, true, "en"), "42.5 of 120 ECTS");
  assert.equal(planSumText(da, p, info, false, "da"), "42,5 ECTS");
});

test("history labels are read back in the reader's language", () => {
  assert.equal(stepText(en, "+ 02561 · Efterår 2027", "en"), "Added 02561 to autumn 2027");
  assert.equal(stepText(da, "+ 02561, 02562 · Autumn 2027", "da"), "Tilføjede 02561 og 02562 til efteråret 2027");
  assert.equal(stepText(en, "02561 → January 2028", "en"), "Moved 02561 to January 2028");
  assert.equal(stepText(en, "− 02561", "en"), "Removed 02561");
  assert.equal(stepText(en, "“New”", "en"), "Named the plan “New”");
  assert.equal(stepText(en, "ECTS 32.5", "en"), "Set 32.5 ECTS per semester");
  assert.equal(stepText(en, "Something else", "en"), "Something else");
});

test("versions: newest first, the one that is open marked, and who made it", () => {
  const p = commit(newLocal(plan(), "id", "Made", 1), (x) => ({ ...x, title: "B" }), "“B”", 2);
  assert.deepEqual(localVersions(en, p, "en").map((v) => [v.id, v.current]), [["1", true], ["0", false]]);
  const rows = accountVersions(en, [{ version: 3, actor_kind: "assistant", message_untrusted: " ", created_at: "x" }, null, { version: 2, actor_kind: "mcp", message_untrusted: "− 02561", created_at: "2026-12-24T12:00:00Z" }], 3, "en");
  assert.deepEqual(rows.map((r) => [r.text, r.by, r.current, r.at > 0]), [["Version 3", "assistant", true, false], ["Removed 02561", "agent", false, true]]);
  assert.deepEqual(accountVersions(en, undefined, 1, "en"), []);
});

test("SHR-01: both switches are off at first, and grades need the status", () => {
  assert.deepEqual(NOTHING_MORE, { status: false, grades: false });
  assert.deepEqual(switchChoice(NOTHING_MORE, "grades", true), { status: true, grades: true });
  assert.deepEqual(switchChoice({ status: true, grades: true }, "status", false), NOTHING_MORE);
  assert.deepEqual(switchChoice({ status: true, grades: true }, "grades", false), { status: true, grades: false });
});

test("SHR-01: a link made for another state of the plan, or other switches, is not shown", () => {
  const p = plan([item("1", "A", T, { status: "passed", grade: 12 })]);
  const made = { key: linkKey(p, NOTHING_MORE), url: "https://x/#v1a" };
  assert.equal(linkNow(made, p, NOTHING_MORE), made);
  assert.equal(linkNow(made, { ...p, title: "Other" }, NOTHING_MORE), null);
  assert.equal(linkNow(made, p, { status: true, grades: false }), null);
  // Without the switches the link says neither: a changed grade needs no new link, and the key holds no result.
  assert.equal(linkNow(made, plan([item("1", "A", T, { status: "failed", grade: 0 })]), NOTHING_MORE), made);
  assert.doesNotMatch(made.key, /passed|grade/);
});

test("only the last answer counts", () => {
  const ask = latest();
  const first = ask();
  const second = ask();
  assert.equal(first(), false);
  assert.equal(second(), true);
});

test("a deleted plan leaves no copy: an old one is emptied on opening", () => {
  const kept = new Map([[DELETED_KEY, "[1]"], ["other", "x"]]);
  const storage = { getItem: (k) => kept.get(k) ?? null, removeItem: (k) => kept.delete(k), setItem: (k, v) => kept.set(k, v) };
  forgetDeleted(storage);
  forgetDeleted(storage);
  assert.deepEqual([...kept.keys()], ["other"]);
});

test("the kept course facts name no course of a deleted plan (PLAN-01)", () => {
  const kept = new Map([[COURSES_KEY, JSON.stringify({ A: {}, B: {}, C: {} })]]);
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const left = commit(newLocal(plan([item("1", "A", T)]), "x", "l", 0), plan([item("2", "B", T)]), "l", 1);
  forgetCourses(storage, [left]);
  assert.deepEqual(Object.keys(JSON.parse(kept.get(COURSES_KEY))), ["A", "B"]); // A is in an earlier version
  forgetCourses(storage, []);
  assert.equal(kept.size, 0);
});

test("the calendar file holds one semester, without grades and without what is over", () => {
  const info = { A: course("A", ["E1A"]), Y: course("Y", ["E2A"], { span: 3, weeks: 26 }) };
  const p = plan([item("1", "A", T, { status: "passed", grade: 12 }), item("2", "Y", T, { status: "enrolled", grade: 7 }), item("3", "A", "2026-autumn")]);
  const sent = calendarPlan(p, info, T);
  assert.deepEqual(sent.items.map((i) => [i.code, i.start_term, i.span_periods, i.grade]), [["Y", T, 1, undefined]]);
  assert.equal(calendarFileName("my-plan.json", T), "my-plan-2027-autumn.ics");
  const terms = calendarTerms(p, info, new Date("2027-01-15"));
  assert.ok(terms.every((t) => /autumn|spring/.test(t)) && terms.includes(T));
  assert.equal(calendarStart(plan([item("2", "Y", T)]), info, ["2027-spring", T]), T);
  assert.equal(calendarStart(plan(), info, ["2027-spring", T]), "2027-spring");
  const january = plan([item("1", "A", "2028-jan")]);
  assert.deepEqual([onlyShort(january, info, T), onlyShort(january, info, "2028-spring"), onlyShort(p, info, T)], [true, false, false]);
});

test("the plan form proposes a name, a start and a length", () => {
  assert.equal(shortName("Human-Centered Artificial Intelligence"), "HCAI");
  assert.equal(shortName("Bioinformatics"), "Bioinformatics");
  assert.equal(proposedName(en, PROGRAMMES, "msc-hcai"), "My HCAI plan");
  assert.equal(proposedName(en, PROGRAMMES, null), "My plan");
  assert.equal(startTerms(PROGRAMMES, "msc-hcai", NOW)[0], "2024-autumn");
  assert.ok(startTerms(PROGRAMMES, OTHER, NOW, "2019-spring").includes("2019-spring"));
  const terms = startTerms(PROGRAMMES, "msc-hcai", NOW);
  assert.ok(terms.includes(startFor(terms, "2020-spring", NOW)));
  const first = firstValues(NOW);
  assert.equal(lengthOf(first), null);
  assert.deepEqual(lengthOf({ ...first, programme: "msc-hcai", start: "2026-autumn" }), { terms: ["2026-autumn", "2027-spring", "2027-autumn", "2028-spring"], ects: 120, msc: true });
  assert.equal(lengthOf({ ...first, programme: OTHER, semesters: 1 }).ects, 30);
});

test("a new plan is empty, and an exchange shows as many semesters as it has", () => {
  const v = { ...firstValues(NOW), start: "2026-autumn" };
  const made = formPlan(en, PROGRAMMES, { ...v, programme: OTHER, semesters: 2, title: "  " });
  assert.deepEqual([made.plan.title, made.plan.programme, made.plan.items, made.until], ["My exchange at DTU", null, [], "2027-jun"]);
  assert.equal(formPlan(en, PROGRAMMES, { ...v, programme: "msc-hcai", title: " Mine " }).plan.title, "Mine");
});

test("editing: nothing new is no change, and a programme we have no rules for stays", () => {
  const p = plan([item("1", "A", T)], { programme: "bsc-x" });
  const v = valuesOf(p, PROGRAMMES);
  assert.equal(v.programme, OTHER);
  assert.equal(editChange(en, PROGRAMMES, p, { ...v, title: " " }), null);
  assert.equal(editChange(en, PROGRAMMES, p, { ...v, title: "New" }).label, "Named the plan “New”");
  assert.equal(editChange(en, PROGRAMMES, p, { ...v, target: 32.5 }).label, "Set 32.5 ECTS per semester");
  const next = editChange(en, PROGRAMMES, p, { ...v, title: "New", target: 32.5 }).edit(p);
  assert.deepEqual([next.title, next.programme, next.ects_target, next.items], ["New", "bsc-x", 32.5, p.items]);
});

test("a row says what the course would do to the week", () => {
  const info = { A: course("A", ["E3A"]) };
  const p = plan([item("1", "A", T)]);
  const state = (c, picked = []) => rowState(p, info, picked, c, T);
  assert.deepEqual(state(course("A", ["E3A"])), { kind: "out", why: "in-plan", term: T });
  assert.deepEqual(state(course("S", ["F1A"], { periods: ["spring"] })), { kind: "out", why: "period", periods: ["spring"] });
  const clash = state(course("B", ["E3A"]));
  assert.deepEqual([clash.kind, clash.other], ["clash", "A"]);
  const free = course("C", ["E1A"]);
  assert.equal(state(free).kind, "fits");
  assert.equal(state(course("D", ["E1A"]), [free]).other, "C"); // also with one that is only ticked
  assert.deepEqual(state({ ...free, missing: ["01001", "01002"] }), { kind: "builds", on: ["01001", "01002"] });
  assert.equal(state(course("N", [])).kind, "none");
});

test("the week so far counts the ticked courses and finds what is taken twice", () => {
  const info = { A: course("A", ["E3A"]) };
  const p = plan([item("1", "A", T)]);
  const none = weekSoFar(p, info, [], T);
  assert.deepEqual([none.ects, none.twice, none.clashes, none.free], [5, null, 0, []]);
  const one = weekSoFar(p, info, [course("C", ["E1A"])], T);
  assert.equal(one.ects, 10);
  assert.ok(cells(one).length > 0 && one.twice === null);
  const two = weekSoFar(p, info, [course("B", ["E3A"])], T);
  assert.equal(two.clashes, 1);
  assert.equal(two.at(two.twice.day, two.twice.half).kind, "clash");
});

test("ticked courses are one step; one that is there already is not added twice", () => {
  const p = plan([item("1", "A", T)]);
  const change = addCoursesChange(["A", "B", "C"], T, "planned", "en");
  assert.deepEqual(change.edit(p).items.map((i) => i.code), ["A", "B", "C"]);
  assert.equal(new Set(change.edit(p).items.map((i) => i.item_id)).size, 3);
  assert.equal(change.label, "+ A, B, C · Autumn 2027");
  assert.equal(startStatus("2026-spring", NOW), "passed");
  assert.equal(startStatus(T, NOW), "planned");
});

test("PLAN-13: the thesis goes in an autumn or spring of a plan that has none", () => {
  assert.equal(canAddThesis(plan(), T, true), true);
  assert.equal(canAddThesis(plan(), "2028-jan", true), false);
  assert.equal(canAddThesis(plan([], { programme: "bsc-x" }), T, false), false);
  const p = thesisChange(en, { start_term: T, ects: 32.5 }).edit(plan());
  assert.deepEqual(p.thesis, { start_term: T, ects: 32.5 });
  assert.equal(canAddThesis(p, T, true), false);
});

test("saved courses that fit come first", () => {
  const kinds = { a: "out", b: "clash", c: "fits", d: "builds", e: "none" };
  assert.deepEqual(sortPicks(["a", "b", "c", "d", "e"], (x) => ({ kind: kinds[x] })), ["c", "e", "d", "b", "a"]);
});

test("a plan says its programme and its start, in the past or still to come", () => {
  const words = EN.t.plan.client;
  const now = new Date(2026, 11, 14);
  const about = (plan) => aboutPlan(words, [{ code: "msc-x", name: "Business Analytics" }], plan, now, "en");
  assert.equal(about({ programme: "msc-x", start_term: "2026-autumn" }), "MSc in Business Analytics, started autumn 2026");
  assert.equal(about({ programme: "msc-x", start_term: "2027-autumn" }), "MSc in Business Analytics, starts autumn 2027");
  assert.equal(about({ programme: null, start_term: "2027-spring" }), "Starts spring 2027");
});
