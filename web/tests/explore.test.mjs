// Explore (I-4): the intent box's chips in the URL state, the one-line "why", the basket and the compare tray.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyIntent, basketCodes, holds, keepChips, whyLine, withBasket, withBasketCode } from "../lib/explore.ts";
import { addCompare, readTray } from "../lib/compare.ts";
import { addCourse, emptyStore, current, nextOfferedTerm } from "../lib/plan.ts";
import { activeFilters, readState, searchHref, toQuery, urlKey } from "../lib/search-params.ts";

const chip = (field, value, text = field) => ({ field, value, text });

test("chips become URL filters and the topic becomes q", () => {
  const { state, fromText } = applyIntent({}, [], { query: "machine learning", chips: [chip("workload_max", "3"), chip("periods", "autumn"), chip("exclude_days", "fri")] });
  assert.deepEqual(state, { workload_max: ["3"], period: ["autumn"], xday: ["fri"], q: ["machine learning"] });
  assert.deepEqual(fromText, [["workload_max", "3"], ["period", "autumn"], ["xday", "fri"]]);
});

test("reading the box again replaces what the old text set, never what the student set by hand", () => {
  const first = applyIntent({ level: ["MSc"] }, [], { query: "ml", chips: [chip("periods", "autumn"), chip("levels", "MSc")] });
  assert.deepEqual(first.fromText, [["period", "autumn"]]); // MSc was already there: the text didn't add it
  const second = applyIntent({ ...first.state, cursor: ["x"] }, first.fromText, { query: null, chips: [chip("periods", "spring")] });
  assert.deepEqual(second.state, { level: ["MSc"], period: ["spring"] });
});

test("a sentence holds as long as all it set is on: a chip taken away, Clear filters or Back ends it (SRCH-07)", () => {
  const { state, said } = applyIntent({ level: ["MSc"] }, [], { query: "ml", chips: [chip("workload_max", "3"), chip("levels", "MSc"), chip("min_votes", "10")] });
  assert.deepEqual(said, [["workload_max", "3"], ["level", "MSc"]]); // also what was on already; not what the page has no filter for
  assert.equal(holds(state, said), true);
  assert.equal(holds({ ...state, period: ["autumn"] }, said), true); // a filter by hand on top
  assert.equal(holds({ q: ["ml"], level: ["MSc"] }, said), false);
  assert.equal(holds({ ...state, workload_max: ["4"] }, said), false);
  // Two numbers for one filter: the last one is what the sentence set.
  assert.deepEqual(applyIntent({}, [], { query: null, chips: [chip("workload_max", "3"), chip("workload_max", "2")] }).said, [["workload_max", "2"]]);
});

test("a chip turned off, or without a filter on the page, goes back to plain words", () => {
  const read = { query: "machine learning", chips: [chip("periods", "spring", "in spring"), chip("exclude_days", "fri", "no Fridays")] };
  assert.deepEqual(keepChips(read, []), read);
  assert.deepEqual(keepChips(read, ["exclude_days:fri"]), { query: "machine learning no Fridays", chips: [read.chips[0]] });
  assert.deepEqual(keepChips({ query: null, chips: [chip("min_votes", "10", "ten answers")] }, []), { query: "ten answers", chips: [] });
  assert.deepEqual(keepChips({ query: null, chips: [] }, []), { query: null, chips: [] });
});

test("an empty box clears the text's chips and q; unknown chip fields are skipped", () => {
  assert.deepEqual(applyIntent({ q: ["x"], period: ["jan"] }, [["period", "jan"]], { query: null, chips: [] }).state, {});
  assert.deepEqual(applyIntent({}, [], { query: "a", chips: [chip("min_votes", "10")] }).state, { q: ["a"] });
  assert.equal(urlKey("languages"), "lang");
  assert.equal(urlKey("rating_min"), "rating_min");
  assert.equal(urlKey("study_lines"), "line");
  assert.equal(urlKey("teacher_id"), null);
});

const W = {
  fits: (t) => `fits ${t}`,
  prereqs: "prerequisites met",
  line: (l) => `in ${l}`,
  rated: (v) => `rated ${v}/5`,
  light: (v) => `workload ${v}/5`,
  n: (n) => `n = ${n} responses`,
  like: (w) => `like ${w}`,
  words: "your words",
};
const fmt = { num: (v) => v.toFixed(1), count: String, term: (t) => t.toUpperCase(), line: (c) => `line ${c}`, course: (c) => c };

test("the why line says each reason once, rating and workload each with their own n (UX-05)", () => {
  const line = whyLine(
    [
      { kind: "well_rated", value: 4.56, votes: 54 },
      { kind: "light_workload", value: 2.1, votes: 50 },
    ],
    W,
    fmt,
  );
  assert.equal(line, "Rated 4.6/5 (n = 54 responses) · workload 2.1/5 (n = 50 responses)");
  assert.equal(whyLine([{ kind: "fits_terms", terms: ["2027-autumn"] }, { kind: "prereqs_met" }], W, fmt), "Fits 2027-AUTUMN · prerequisites met");
  assert.equal(whyLine([{ kind: "similar_to", similar_to: null }], W, fmt), "Like your words");
  assert.equal(whyLine([{ kind: "well_rated", value: null, votes: 3 }], W, fmt), ""); // nothing to show: no n either
  assert.equal(whyLine([], W, fmt), "");
});

test("like and not are course codes in the URL; add is the old /discover?add", () => {
  const s = readState({ like: ["02105", "bad code!"], add: "01017", not: "x1" });
  assert.deepEqual(s, { like: ["02105", "01017"], not: ["X1"] });
  assert.equal(toQuery(s).like, undefined); // never sent to search_courses
  assert.deepEqual(activeFilters(s), [["like", "02105"], ["like", "01017"], ["not", "X1"]]);
  assert.equal(searchHref(s), "/search?like=02105&like=01017&not=X1");
  assert.deepEqual(readState({ rating_min: "4", workload_max: "-1" }), { rating_min: ["4"] });
});

test("the basket keeps /discover's stored shape and its other fields", () => {
  const raw = JSON.stringify({ basket: [{ code: "02105", title: "Algorithms" }], interests: "ml" });
  assert.deepEqual(basketCodes(raw), ["02105"]);
  const next = withBasketCode(raw, "01017");
  assert.deepEqual(JSON.parse(next), { basket: [{ code: "02105", title: "Algorithms" }, { code: "01017", title: null }], interests: "ml" });
  assert.equal(withBasketCode(raw, "02105"), null);
  assert.deepEqual(basketCodes("not json"), []);
  assert.deepEqual(basketCodes(withBasketCode("not json", "02105")), ["02105"]);
});

test("the compare tray holds at most four valid codes", () => {
  let codes = [];
  for (const c of ["A1", "A2", "A1", "A3", "A4"]) codes = addCompare(codes, c).codes;
  assert.deepEqual(codes, ["A1", "A2", "A3", "A4"]);
  assert.equal(addCompare(codes, "A5").full, true);
  assert.deepEqual(readTray('["A1","a2","A1",3]'), ["A1"]);
  assert.deepEqual(readTray("{"), []);
});

test("one-tap + Plan: the next term the course runs, into the active plan or a new one", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  assert.equal(nextOfferedTerm(["autumn"], now), "2027-autumn");
  assert.equal(nextOfferedTerm(["spring", "jan"], now), "2027-spring");
  assert.equal(nextOfferedTerm([], now), "2027-spring");
  const fresh = { id: "p1", title: "My plan", label: "Created" };
  const a = addCourse(emptyStore(), null, "02105", "2027-autumn", "+ 02105", fresh, 1);
  assert.equal(a.created, true);
  assert.equal(a.store.active, "p1");
  assert.deepEqual(current(a.store.plans[0]).items.map((i) => [i.code, i.start_term, i.status]), [["02105", "2027-autumn", "planned"]]);
  const b = addCourse(a.store, "p1", "01017", "2027-spring", "+ 01017", { ...fresh, id: "p2" }, 2);
  assert.equal(b.created, false);
  assert.equal(b.store.plans.length, 1);
  assert.equal(current(b.store.plans[0]).items.length, 2);
});

test("withBasket writes exactly these courses and keeps known titles and other fields", () => {
  const raw = JSON.stringify({ basket: [{ code: "02105", title: "Algorithms" }, { code: "01005", title: "Maths" }], interests: "x" });
  assert.deepEqual(JSON.parse(withBasket(raw, ["02403", "02105"])), { basket: [{ code: "02403", title: null }, { code: "02105", title: "Algorithms" }], interests: "x" });
  assert.deepEqual(JSON.parse(withBasket("{broken", [])), { basket: [] });
  assert.deepEqual(basketCodes(withBasket(null, ["02105"])), ["02105"]);
});
