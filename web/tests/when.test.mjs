// When something happened (lib/when.ts). The times are local, so the tests make them from local parts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayText, whenText } from "../lib/when.ts";
import { dictionaries } from "../lib/i18n.ts";

const now = new Date(2026, 11, 24, 14, 30);
const at = (...parts) => new Date(...parts).toISOString();
const en = dictionaries.en.when;
const da = dictionaries.da.when;

test("minutes under an hour, then the time of today and yesterday, then the date", () => {
  assert.equal(whenText(at(2026, 11, 24, 14, 29, 30), now, "en", en), "just now");
  assert.equal(whenText(at(2026, 11, 24, 14, 29), now, "en", en), "1 minute ago");
  assert.equal(whenText(at(2026, 11, 24, 14, 25), now, "en", en), "5 minutes ago");
  assert.equal(whenText(at(2026, 11, 24, 9, 5), now, "en", en), "today 09:05");
  assert.equal(whenText(at(2026, 11, 23, 11, 20), now, "da", da), "i går 11:20");
  assert.equal(whenText(at(2026, 11, 3, 11, 20), now, "da", da), "den 3. december");
  assert.equal(whenText(at(2025, 11, 3), now, "en", en), "3 December 2025");
});

test("a clock that is behind the server never says a time to come", () => {
  assert.equal(whenText(at(2026, 11, 24, 14, 35), now, "en", en), "just now");
  assert.equal(dayText(at(2026, 11, 25), now, "en", en), "today");
});

test("a day alone: today, yesterday, or the date without words around it", () => {
  assert.equal(dayText(at(2026, 11, 24, 0, 1), now, "en", en), "today");
  assert.equal(dayText(at(2026, 11, 23, 23, 59), now, "da", da), "i går");
  assert.equal(dayText(at(2026, 11, 3), now, "da", da), "3. december");
});
