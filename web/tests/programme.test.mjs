// Programme ring and requirements panel logic (PLAN-13, ADR-014): rule badges built from fields, chip states, folding and
// filtering, the ring's aria summary and geometry, and the category-colour tokens. Run: `pnpm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { EN, makeI18n } from "../lib/i18n.ts";
import { arcPath, codeStatus, curriculumCodes, filterCodes, FOLD_AFTER, groupRule, httpsUrl, intakeName, intakeOf, intakeTerms, itemCategories, metCount, partState, pickProgramme, ringArcs, ringCategories, ringSummary, say } from "../lib/programme.ts";

const en = EN.t.plan.client;
const da = makeI18n("da").t.plan.client;

const g = (over = {}) => ({ id: "g", label: "G", codes: ["00001", "00002", "00003"], min_ects: null, max_ects: null, min_courses: null, planned_ects: 0, passed_ects: 0, courses: [], met: false, ...over });
const cat = (groups, over = {}) => ({ kind: "programme", required_ects: 50, planned_ects: 0, passed_ects: 0, groups, ...over });
const text = (c, grp, s = en, locale = "en") => Object.values(groupRule(c, grp, s, locale));

test("rule badge: one of / required / choose N of M", () => {
  assert.deepEqual(text(cat([]), g({ min_courses: 1, courses: ["00001"] })), ["Mandatory: one of", "1 of 1 planned"]);
  assert.equal(text(cat([]), g({ min_courses: 1, codes: ["00001"] }))[0], "Mandatory");
  assert.deepEqual(text(cat([]), g({ min_courses: 2, courses: ["00001"] })), ["Choose 2 of 3", "1 of 2 planned"]);
});

test("rule badge: ECTS rules", () => {
  assert.deepEqual(text(cat([]), g({ min_ects: 5, max_ects: 5, planned_ects: 5 })), ["Choose 5 ECTS", "5 of 5 ECTS"]);
  assert.equal(text(cat([]), g({ min_ects: 5, max_ects: 10 }))[0], "Choose 5–10 ECTS");
  assert.equal(text(cat([]), g({ min_ects: 5 }))[0], "At least 5 ECTS");
  assert.equal(text(cat([]), g({ max_ects: 5 }))[0], "Up to 5 ECTS");
});

// CSE's programme block: core is "choose 2" (no ECTS in the fields), innovation is 5 ECTS, the rest list has no minimum.
const cseCat = (corePlanned, rest) =>
  cat([g({ id: "core", min_courses: 2, planned_ects: corePlanned }), g({ id: "inno", min_ects: 5, max_ects: 5, planned_ects: 5 }), rest]);

test("rule badge: no minimum fills what the other groups claim, planned ECTS included", () => {
  const rest = g({ id: "rest", planned_ects: 7.5 });
  assert.deepEqual(text(cseCat(0, rest), rest), ["Fill the remaining 45 ECTS", "7.5 of 45 ECTS"]); // core not planned yet
  assert.deepEqual(text(cseCat(10, rest), rest), ["Fill the remaining 35 ECTS", "7.5 of 35 ECTS"]); // 2 core courses of 5 ECTS
});

test("rule badge: a group's claim is capped at its maximum", () => {
  const rest = g({ id: "rest" });
  const capped = cat([g({ id: "x", min_ects: 5, max_ects: 5, planned_ects: 20 }), rest]);
  assert.equal(text(capped, rest)[0], "Fill the remaining 45 ECTS");
});

test("rule badge: nothing left reads as everything else, never 0 ECTS", () => {
  const rest = g({ id: "rest", planned_ects: 5 });
  const full = cat([g({ id: "a", min_ects: 50, max_ects: 60 }), rest]);
  assert.deepEqual(text(full, rest), ["Everything else in this block", "5 ECTS planned"]);
  assert.equal(text(full, rest, da, "da")[0], "Alt det øvrige i denne blok");
});

test("rule badge text comes from the fields, in Danish too", () => {
  assert.equal(text(cat([]), g({ min_courses: 2 }), da, "da")[0], "Vælg 2 af 3");
  assert.equal(text(cat([]), g({ min_ects: 5, max_ects: 5 }), da, "da")[1], "0 af 5 ECTS");
  assert.equal(text(cat([]), g({ min_ects: 7.5, max_ects: 7.5 }), da, "da")[0], "Vælg 7,5 ECTS");
});

test("every key the helpers use exists in English and Danish", () => {
  const keys = Object.keys(en).filter((k) => k.startsWith("prog_"));
  assert.ok(keys.length > 30);
  assert.deepEqual(Object.keys(da).filter((k) => k.startsWith("prog_")).sort(), keys.sort());
  for (const k of ["prog_key", "prog_ruleRest", "prog_progPlanned", "prog_matches", "prog_ruleRequired", "prog_ruleOneOf", "prog_ruleChoose", "prog_ruleChooseEcts", "prog_ruleRangeEcts", "prog_ruleAtLeastEcts", "prog_ruleUpTo", "prog_ruleFill", "prog_progCourses", "prog_progEcts"]) assert.ok(en[k], k);
});

test("filter by code or title (lists over FOLD_AFTER fold away)", () => {
  assert.equal(FOLD_AFTER, 8);
  const codes = Array.from({ length: 9 }, (_, i) => `0000${i + 1}`);
  const titles = { "00003": "Algorithms and Data", "00004": "Databases" };
  assert.deepEqual(filterCodes(codes, "", titles), codes);
  assert.deepEqual(filterCodes(codes, "  00005 ", titles), ["00005"]);
  assert.deepEqual(filterCodes(codes, "DATA", titles), ["00003", "00004"]);
  assert.deepEqual(filterCodes(codes, "nothing", titles), []);
});

const req = {
  programme: "msc-x",
  programme_name: "MSc X",
  intake: "2025-autumn",
  total_ects: 120,
  source_url: "https://example.dk/",
  spec_url: "https://example.dk/spec",
  categories: [
    cat([], { kind: "foundation", required_ects: 10, planned_ects: 10, passed_ects: 10 }),
    cat([], { kind: "elective", required_ects: 30, planned_ects: 12.5, passed_ects: 0 }),
    cat([], { kind: "programme", required_ects: 50, planned_ects: 30, passed_ects: 10 }),
    cat([], { kind: "thesis", required_ects: 30, planned_ects: 0, passed_ects: 0 }),
  ],
  item_category: [],
  not_counted: [],
  notes_untrusted: [],
};

test("ring summary: the sum first, then each part in the order of the ring", () => {
  assert.deepEqual(ringCategories(req).map((c) => c.kind), ["programme", "foundation", "elective", "thesis"]);
  const of = (over = {}) => ({ rules: req, planned: 52.5, passed: 20, total: 120, ...over });
  assert.equal(
    ringSummary(en, of(), "en"),
    "52.5 of 120 ECTS planned, 20 passed. Programme-specific: 30 of 50. Polytechnical foundation: 10 of 10. Electives: 12.5 of 30. Thesis: 0 of 30.",
  );
  assert.equal(ringSummary(da, of({ rules: null }), "da"), "52,5 af 120 ECTS planlagt, 20 bestået.");
  assert.equal(ringSummary(en, of({ rules: null, status: false }), "en"), "52.5 of 120 ECTS planned."); // a shared plan that does not say it
  assert.equal(ringSummary(en, of({ rules: null, total: null }), "en"), "52.5 ECTS planned.");
});

test("how far a part is, in words", () => {
  const state = (over, status) => partState(en, cat([], { required_ects: 30, ...over }), "en", status);
  assert.equal(state({ planned_ects: 30, passed_ects: 30 }), "All passed");
  assert.equal(state({ planned_ects: 30, passed_ects: 30 }, false), "All planned");
  assert.equal(state({ planned_ects: 35, passed_ects: 10 }), "All planned");
  assert.equal(state({ planned_ects: 12.5 }), "12.5 of 30 planned");
  assert.equal(state({}), "30 ECTS left");
  assert.equal(state({ kind: "elective" }), "30 ECTS left, free choice");
});

test("ring arcs: sized by required ECTS, separated, passed within planned within the segment", () => {
  const gap = 2.5;
  const arcs = ringArcs(ringCategories(req), gap);
  assert.equal(arcs.length, 4);
  assert.ok(Math.abs(arcs[0].end - arcs[0].start - (360 * 50) / 120 + gap) < 1e-9);
  for (const [i, a] of arcs.entries()) {
    assert.ok(a.start <= a.passedEnd && a.passedEnd <= a.plannedEnd && a.plannedEnd <= a.end + 1e-9);
    if (i > 0) assert.ok(Math.abs(a.start - arcs[i - 1].end - gap) < 1e-9, "neighbours are one gap apart");
  }
  assert.equal(arcs[3].plannedEnd, arcs[3].start); // thesis: nothing planned
  assert.equal(arcs[1].plannedEnd, arcs[1].end); // foundation: full
  const over = ringArcs([cat([], { required_ects: 10, planned_ects: 99, passed_ects: 99 })], 0);
  assert.equal(over[0].plannedEnd, over[0].end); // clamped
});

test("arc path: starts at 12 o'clock and flags large arcs", () => {
  assert.match(arcPath(100, 100, 50, 0, 90), /^M 100\.00 50\.00 A 50 50 0 0 1 150\.00 100\.00$/);
  assert.match(arcPath(100, 100, 50, 0, 270), / 0 1 1 /);
});

test("only https links are linked", () => {
  assert.equal(httpsUrl("https://student.dtu.dk/x"), "https://student.dtu.dk/x");
  assert.equal(httpsUrl("javascript:alert(1)"), null);
  assert.equal(httpsUrl("http://x.dk"), null);
});

// Colour tokens: passed (solid) and planned (the tint under stripes) must read apart, and the tokens stay in a few places.
const css = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("category tokens: four different colours, and each differs from its tint (the card) in both themes", () => {
  const pair = (name) => css.match(new RegExp(`--${name}:\\s*light-dark\\(\\s*(#[0-9a-f]{6})\\s*,\\s*(#[0-9a-f]{6})\\s*\\)`))?.slice(1);
  const card = pair("card");
  const solids = ["programme", "foundation", "elective", "thesis"].map((kind) => {
    const solid = pair(`cat-${kind}`);
    assert.ok(solid, `--cat-${kind}`);
    assert.match(css, new RegExp(`--cat-${kind}-tint:\\s*var\\(--card\\);`));
    for (const i of [0, 1]) assert.ok(ratio(solid[i], card[i]) >= 3, `${kind} ${solid[i]} vs card: ${ratio(solid[i], card[i]).toFixed(2)}`);
    return solid;
  });
  for (const i of [0, 1]) assert.equal(new Set(solids.map((s) => s[i])).size, 4);
});

// DESIGN.md / ADR-014: the category colours stand for a part of the degree and nothing else: the parts take them from part-colours.ts, key.tsx and week-grid.tsx.
test("--cat- tokens are used only in the requirements panel, the token files and this test", () => {
  const root = new URL("../", import.meta.url);
  const allowed = ["app/tokens.css", "app/(site)/plan/requirements.tsx", "tests/programme.test.mjs"];
  const found = [];
  const walk = (dir) => {
    for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
      if (["node_modules", ".next", "e2e", "test-results"].includes(e.name)) continue;
      const rel = dir + e.name;
      if (e.isDirectory()) walk(rel + "/");
      else if (/\.(tsx?|css|mjs)$/.test(e.name) && readFileSync(new URL(rel, root), "utf8").includes("--cat-")) found.push(rel);
    }
  };
  walk("");
  assert.deepEqual(found.sort(), allowed.sort());
});

// --- the planner's picker, status, tags and issue wording (PLAN-13) ---------------------------------------------------

const CSE = { code: "msc-cse", name: "Computer Science and Engineering", intake_from: "2024-autumn" };

test("intakes: September and February from the first covered one to the last start option (five terms from today)", () => {
  const dec = new Date(2026, 11, 14); // the coming term is spring 2027
  assert.deepEqual(intakeTerms("2024-autumn", dec), ["2024-autumn", "2025-spring", "2025-autumn", "2026-spring", "2026-autumn", "2027-spring", "2027-autumn", "2028-spring", "2028-autumn", "2029-spring"]);
  assert.ok(intakeTerms("2024-autumn", new Date(2026, 5, 1)).includes("2028-spring")); // June: autumn 2026 is the coming term
  assert.deepEqual(intakeTerms("2030-autumn", dec), ["2030-autumn"]); // a programme not started yet still lists its first intake
  assert.equal(intakeName(en, "2025-autumn"), "September 2025");
  assert.equal(intakeName(en, "2026-spring"), "February 2026");
  assert.equal(intakeName(da, "2026-spring"), "Februar 2026");
});

test("the intake of a first term follows the semester rule: autumn or January is a September, spring to August a February", () => {
  assert.deepEqual(["2025-autumn", "2026-jan", "2026-spring", "2026-jun", "2026-jul", "2026-aug"].map(intakeOf), ["2025-autumn", "2025-autumn", "2026-spring", "2026-spring", "2026-spring", "2026-spring"]);
});

test("picking a programme takes the first term's intake when valid, else the coming one; none leaves the term alone", () => {
  const now = new Date(2026, 11, 14);
  assert.deepEqual(pickProgramme([CSE], "msc-cse", "2025-autumn", now), { programme: "msc-cse", start_term: "2025-autumn" });
  assert.deepEqual(pickProgramme([CSE], "msc-cse", "2027-autumn", now), { programme: "msc-cse", start_term: "2027-autumn" }); // a September 2027 start is a choice
  assert.deepEqual(pickProgramme([CSE], "msc-cse", "2026-jan", now), { programme: "msc-cse", start_term: "2025-autumn" }); // January belongs to the September before
  assert.deepEqual(pickProgramme([CSE], "msc-cse", "2023-autumn", now), { programme: "msc-cse", start_term: "2027-spring" }); // before the first covered intake
  assert.deepEqual(pickProgramme([CSE], "", "2025-autumn", now), { programme: null, start_term: "2025-autumn" });
  assert.deepEqual(pickProgramme([CSE], "unknown", "2025-autumn", now), { programme: null, start_term: "2025-autumn" });
});

test("course status: passed if any copy passed, else planned; a failed course can be planned again", () => {
  const items = [
    { item_id: "a", code: "02105", status: "planned" },
    { item_id: "b", code: "02105", status: "passed" },
    { item_id: "c", code: "02105", status: "enrolled" },
    { item_id: "d", code: "01001", status: "enrolled" },
    { item_id: "e", code: "01002", status: "failed" },
    { item_id: "f", code: "01003", status: "passed" },
  ];
  assert.deepEqual(codeStatus(items), { "02105": "passed", "01001": "planned", "01003": "passed" });
  assert.deepEqual(codeStatus(items, ["f", "a"]), { "02105": "passed", "01001": "planned" }); // "f" is before the intake: not in plan as far as the programme goes
});

test("curriculum codes and item tags come from the check's requirements", () => {
  const r = { categories: [cat([g({ codes: ["a", "b"] }), g({ codes: ["b", "c"] })]), cat([g({ codes: ["d"] })], { kind: "elective" })], item_category: [{ item_id: "i1", category: "programme" }] };
  assert.deepEqual(curriculumCodes(r), ["a", "b", "c", "d"]);
  assert.deepEqual(itemCategories(r), { i1: "programme" });
  assert.deepEqual(itemCategories(null), {});
});

test("the two programme issues and the picker are worded from facts in English and Danish", () => {
  for (const [s, cap, beng] of [[en, "ECTS of bachelor-level", "BEng"], [da, "ECTS bachelorkurser", "BEng"]]) {
    const capped = say(s, "i_bsc_elective_cap", { code: "01005", n: 7.5, target: 10 });
    assert.ok(capped.startsWith("01005 (7.5 ECTS)") && capped.includes(`10 ${cap}`), capped);
    assert.ok(say(s, "i_beng_not_allowed", { code: "BE001" }).includes(beng));
    for (const key of ["prog_mscProgramme", "prog_intake", "prog_noProgramme", "prog_uncovered", "prog_requirements"]) assert.ok(s[key], key);
    for (const kind of ["foundation", "programme", "elective"]) assert.ok(s[`prog_tag_${kind}`], kind);
  }
});

test("requirements met: groups that are met out of all groups", () => {
  const need = { min_courses: 1 };
  assert.deepEqual(metCount({ categories: [cat([g({ ...need, met: true }), g(need)]), cat([g({ ...need, met: true })]), cat([], { kind: "thesis" })] }), { met: 2, total: 3 });
  // an open list without a minimum is not a requirement, even though the API says met
  assert.deepEqual(metCount({ categories: [cat([g({ met: true }), g({ min_ects: 5 })])] }), { met: 0, total: 1 });
  assert.equal(say(en, "prog_metCount", { met: 2, total: 3 }), "2 of 3 requirements met");
});
