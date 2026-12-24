// Saved courses (web/lib/saved.ts): what is stored, and what happens when the browser refuses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canKeep, insertSaved, parseSaved, putBackSaved, readSaved, SAVED_BACKUP_KEY, SAVED_KEY, setSaved, setSavedHere, subscribeSaved, withSaved } from "../lib/saved.ts";

function memory(start = {}) {
  const data = { ...start };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

test("the last saved course comes first, and none is there twice", () => {
  assert.deepEqual(withSaved(["02450", "02105"], "02451", true), ["02451", "02450", "02105"]);
  assert.deepEqual(withSaved(["02450", "02105"], "02105", true), ["02105", "02450"]);
  assert.deepEqual(withSaved(["02450", "02105"], "02450", false), ["02105"]);
  assert.deepEqual(withSaved(["02450"], "<b>", true), ["02450"]);
});

test("content we cannot read is left out, and copied before it is written over", () => {
  assert.deepEqual(parseSaved(null), { codes: [], clean: true });
  assert.deepEqual(parseSaved("{oops"), { codes: [], clean: false });
  assert.deepEqual(parseSaved('{"a":1}'), { codes: [], clean: false });
  assert.deepEqual(parseSaved('["02105","02105",7,null,"<script>"]'), { codes: ["02105"], clean: false });

  const store = memory({ [SAVED_KEY]: '["02105",{"code":"02450"}]' });
  assert.equal(setSaved(() => store, "02451", true), true);
  assert.equal(store.data[SAVED_KEY], '["02451","02105"]');
  assert.equal(store.data[SAVED_BACKUP_KEY], '["02105",{"code":"02450"}]');
});

test("a normal save makes no copy", () => {
  const store = memory();
  setSaved(() => store, "02105", true);
  setSaved(() => store, "02105", false);
  assert.deepEqual(store.data, { [SAVED_KEY]: "[]" });
});

test("Undo puts a removed course back in its place", () => {
  assert.deepEqual(insertSaved(["00001", "00003"], "00002", 1), ["00001", "00002", "00003"]);
  assert.deepEqual(insertSaved(["00001"], "00002", 9), ["00001", "00002"]);
  assert.deepEqual(insertSaved(["00002", "00001"], "00002", 1), ["00001", "00002"], "saved again meanwhile: moved, not twice");
  const store = memory();
  for (const code of ["00003", "00002", "00001"]) setSaved(() => store, code, true);
  setSaved(() => store, "00002", false);
  assert.equal(putBackSaved(() => store, "00002", 1), true);
  assert.deepEqual(parseSaved(store.getItem(SAVED_KEY)).codes, ["00001", "00002", "00003"]);
});

test("a browser that keeps nothing is found out", () => {
  const data = {};
  assert.equal(canKeep(() => ({ setItem: (k, v) => (data[k] = v), removeItem: (k) => delete data[k] })), true);
  assert.deepEqual(data, {}, "the probe is removed again");
  assert.equal(canKeep(() => ({ setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} })), false);
  assert.equal(canKeep(() => { throw new Error("SecurityError"); }), false);
});

test("the caller learns when the browser does not save", () => {
  const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
  const blocked = () => { throw new Error("SecurityError"); };
  assert.equal(setSaved(() => full, "02105", true), false);
  assert.equal(setSaved(blocked, "02105", true), false);
  assert.equal(readSaved(blocked), null);
});

test("a change here or in another tab is told to everyone who listens, until they stop", () => {
  const target = new EventTarget();
  const before = { a: globalThis.addEventListener, r: globalThis.removeEventListener, l: Object.getOwnPropertyDescriptor(globalThis, "localStorage") };
  globalThis.addEventListener = target.addEventListener.bind(target);
  globalThis.removeEventListener = target.removeEventListener.bind(target);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: memory() });
  try {
    let calls = 0;
    const stop = subscribeSaved(() => calls++);
    const storage = (key) => target.dispatchEvent(Object.assign(new Event("storage"), { key }));
    assert.equal(setSavedHere("02105", true), true);
    assert.equal(calls, 1);
    storage(SAVED_KEY);
    storage(null); // the other tab cleared everything
    assert.equal(calls, 3);
    storage("theme");
    assert.equal(calls, 3);
    stop();
    storage(SAVED_KEY);
    assert.equal(calls, 3);
  } finally {
    globalThis.addEventListener = before.a;
    globalThis.removeEventListener = before.r;
    if (before.l) Object.defineProperty(globalThis, "localStorage", before.l);
    else delete globalThis.localStorage;
  }
});
