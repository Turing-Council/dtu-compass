// Locale URLs and dictionary completeness (UX-04).
import { test } from "node:test";
import assert from "node:assert/strict";
import { count, dictionaries, localePath, makeI18n, splitLocale } from "../lib/i18n.ts";
import { METHODOLOGY_PROSE } from "../lib/methodology.ts";

test("English URLs are unprefixed, Danish ones carry /da", () => {
  assert.equal(localePath("en", "/course/02105"), "/course/02105");
  assert.equal(localePath("da", "/course/02105"), "/da/course/02105");
  assert.equal(localePath("da", "/"), "/da");
  assert.equal(localePath("da", "/search?q=ml"), "/da/search?q=ml");
  assert.equal(localePath("da", "https://kurser.dtu.dk"), "https://kurser.dtu.dk"); // external links pass through
});

test("splitLocale takes the prefix off, and only a whole /da segment", () => {
  assert.deepEqual(splitLocale("/da"), ["da", "/"]);
  assert.deepEqual(splitLocale("/da/search"), ["da", "/search"]);
  assert.deepEqual(splitLocale("/search"), ["en", "/search"]);
  assert.deepEqual(splitLocale("/data"), ["en", "/data"]);
  assert.deepEqual(splitLocale("/dahlia"), ["en", "/dahlia"]);
});

/** Shape of a value: object keys recursively, array lengths, function arity, strings as "s". */
function shape(v) {
  if (typeof v === "function") return `fn${v.length}`;
  if (Array.isArray(v)) return v.map(shape);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]));
  return "s";
}

test("Danish has every string English has, with the same shape", () => {
  assert.deepEqual(shape(dictionaries.da), shape(dictionaries.en));
});

test("no translated string is left empty", () => {
  const walk = (v, path) => {
    if (typeof v === "string") assert.ok(v.length > 0, `${path} is empty`);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(dictionaries.da, "da");
});

test("counts use the locale's number format and plural", () => {
  assert.equal(count(1, ["response", "responses"]), "1 response");
  assert.equal(count(1712, ["response", "responses"]), "1,712 responses");
  assert.equal(count(1712, ["besvarelse", "besvarelser"], "da"), "1.712 besvarelser");
  assert.equal(makeI18n("da").href("/faq"), "/da/faq");
});

test("the methodology prose has the same sections in both languages", () => {
  const outline = (sections) => sections.map((s) => [s.id, s.paras.length]);
  assert.deepEqual(outline(METHODOLOGY_PROSE.da), outline(METHODOLOGY_PROSE.en));
});

test("API values get UI labels in Danish and fall back to the raw value", () => {
  const da = makeI18n("da");
  assert.equal(da.label("Danish"), "Dansk");
  assert.equal(da.label("English"), "Engelsk");
  assert.equal(da.label("BSc"), "Bachelor");
  assert.equal(da.label("Some new value"), "Some new value");
  assert.equal(makeI18n("en").label("pass/fail"), "Pass/fail");
});

test("a plan without a name has the same words everywhere (PLAN-01)", () => {
  for (const t of Object.values(dictionaries)) {
    const words = [t.coursePage.add.untitled, t.plan.client.untitled, t.plan.windows.untitled, t.plans.client.untitled, t.approvals.card.untitled];
    assert.deepEqual(new Set(words), new Set([t.plans.client.untitled]));
  }
});
