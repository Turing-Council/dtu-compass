// The account page's profile form (ACC-03; lib/account.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { formOf, nameTooLong, profileChanges, startTerms } from "../lib/account.ts";

const saved = { display_name_untrusted: "anonymous", programme: null, start_term: "2024-autumn" };

test("an anonymous name is an empty field, and an unchanged form sends nothing", () => {
  const f = formOf(saved);
  assert.deepEqual(f, { name: "", programme: "", start: "2024-autumn" });
  assert.deepEqual(profileChanges(saved, f), { display_name: null, me: null });
  assert.deepEqual(profileChanges(saved, { ...f, name: "  " }), { display_name: null, me: null });
});

test("only the changed fields are sent, the name to its own web-only tool", () => {
  const f = { name: " Ada ", programme: "bsc-x", start: "2024-autumn" };
  assert.deepEqual(profileChanges(saved, f), { display_name: "Ada", me: { programme: "bsc-x" } });
  const named = { ...saved, display_name_untrusted: "Ada" };
  assert.deepEqual(profileChanges(named, { ...formOf(named), name: "" }), { display_name: "", me: null }); // back to anonymous
});

test("start terms cover the last seven years and the next, and keep a saved older one", () => {
  const t = startTerms(null, 2026);
  assert.equal(t.length, 18);
  assert.deepEqual([t[0], t[1], t.at(-1)], ["2027-autumn", "2027-spring", "2019-spring"]);
  assert.equal(startTerms("2010-autumn", 2026)[0], "2010-autumn");
  assert.equal(startTerms("2025-spring", 2026).length, 18);
});

test("a name has at most 80 characters, without the spaces around it; an emoji is one", () => {
  assert.equal(nameTooLong(` ${"a".repeat(80)} `), false);
  assert.equal(nameTooLong("a".repeat(81)), true);
  assert.equal(nameTooLong("🧭".repeat(80)), false);
});
