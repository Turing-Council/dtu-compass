// The filter column and the chips of /search (SRCH-02, SRCH-03, SRCH-05, SRCH-07).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { changed, chipsOf, chosen, clearChange, moreInUse, SLIDERS, sliderChange, sliderScale, sliderStops, stepText, sliderText, sliderValue, sortName, toggled, waysOut, WEEK } from "../lib/search-filters.ts";
import { stopOf } from "../lib/range.ts";
import { readState, searchHref, toQuery } from "../lib/search-params.ts";

const f = dictionaries.en.find;
const speech = {
  words: f.speech,
  tag: "en-GB",
  days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  periods: { autumn: "autumn", spring: "spring", jul: "July" },
  weekdays: { fri: "Friday" },
  light: 2.6,
  normal: 3.4,
  teacher: null,
};
const summer = { values: ["jul", "aug"], label: "July and August", count: null };
const groups = [
  { key: "period", title: "Term", more: false, options: [{ values: ["autumn"], label: "Autumn", count: null }, summer] },
  { key: "level", title: "Level", more: false, options: [{ values: ["MSc"], label: "Master (MSc)", count: 3 }] },
  { key: "line", title: "Study line", more: true, options: [] },
];
const labels = (state, more = {}) => chipsOf(state, groups, { ...speech, ...more }).map((c) => c.label);
const slider = (id) => SLIDERS.find((s) => s.id === id);

test("a choice with two values is all, some or not on, and a press makes it whole or takes it away", () => {
  assert.equal(chosen({}, "period", summer), "none");
  assert.equal(chosen({ period: ["jul"] }, "period", summer), "some");
  assert.equal(chosen({ period: ["aug", "jul"] }, "period", summer), "all");
  assert.deepEqual(toggled({ period: ["jul", "autumn"] }, "period", summer), { period: ["autumn", "jul", "aug"] });
  assert.deepEqual(toggled({ period: ["autumn", "jul", "aug"] }, "period", summer), { period: ["autumn"] });
  assert.deepEqual(toggled({ period: ["jul", "aug"], q: ["x"] }, "period", summer), { q: ["x"] });
});

test("a change goes back to the first page and a new filter goes last", () => {
  const next = changed({ q: ["x"], level: ["MSc"], cursor: ["abc"] }, { period: ["autumn"] });
  assert.deepEqual(Object.keys(next), ["q", "level", "period"]);
  assert.deepEqual(changed(next, { level: [] }), { q: ["x"], period: ["autumn"] });
});

test("the week has five days and three times; an evening is one slot code a term", () => {
  assert.deepEqual(WEEK.map((row) => row.length), [5, 5, 5]);
  const all = WEEK.flat().filter(Boolean).flatMap((c) => c.values);
  assert.equal(new Set(all).size, all.length); // no code stands in two cells
  for (const cell of WEEK.flat().filter(Boolean)) assert.ok(cell.values.some((v) => v[0] === "E") && cell.values.some((v) => v[0] === "F"));
});

test("a slider reads and writes the address, and an open end is not in it", () => {
  const grade = slider("grade");
  assert.deepEqual(sliderScale(grade), { min: -3, max: 12 });
  assert.deepEqual(sliderValue(grade, { avg_grade_min: ["7"] }), { min: 7, max: null });
  assert.deepEqual(sliderChange(grade, { min: null, max: 10 }), { avg_grade_min: [], avg_grade_max: ["10"] });
  assert.deepEqual(sliderChange(slider("workload"), { min: null, max: 2.6 }), { workload_max: ["2.6"] });
});

test("what a slider says beside its name", () => {
  const say = (id, min, max) => sliderText(slider(id), { min, max }, speech);
  assert.equal(say("workload", null, null), "Any");
  assert.equal(say("workload", null, 2.6), "Light");
  assert.equal(say("workload", null, 3.4), f.speech.lightToNormal);
  assert.equal(say("workload", null, 4), "Up to 4.0");
  assert.equal(say("grade", 7, 10), "7 to 10");
  assert.equal(say("grade", 7, null), "7 or more");
  assert.equal(say("grade", -3, 7), "−3 to 7");
  assert.equal(say("pass", 80, null), "80% or more");
  assert.equal(say("ects", 5, 5), "5");
});

test("no two stops of a slider say the same: workload stops at the top of Light and of Light to normal (SRCH-02)", () => {
  assert.deepEqual(sliderStops(slider("workload"), speech), [2.6, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 5]);
  for (const s of SLIDERS) {
    const said = sliderStops(s, speech).map((n) => stepText(s, n, speech));
    assert.equal(new Set(said).size, said.length, s.id);
  }
  assert.equal(sliderStops(slider("grade"), speech).length, 31); // every half grade has its own words
  assert.equal(sliderStops(slider("workload"), { ...speech, light: 0, normal: 0 }).length, 41); // without limits no number has a word
});

test("a workload from a link or a sentence stands at the stop with its words", () => {
  const stops = sliderStops(slider("workload"), speech);
  assert.deepEqual([null, 1, 2.6, 3, 3.4, 4.05, 5].map((n) => stops[stopOf(stops, n)]), [5, 2.6, 2.6, 3.4, 3.4, 4.1, 5]);
});

test("every chosen filter is one chip, in the order it was chosen", () => {
  assert.deepEqual(labels({ q: ["x"], level: ["MSc"], period: ["autumn"] }), ["Master (MSc)", "Autumn"]);
  assert.deepEqual(labels({ period: ["jul", "aug"] }), ["July and August"]);
  assert.deepEqual(labels({ period: ["jul"] }), ["July"]); // half of a joined choice, from an old link
  assert.equal(labels({ avg_grade_min: ["7"], avg_grade_max: ["10"] }).length, 1); // both ends are one chip
  assert.deepEqual(labels({ xday: ["fri"] }), ["Not on Friday"]); // an old link still says what it leaves out
});

test("a time of the week is one chip for both terms, and says the term when it is for one", () => {
  const monday = WEEK[0][0].values;
  assert.deepEqual(labels({ slot: monday }), ["Mon 8–12"]);
  const [autumn] = labels({ slot: [monday[0]] });
  assert.match(autumn, /^Mon 8–12.*autumn/);
  assert.deepEqual(changed({ slot: monday }, chipsOf({ slot: monday }, groups, speech)[0].off), {});
});

test("a teacher's name is said only when the course data confirms it", () => {
  const state = { teacher: ["12"], tname: ["Someone"] };
  assert.deepEqual(labels(state), [f.speech.oneTeacher]);
  assert.deepEqual(labels(state, { teacher: "Ada Example" }), ["Taught by Ada Example"]);
  assert.deepEqual(changed(state, chipsOf(state, groups, speech)[0].off), {});
});

test("Clear filters keeps the words, the order and the list of courses", () => {
  const state = readState({ q: "x", level: "MSc", ects_max: "10", teacher: "12", tname: "A", sort: "rating", order: "desc", like: "02105" });
  assert.equal(searchHref(changed(state, clearChange(state))), searchHref(readState({ q: "x", sort: "rating", order: "desc", like: "02105" })));
});

test("More filters is open when one of its filters is on", () => {
  assert.equal(moreInUse({ level: ["MSc"], workload_max: ["3"] }, groups), false);
  assert.equal(moreInUse({ line: ["a"] }, groups), true);
  assert.equal(moreInUse({ ects_max: ["5"] }, groups), true);
});

test("an order turned around has its own name; Best match has none", () => {
  const { names } = dictionaries.en.sorting;
  assert.equal(sortName("rating", false, names), "Best rated");
  assert.equal(sortName("rating", true, names), "Lowest rated");
  assert.equal(sortName("relevance", true, names), "Best match");
});

const three = ["a", "b", "c"].map((x) => ({ id: x, label: x.toUpperCase(), off: { [x]: [] } }));
const total = (table) => async (off) => table[Object.keys(off).sort().join("")] ?? 0;

test("ways out: one filter less first, the fewest courses first, at most three, none that gives nothing", async () => {
  const ways = await waysOut(three, total({ a: 9, b: 2, c: 0, ab: 12, ac: 9, bc: 5 }), f.speech);
  assert.deepEqual(ways.map((w) => [w.label, w.total]), [["Without B", 2], ["Without A", 9], ["Without B and C", 5]]);
});

test("ways out: two filters when one is not enough, then all of them; nothing at all gives no way", async () => {
  assert.deepEqual((await waysOut(three.slice(0, 2), total({ ab: 4 }), f.speech)).map((w) => w.label), [f.speech.withoutBoth]);
  assert.deepEqual((await waysOut(three, total({ abc: 4 }), f.speech)).map((w) => w.label), [f.speech.withoutAll]);
  assert.deepEqual(await waysOut(three, total({}), f.speech), []);
});

test("ways out: two chips of one filter keep what both leave", async () => {
  const seen = [];
  const chips = [{ id: "1", label: "Autumn", off: { period: ["spring"] } }, { id: "2", label: "Spring", off: { period: ["autumn"] } }];
  await waysOut(chips, async (off) => (seen.push(off), 0), f.speech);
  assert.deepEqual(seen.at(-1), { period: [] });
});

test("a chosen time: the chips, their ways out and the address name only what was chosen, never the times that are left out with it (SRCH-02, SRCH-05)", async () => {
  const state = readState({ slot: ["E4A", "F4A"], level: "MSc" });
  assert.equal(toQuery(state).exclude_slots.length, 20);
  const chips = chipsOf(state, groups, speech);
  assert.deepEqual(chips.map((c) => c.label), ["Tue 13–17", "Master (MSc)"]);
  const asked = [];
  const ways = await waysOut(chips, async (off) => (asked.push(toQuery(changed(state, off))), 3), f.speech);
  assert.deepEqual(ways.map((w) => w.label), ["Without Tue 13–17", "Without Master (MSc)"]);
  assert.deepEqual(asked.slice(0, 2).map((q) => [q.slots?.length, q.exclude_slots?.length]), [[undefined, undefined], [2, 20]]); // without the time nothing is left out
  assert.equal(searchHref(changed(state, ways[1].off)), "/search?slot=E4A&slot=F4A");
});
