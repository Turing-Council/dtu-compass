// How it's calculated (ADM-01): which formulas a section shows, the table of limits and the example numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DATASET } from "../e2e/fixtures.ts";
import { dictionaries } from "../lib/i18n.ts";
import { examples, formulasOf, limitRows } from "../lib/methodology.ts";

const limits = DATASET.metric_limits;
const en = dictionaries.en.info.methodology;
const da = dictionaries.da.info.methodology;

test("a formula is words and a last line, in the section its id names; what the text says already is left out", () => {
  const [average] = formulasOf(DATASET.formulas, "grades", "en");
  assert.equal(average.name, "Average grade");
  assert.equal(average.formula, "Σ(grade × students) ÷ students with a grade");
  assert.ok(!average.text.includes("÷"));
  assert.equal(formulasOf(DATASET.formulas, "best-value", "da").length, 1);
  assert.deepEqual(formulasOf(DATASET.formulas, "levels", "en"), []);
  assert.ok(!formulasOf(DATASET.formulas, "grades", "en").some((f) => f.id === "grades.pooling"));
  assert.ok(formulasOf(DATASET.formulas, "hidden", "en").every((f) => f.formula === undefined));
});

test("the table follows the published limits, in the language's own numbers", () => {
  assert.deepEqual(limitRows(limits, en.table, "en-GB"), [
    ["Average grade", "Up to 6.9", "8.3", "From 9.3"],
    ["Pass rate", "Up to 85%", "94%", "From 98%"],
    ["Rating, 1 to 5", "Up to 3.5", "3.9", "From 4.2"],
    ["Workload, 1 to 5", "Light, up to 3.1", "3.4", "Heavy, from 3.7"],
  ]);
  assert.deepEqual(limitRows(limits, da.table, "da-DK")[1], ["Beståelsesprocent", "Op til 85\u00a0%", "94\u00a0%", "Fra 98\u00a0%"]);
});

const course = (over = {}) => ({
  code: "00000",
  stats: {
    grade: { state: "ok", students: 1200, avg_grade: 5.25, pass_pct: 74.2, fail_pct: 20 },
    evaluations: { rating: { votes: 900, average: 3.77 }, workload: { votes: 300, average: 3.83 } },
    votes: 300,
    students_per_term: 545,
    history: [{ grade_counts: { 12: 250, "02": 750 } }, { grade_counts: { 7: 0 } }, { grade_counts: null }],
    ...over,
  },
});

test("the example is the course's own numbers, with the word the site shows", () => {
  // (250 × 12 + 750 × 2) ÷ 1000 = 4.5, not 5.25: the division is only shown when it gives the average.
  assert.equal(examples(course(), limits, en.example, "en-GB")["grades.average"], "00000: 5.25, shown as 5.3, which is Low");
  const adds = course({ history: [{ grade_counts: { 12: 325, "02": 675 } }] });
  assert.deepEqual(examples(adds, limits, en.example, "en-GB"), {
    "grades.average": "00000: 5,250 ÷ 1,000 = 5.25, shown as 5.3, which is Low",
    "grades.rates": "00000: 74% of 1,200 sign-ups passed, which is Low",
    "evaluations.rating": "00000: 3.77, shown as 3.8, which is Normal",
    "workload.average": "00000: 3.83, shown as 3.8, which is Heavy",
    "students.per_term": "00000: 545 students per term",
  });
  assert.equal(examples(adds, limits, da.example, "da-DK")["grades.average"], "00000: 5.250 ÷ 1.000 = 5,25, vist som 5,3, og det er Lav");
});

test("no course, no number, no example; a small sample gets no word", () => {
  assert.deepEqual(examples(null, limits, en.example, "en-GB"), {});
  const few = course({ grade: { state: "ok", students: 12, avg_grade: null, pass_pct: 80, fail_pct: 20 }, students_per_term: null });
  const out = examples(few, limits, en.example, "en-GB");
  assert.equal(out["grades.average"], undefined);
  assert.equal(out["students.per_term"], undefined);
  assert.equal(out["grades.rates"], "00000: 80% of 12 sign-ups passed");
});
