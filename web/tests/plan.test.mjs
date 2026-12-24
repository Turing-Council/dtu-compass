// Local plan store, fix_ops, terms and plan links (PLAN-01, PLAN-10, PLAN-12, ACC-01; lib/plan.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { dictionaries } from "../lib/i18n.ts";
import {
  accountOps,
  applyOps,
  asCopy,
  BACKUP_KEY,
  canRedo,
  canUndo,
  cleanPlan,
  commit,
  current,
  decodeLink,
  defaultStart,
  forLink,
  fromAccount,
  gradeOps,
  importToAccount,
  mainTerms,
  nextOfferedTerm,
  KEY,
  loadStore,
  MAX_PLANS,
  MAX_VERSIONS,
  mergeStore,
  migrate,
  newLocal,
  parseStore,
  planChoices,
  readImport,
  redo,
  restore,
  saveStore,
  saveToAccount,
  spanTerms,
  STORE_VERSION,
  stripGrades,
  termAt,
  timeline,
  undo,
} from "../lib/plan.ts";

const plan = (items = []) => ({ title: "Mine", programme: null, start_term: "2027-autumn", ects_target: 30, items });
const item = (id, code, term, extra = {}) => ({ item_id: id, code, start_term: term, status: "planned", ...extra });

function memory(init = {}) {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = String(v)) };
}

test("terms: spans follow ADR-003 (26 weeks skip the 3-week periods, 16 weeks run on)", () => {
  assert.deepEqual(spanTerms("2027-autumn", 2, 26), ["2027-autumn", "2028-spring"]);
  assert.deepEqual(spanTerms("2028-spring", 3, 39), ["2028-spring", "2028-autumn", "2029-spring"]);
  assert.deepEqual(spanTerms("2027-autumn", 2, 16), ["2027-autumn", "2028-jan"]);
  assert.deepEqual(spanTerms("2028-spring", 2, null), ["2028-spring", "2028-jun"]);
  assert.deepEqual(spanTerms("2028-jan", 1, 3), ["2028-jan"]);
});

test("terms: the timeline covers a year, every item, and July/August only on demand", () => {
  assert.deepEqual(timeline(plan(), []), ["2027-autumn", "2028-jan", "2028-spring", "2028-jun"]);
  assert.deepEqual(timeline(plan(), [], null, true), ["2027-autumn", "2028-jan", "2028-spring", "2028-jun", "2028-jul", "2028-aug"]);
  assert.deepEqual(timeline(plan(), ["2028-aug"]).slice(-2), ["2028-jun", "2028-aug"]);
  assert.equal(timeline(plan(), [], "2028-autumn").at(-1), "2028-autumn");
  assert.equal(defaultStart(new Date(2026, 10, 29)), "2027-spring");
  assert.equal(defaultStart(new Date(2027, 2, 1)), "2027-autumn");
  // The running term: the phone timeline folds the semesters before it.
  assert.deepEqual([0, 1, 4, 5, 6, 7, 8, 11].map((m) => termAt(new Date(2027, m, 15))), ["2027-jan", "2027-spring", "2027-spring", "2027-jun", "2027-jul", "2027-aug", "2027-autumn", "2027-autumn"]);
});

test("store: every change is a version; undo, redo and restore never lose one", () => {
  let p = newLocal(plan(), "a", "Created", 1);
  p = commit(p, plan([item("i1", "00105", "2028-spring")]), "Added 00105", 2);
  p = commit(p, plan([item("i1", "00105", "2028-spring"), item("i2", "00110", "2027-autumn")]), "Added 00110", 3);
  assert.equal(current(p).items.length, 2);
  p = undo(p);
  assert.equal(current(p).items.length, 1);
  assert.ok(canRedo(p));
  p = redo(p);
  assert.equal(current(p).items.length, 2);
  assert.equal(undo(undo(undo(undo(p)))).cursor, 0); // never below the first version
  p = restore(p, 0, "Restored version 1", 4);
  assert.equal(current(p).items.length, 0);
  assert.equal(p.versions.length, 4); // restoring adds a version
  p = undo(p);
  assert.equal(current(p).items.length, 2);
  p = commit(p, plan(), "Cleared", 5); // a change after undo drops the redo branch
  assert.ok(!canRedo(p));
  assert.ok(canUndo(p));
});

test("store: going back to a version keeps the undone ones, and Undo goes to what was open (PLAN-10)", () => {
  let p = newLocal(plan(), "a", "Created", 1);
  for (const [n, code] of ["00101", "00102", "00105", "00110"].entries()) p = commit(p, plan([item("i1", code, "2027-autumn")]), code, n + 2);
  p = undo(undo(undo(p))); // "00101" is open
  p = restore(p, 0, "Back", 6);
  assert.deepEqual(p.versions.map((v) => v.label), ["Created", "00102", "00105", "00110", "00101", "Back"]);
  assert.ok(!canRedo(p));
  assert.equal(undo(p).versions[undo(p).cursor].label, "00101");
  assert.equal(restore(p, 99, "Nothing", 7), p);
  for (let n = 0; n < MAX_VERSIONS; n++) p = commit(p, plan(), `v${n}`, n + 7);
  p = restore(undo(undo(p)), 0, "Back", 99);
  assert.equal(p.versions.length, MAX_VERSIONS);
  assert.deepEqual(p.versions.slice(-2).map((v) => v.label), [`v${MAX_VERSIONS - 3}`, "Back"]);
});

test("store: at most MAX_VERSIONS snapshots are kept, newest last", () => {
  let p = newLocal(plan(), "a", "v0", 0);
  for (let n = 1; n <= MAX_VERSIONS + 10; n++) p = commit(p, { ...plan(), title: `v${n}` }, `v${n}`, n);
  assert.equal(p.versions.length, MAX_VERSIONS);
  assert.equal(current(p).title, `v${MAX_VERSIONS + 10}`);
});

test("store: corrupt or foreign data is backed up, never overwritten; bad plans are dropped one by one", () => {
  const s = memory({ [KEY]: "{not json" });
  const { store, unreadable } = loadStore(s);
  assert.ok(unreadable);
  assert.equal(store.plans.length, 0);
  assert.equal(s.data[BACKUP_KEY], "{not json");

  assert.ok(parseStore(JSON.stringify({ v: 2, plans: [] })).unreadable); // a future schema version
  const good = newLocal(plan([item("i1", "00105", "2028-spring")]), "a", "x", 1);
  const mixed = { v: 1, active: "zz", plans: [good, { id: "b", versions: [{ plan: { items: "nope" } }] }, null, good] };
  const out = parseStore(JSON.stringify(mixed));
  assert.equal(out.unreadable, false);
  assert.deepEqual(out.store.plans.map((p) => p.id), ["a"]); // the broken one and the duplicate id are gone
  assert.equal(out.store.active, "a"); // an unknown active plan falls back to the first
});

test("store: schema versions migrate up, a newer version is never touched, partial drops are backed up", () => {
  const p = newLocal(plan([item("i1", "00105", "2028-spring")]), "a", "x", 1);
  assert.deepEqual(migrate({ plans: [p] }), { plans: [p], v: STORE_VERSION }); // unversioned pre-release data
  assert.equal(migrate({ v: STORE_VERSION + 1, plans: [] }), null);
  assert.equal(migrate("nope"), null);
  const newer = JSON.stringify({ v: STORE_VERSION + 1, plans: [p] });
  const s = memory({ [KEY]: newer });
  const read = loadStore(s);
  assert.ok(read.newer && read.unreadable);
  assert.deepEqual(Object.keys(s.data), [KEY]); // nothing written at all: that version's data stays as it is
  assert.equal(loadStore(memory({ [KEY]: JSON.stringify({ v: 1, plans: [p] }) })).newer, false);
  const partial = JSON.stringify({ v: 1, active: "a", plans: [p, { id: "b", versions: [{ plan: { items: 1 } }] }] });
  const s2 = memory({ [KEY]: partial });
  const out = loadStore(s2);
  assert.ok(out.dropped);
  assert.equal(out.store.plans.length, 1);
  assert.equal(s2.data[BACKUP_KEY], partial);
  assert.equal(parseStore(JSON.stringify({ v: 1, active: "a", plans: [p] })).dropped, false);
});

test("store: at most 5 plans load", () => {
  const plans = Array.from({ length: 8 }, (_, i) => newLocal(plan(), `p${i}`, "x", i));
  assert.equal(parseStore(JSON.stringify({ v: 1, active: null, plans })).store.plans.length, MAX_PLANS);
});

test("store: a full quota drops old versions before giving up, blocked storage says so", () => {
  let p = newLocal(plan(), "a", "v0", 0);
  for (let n = 1; n < 30; n++) p = commit(p, { ...plan(), title: `v${n}` }, `v${n}`, n);
  const store = { v: 1, active: "a", plans: [p] };
  const small = { data: {}, setItem(k, v) { if (v.length > 2000) throw new Error("QuotaExceededError"); this.data[k] = v; } };
  assert.ok(saveStore(small, store));
  const saved = parseStore(small.data[KEY]).store.plans[0];
  assert.equal(current(saved).title, "v29"); // the current plan survives
  assert.ok(saved.versions.length < 30);
  assert.equal(saveStore({ setItem() { throw new Error("SecurityError"); } }, store), false);
  assert.deepEqual(loadStore({ getItem() { throw new Error("SecurityError"); }, setItem() {} }).store.plans, []);
});

test("cleanPlan: untrusted input is normalised; grades only from the 7-step scale; ids made unique", () => {
  const p = cleanPlan({
    title: "  A\u0000title ".padEnd(300, "x"),
    start_term: "2027-AUTUMN",
    ects_target: "abc",
    items: [
      { code: "02105", start_term: "2027-autumn", status: "passed", grade: 12, item_id: "i1" },
      { code: "bad code", start_term: "2027-autumn" },
      { code: "00110", start_term: "2028-xmas" },
      { code: "00110", start_term: "2028-spring", grade: 11, item_id: "i1", status: "dunno", suggested: "yes", span_periods: 99 },
    ],
  });
  assert.equal(p.title.length, 120);
  assert.ok(!p.title.includes("\u0000"));
  assert.equal(p.start_term, "2027-autumn");
  assert.equal(p.ects_target, 30);
  assert.deepEqual(p.items, [
    { item_id: "i1", code: "02105", start_term: "2027-autumn", status: "passed", grade: 12 },
    { item_id: "i2", code: "00110", start_term: "2028-spring", status: "planned" },
  ]);
  assert.equal(cleanPlan({ items: [] }), null); // nothing to place
  assert.equal(cleanPlan("x"), null);
});

test("applyOps: an issue's fix_ops apply together; ops on missing items are skipped", () => {
  const p = plan([item("i1", "00105", "2027-autumn"), item("i2", "00110", "2027-autumn")]);
  const out = applyOps(
    p,
    [
      { type: "update", item_id: "i2", start_term: "2028-spring", code: null },
      { type: "add", code: "00101", start_term: "2027-autumn", item_id: null },
      { type: "remove", item_id: "i9" },
      { type: "update", item_id: "i1", start_term: "not-a-term" },
    ],
    { "00101": 2 },
  );
  assert.deepEqual(out.items.map((i) => [i.item_id, i.code, i.start_term]), [
    ["i1", "00105", "2027-autumn"],
    ["i2", "00110", "2028-spring"],
    ["i3", "00101", "2027-autumn"],
  ]);
  assert.equal(out.items[2].span_periods, 2);
  assert.deepEqual(applyOps(out, [{ type: "remove", item_id: "i1" }]).items.map((i) => i.item_id), ["i2", "i3"]);
  assert.equal(p.items.length, 2); // the input is not changed
});

test("links: a make_plan_link payload decodes in the browser; JSON exports never carry grades", async () => {
  const withGrade = plan([item("i1", "00105", "2028-spring", { status: "passed", grade: 7, suggested: true })]);
  const exported = stripGrades(withGrade);
  assert.equal("grade" in exported.items[0], false);
  // As the API packs it: zlib container, base64url without padding.
  const payload = "v1." + deflateSync(JSON.stringify(exported)).toString("base64url");
  const back = await decodeLink(`https://compass.example/plan/import#${payload}`);
  assert.deepEqual(back, exported);
  assert.deepEqual(await readImport(payload), exported);
  assert.deepEqual(await readImport(JSON.stringify({ plan_json: exported })), exported); // agent output
  assert.deepEqual(await readImport(JSON.stringify(exported)), exported); // our JSON download
  // A link whose owner put the grades in (SHR-01) is read as it is; adding it goes through asCopy (SHR-03).
  const graded = "v1." + deflateSync(JSON.stringify(withGrade)).toString("base64url");
  assert.deepEqual(await readImport(`https://x/plan/import#${graded}`), withGrade);
  assert.equal(await decodeLink("https://x/plan/import#v1.!!!"), null);
  assert.equal(await decodeLink("https://x/plan/import"), null);
  assert.equal(await readImport("hello"), null);
  // Over the 64 KB inflated cap: refused, not inflated without limit.
  const bomb = "v1." + deflateSync(JSON.stringify({ items: [], title: "x".repeat(200_000) })).toString("base64url");
  assert.equal(await decodeLink(bomb), null);
});

test("links: one made before links could hold a thesis or grades still opens, unchanged", async () => {
  // The same link as in backend/tests/tools/test_plan_link.py.
  const old = await readImport("v1.eNqVjctqxDAMRX8laJ0U21AG8g-F7ssQXFvjGuIHskwbhvz7KFnNohS6u-ge3XMHjrwizPC2DbdIjYcNLcEIHpujWDmWLO37amMeGH9YqkolkE3pePtsbmrlxt-WcGJ0X7msJWxCNbbECyMlwYwyl8l27ilLxTY0mD_gFE6n8DoCOm6LPAVkmM3rixohMqaDvJ9piV6mopYFV_xhV1op_berVZuXihSLlyV9stwlQl1tzuhhH5_nU8z4JDBaq_8IzC8COfUQsLHkmanjft0fyKd8vQ");
  assert.deepEqual(old, {
    title: "My first year",
    programme: "bsc-software-technology",
    start_term: "2027-autumn",
    ects_target: 25,
    items: [item("i1", "01001", "2027-autumn", { span_periods: 1 }), item("mine", "02110", "2027-autumn", { span_periods: 2, suggested: true })],
  });
});

const results = () =>
  plan([
    item("i1", "01001", "2027-autumn", { status: "failed", grade: 0 }),
    item("i2", "01001", "2028-autumn", { status: "passed", grade: 7 }),
    item("i3", "01002", "2028-spring", { status: "enrolled", suggested: true }),
    item("i4", "01003", "2028-spring", { status: "failed", grade: -3 }),
  ]);
// Numbered afresh: a gap in the ids would tell that a failed attempt was left out.
const planned = () => plan([item("i1", "01001", "2028-autumn"), item("i2", "01002", "2028-spring", { suggested: true }), item("i3", "01003", "2028-spring")]);

test("a copy starts as planned, without grades and without a sign of a failed attempt (SHR-03)", () => {
  const mine = { ...results(), thesis: THESIS };
  assert.deepEqual(asCopy(mine), { ...planned(), thesis: THESIS });
  assert.deepEqual(mine, { ...results(), thesis: THESIS }); // the plan itself is untouched
  const twice = plan([item("a", "01001", "2027-autumn", { status: "failed" }), item("b", "01001", "2028-autumn", { status: "failed" })]);
  assert.deepEqual(asCopy(twice).items, [item("i1", "01001", "2028-autumn")]); // failed twice: in the copy once
});

test("a link holds status and grades only when the owner chose them (SHR-01)", () => {
  assert.deepEqual(forLink(results()), planned());
  assert.deepEqual(forLink(results(), { status: false, grades: false }), planned());
  assert.deepEqual(forLink(results(), { status: true }), stripGrades(results()));
  assert.deepEqual(forLink(results(), { grades: true }), results()); // grades bring the status with them
});

const THESIS = { start_term: "2029-spring", ects: 32.5 };

test("thesis: kept by storage, undo, JSON, links and the account; an invalid one is left out (PLAN-13)", async () => {
  const p = { ...plan([item("i1", "01001", "2027-autumn")]), thesis: THESIS };
  assert.deepEqual(cleanPlan(JSON.parse(JSON.stringify(p))), p);
  assert.equal("thesis" in cleanPlan({ ...p, thesis: null }), false);
  for (const thesis of [{ ...THESIS, ects: 31 }, { ...THESIS, ects: "30" }, { ...THESIS, start_term: "2029-jan" }, "x", 5, []]) assert.equal("thesis" in cleanPlan({ ...p, thesis }), false);
  assert.equal(cleanPlan({ items: [], thesis: THESIS }).start_term, "2029-spring"); // only a thesis: starts there

  let local = commit(newLocal(plan(), "a", "new", 0), p, "thesis", 1);
  local = parseStore(JSON.stringify({ v: 1, active: "a", plans: [local] })).store.plans[0];
  assert.deepEqual(current(local).thesis, THESIS);
  assert.equal(current(undo(local)).thesis, undefined);
  assert.deepEqual(current(redo(undo(local))).thesis, THESIS);

  assert.deepEqual(await readImport(JSON.stringify(stripGrades(p))), p);
  assert.deepEqual(await readImport("v1." + deflateSync(JSON.stringify(forLink(p))).toString("base64url")), p);
  assert.equal(timeline(p, ["2027-autumn"]).at(-1), "2029-spring"); // its term is drawn

  const sent = [];
  await importToAccount(newLocal(p, "a", "new", 0), "Mine", async (path, body) => (sent.push(body), { status: 200, body: { plan_id: ACCT } }));
  assert.deepEqual(sent[0].from_plan_json.thesis, THESIS);
  assert.deepEqual(fromAccount({ ...getPlan(), thesis: THESIS }, new Date()).plan.thesis, THESIS);
  assert.equal("thesis" in fromAccount({ ...getPlan(), thesis: null }, new Date()).plan, false);
});

test("a year below 1000 is no term, as in the api: one such item would fail every check of the plan", () => {
  const p = { ...plan([item("i1", "01001", "0999-spring"), item("i2", "01001", "2027-autumn")]), thesis: { start_term: "0000-spring", ects: 30 } };
  assert.deepEqual(cleanPlan(p), plan([item("i2", "01001", "2027-autumn")]));
});

test("thesis: the account gets one op when it changed (PLAN-13)", () => {
  const without = plan([item("i1", "01001", "2027-autumn")]);
  const p = { ...without, thesis: THESIS };
  assert.deepEqual(accountOps(p, { ...p, thesis: { ects: 32.5, start_term: "2029-spring" } }), []);
  assert.deepEqual(accountOps(without, p), [{ type: "set_thesis", ...THESIS }]);
  assert.deepEqual(accountOps(p, { ...p, thesis: { ...THESIS, ects: 35 } }), [{ type: "set_thesis", start_term: "2029-spring", ects: 35 }]);
  assert.deepEqual(accountOps(p, without), [{ type: "remove_thesis" }]);
  assert.deepEqual(accountOps({ ...p, thesis: null }, without), []);
});

test("account import: the plan goes without grades, then one batch puts exactly the graded items' grades back (PLAN-01)", () => {
  const local = plan([item("i1", "01001", "2027-autumn", { status: "passed", grade: 10 }), item("i2", "01002", "2028-spring"), item("x9", "02105", "2028-spring", { status: "failed", grade: -3 })]);
  assert.ok(stripGrades(local).items.every((i) => !("grade" in i)));
  assert.deepEqual(gradeOps(local), [
    { type: "update", item_id: "i1", grade: 10 },
    { type: "update", item_id: "x9", grade: -3 },
  ]);
  assert.deepEqual(gradeOps(plan([item("i1", "01001", "2027-autumn", { grade: 0 })])), [{ type: "update", item_id: "i1", grade: 0 }]);
  assert.deepEqual(gradeOps(plan([item("i1", "01001", "2027-autumn")])), []);
});

test("account import: a failed grades call keeps the account plan's id, and the retry sends only the grades (PLAN-01)", async () => {
  const local = newLocal(plan([item("i1", "01001", "2027-autumn", { status: "passed", grade: 7 })]), "a", "new", 0);
  const sent = [];
  let editOk = false;
  const post = async (path, body) => {
    sent.push([path, body]);
    if (path === "/api/v1/create_plan") return { status: 200, body: { plan_id: "00000000-0000-4000-8000-0000000000c1" } };
    return editOk ? { status: 200, body: { version: 2 } } : { status: 500, body: null };
  };
  assert.deepEqual(await importToAccount(local, "Mine", post), { accountId: "00000000-0000-4000-8000-0000000000c1", done: false });
  assert.ok(!JSON.stringify(sent[0][1]).includes("grade"));
  editOk = true;
  const linked = { ...local, account_id: "00000000-0000-4000-8000-0000000000c1" };
  assert.deepEqual(await importToAccount(linked, "Mine", post), { accountId: "00000000-0000-4000-8000-0000000000c1", done: true });
  assert.deepEqual(sent.map(([p]) => p), ["/api/v1/create_plan", "/api/v1/edit_plan", "/api/v1/edit_plan"]); // one plan, never two
  // the id survives a reload (or another tab saving the store back); junk in its place is dropped
  const { store } = parseStore(JSON.stringify({ v: 1, active: "a", plans: [linked, { ...local, id: "b", account_id: "x'); drop" }] }));
  assert.deepEqual(store.plans.map((p) => p.account_id), ["00000000-0000-4000-8000-0000000000c1", undefined]);
  // create_plan failing: nothing exists yet, nothing to keep
  assert.deepEqual(await importToAccount(local, "Mine", async () => ({ status: 500, body: null })), { accountId: null, done: false });
  // the session ended meanwhile: it says so, because trying again can't work
  assert.deepEqual(await importToAccount(local, "Mine", async () => ({ status: 401, body: null })), { accountId: null, done: "signedOut" });
  assert.deepEqual(await importToAccount(linked, "Mine", async () => ({ status: 401, body: null })), { accountId: linked.account_id, done: "signedOut" });
});

const ACCT = "00000000-0000-4000-8000-0000000000c1";
const getPlan = (extra = {}) => ({
  plan_id: ACCT,
  version: 4,
  title_untrusted: "Thesis track",
  programme_untrusted: null,
  start_term: "2027-autumn",
  ects_target: 30,
  items: [{ item_id: "i1", code: "01001", start_term: "2027-autumn", span_periods: 1, status: "passed", grade: 12, suggested: false }],
  pending_approvals: [{ approval_id: "00000000-0000-4000-8000-0000000000a1", action: "publish" }],
  history: [{ version: 4, actor_kind: "mcp" }, { version: 3, actor_kind: "web" }],
  ...extra,
});

test("account plans: the switcher lists local plans, then the account's, each marked by where it lives (PLAN-01)", () => {
  const local = newLocal(plan(), "l1", "new", 0);
  const NAME = dictionaries.en.plan.client.untitled;
  assert.deepEqual(planChoices([local], [{ plan_id: ACCT, title_untrusted: "Thesis track" }], NAME), [
    { key: "l1", title: "Mine", account: false },
    { key: `acct:${ACCT}`, title: "Thesis track", account: true },
  ]);
  assert.deepEqual(planChoices([], [], NAME), []);
  const noName = newLocal({ ...plan(), title: "" }, "l2", "new", 0);
  assert.deepEqual(planChoices([noName], [{ plan_id: ACCT, title_untrusted: "" }], NAME).map((c) => c.title), [NAME, NAME]);
});

test("account plans: get_plan as the planner's plan, with the owner's grades, open requests and who changed it last (AGT-08)", () => {
  const a = fromAccount(getPlan(), new Date(2026, 11, 2));
  assert.equal(a.id, ACCT);
  assert.equal(a.version, 4);
  assert.equal(a.plan.title, "Thesis track");
  assert.equal(a.plan.items[0].grade, 12); // private, but the owner's own: kept in the planner
  assert.deepEqual(a.pending, [{ id: "00000000-0000-4000-8000-0000000000a1", action: "publish" }]);
  assert.equal(a.by, "mcp");
  assert.equal(fromAccount(getPlan({ history: [{ actor_kind: "web" }] }), new Date()).by, null);
  assert.equal(fromAccount(getPlan({ history: [{ actor_kind: "assistant" }] }), new Date()).by, "assistant");
  // no start term: the earliest item's, or the coming term for an empty plan
  assert.equal(fromAccount(getPlan({ start_term: null }), new Date()).plan.start_term, "2027-autumn");
  assert.equal(fromAccount(getPlan({ start_term: null, items: [] }), new Date(2026, 11, 2)).plan.start_term, "2027-spring");
  assert.deepEqual(fromAccount(getPlan({ pending_approvals: [{ approval_id: "../x" }] }), new Date()).pending, []);
  assert.equal(fromAccount({ code: "auth_required" }, new Date()), null);
});

test("account plans: a change is one edit_plan against the shown version; nothing unchanged is sent (PLAN-10)", () => {
  const saved = plan([item("i1", "01001", "2027-autumn")]);
  assert.deepEqual(accountOps(saved, saved), []);
  assert.deepEqual(accountOps(saved, { ...saved, title: "Renamed" }), [{ type: "set_meta", title: "Renamed" }]);
  assert.deepEqual(accountOps(saved, { ...saved, title: "" }), []); // the api refuses an empty title: never sent
  // a span over the api's 6 is left out (the course's own is used); an item id as long as the api allows is kept
  const long = { ...saved, items: [item("i1", "01001", "2027-autumn", { span_periods: 8 }), item("x".repeat(32), "01002", "2027-autumn", { span_periods: 2 })] };
  assert.deepEqual(accountOps(saved, long)[0].items, [item("i1", "01001", "2027-autumn"), item("x".repeat(32), "01002", "2027-autumn", { span_periods: 2 })]);
  // the MSc programme picker (PLAN-13): programme and intake go with set_meta; an empty programme removes it
  const msc = { ...saved, programme: "msc-computer-science-and-engineering", start_term: "2025-autumn" };
  assert.deepEqual(accountOps(saved, msc), [{ type: "set_meta", programme: "msc-computer-science-and-engineering", start_term: "2025-autumn" }]);
  assert.deepEqual(accountOps(msc, { ...msc, programme: null }), [{ type: "set_meta", programme: "" }]);
  assert.deepEqual(accountOps({ ...saved, programme: null }, { ...saved, programme: undefined }), []);
  const moved = { ...saved, ects_target: 25, items: [item("i1", "01001", "2028-spring", { grade: 7 })] };
  assert.deepEqual(accountOps(saved, moved), [
    { type: "set_meta", ects_target: 25 },
    { type: "replace_items", items: moved.items },
  ]);
});

test("account plans: saving answers with the new version, a conflict (an agent changed it) or a failure", async () => {
  const a = fromAccount(getPlan(), new Date());
  const next = { ...a.plan, items: [] };
  const sent = [];
  const answer = (status, body) => async (path, b) => (sent.push([path, b]), { status, body });
  assert.deepEqual(await saveToAccount(a, next, "− 01001", answer(200, { version: 5 })), { version: 5 });
  assert.deepEqual(sent[0], ["/api/v1/edit_plan", { plan_id: ACCT, ops: [{ type: "replace_items", items: [] }], expect_version: 4, message: "− 01001" }]);
  assert.equal(await saveToAccount(a, next, "x", answer(409, { code: "version_conflict", current_version: 6 })), "conflict");
  assert.equal(await saveToAccount(a, next, "x", answer(409, { code: "something_else" })), "refused"); // only version_conflict reloads
  assert.equal(await saveToAccount(a, next, "x", answer(422, { code: "invalid_ops" })), "refused");
  assert.equal(await saveToAccount(a, next, "x", answer(401, { code: "auth_required" })), "signedOut");
  assert.equal(await saveToAccount(a, next, "x", answer(404, { code: "plan_not_found" })), "gone");
  // too many calls, a server error, no network: try again later, after Retry-After or 1 s doubling
  const later = (status, extra = {}, tries) => saveToAccount(a, next, "x", async () => ({ status, body: null, ...extra }), tries);
  assert.deepEqual(await later(429, { retryAfter: 3 }), { retry: 3000 });
  assert.deepEqual(await saveToAccount(a, next, "x", answer(429, { retry_after_seconds: 2 })), { retry: 2000 });
  assert.deepEqual(await later(503, {}, 0), { retry: 1000 });
  assert.deepEqual(await later(0, {}, 2), { retry: 4000 });
  assert.deepEqual(await later(500, {}, 10), { retry: 30000 });
  assert.deepEqual(await saveToAccount(a, a.plan, "x", answer(500, null)), { version: 4 }); // nothing to send
  // the history message is cut to the api's 200 characters
  await saveToAccount(a, next, "m".repeat(300), answer(200, { version: 5 }));
  assert.equal(sent.at(-1)[1].message, "m".repeat(200));
  assert.equal(sent.length, 8);
});

test("limits as the api's: spans up to 6, targets up to 100, item ids up to 32; an account import's target is whole", async () => {
  const p = cleanPlan({ start_term: "2027-autumn", ects_target: 80, items: [item("x".repeat(32), "01001", "2027-autumn", { span_periods: 7 }), item("i2", "01002", "2027-autumn", { span_periods: 6 })] });
  assert.equal(p.ects_target, 80); // an agent's target shows as it is
  assert.deepEqual(p.items.map((i) => [i.item_id, i.span_periods]), [["x".repeat(32), undefined], ["i2", 6]]);
  assert.equal(cleanPlan({ ...p, ects_target: 101 }).ects_target, 30);
  const sent = [];
  await importToAccount(newLocal({ ...plan(), ects_target: 22.5 }, "a", "new", 0), "Mine", async (path, body) => (sent.push(body), { status: 200, body: { plan_id: ACCT } }));
  assert.equal(sent[0].from_plan_json.ects_target, 23);
});

test("start options: the next autumn and spring terms; a course is placed in its next term, never before the plan's first term", () => {
  assert.deepEqual(mainTerms("2027-spring", 5), ["2027-spring", "2027-autumn", "2028-spring", "2028-autumn", "2029-spring"]);
  const now = new Date(2026, 11, 14); // the coming term is spring 2027
  assert.equal(nextOfferedTerm(["autumn"], now), "2027-autumn");
  assert.equal(nextOfferedTerm(["autumn", "spring"], now, "2025-autumn"), "2027-spring"); // an intake in the past changes nothing
  assert.equal(nextOfferedTerm(["spring"], now, "2027-autumn"), "2028-spring"); // a plan that starts later: no earlier than that
  assert.equal(nextOfferedTerm([], now, "2027-autumn"), "2027-autumn");
});

test("two tabs: nothing either of them did is lost, and both come to the same plan", () => {
  const v = (label, at) => ({ plan: { ...BLANK, title: label }, label, at });
  const local = (versions, cursor = versions.length - 1) => ({ v: 1, active: "p", plans: [{ id: "p", versions, cursor }] });
  const BLANK = { title: "", programme: null, start_term: "2026-autumn", ects_target: 30, items: [] };
  const labels = (s) => s.plans[0].versions.map((x) => x.label).join() + ` ${s.plans[0].cursor}`;
  const o = v("o", 1);
  // The other tab went on from what this one shows: just take it.
  let m = mergeStore(local([o]), local([o, v("a", 2)]));
  assert.deepEqual([labels(m.store), m.changed, m.kept], ["o,a 1", true, false]);
  // Both changed it at the same time: the older change is kept in the history, on both sides alike.
  const mine = local([o, v("a", 2)]);
  const theirs = local([o, v("b", 3)]);
  m = mergeStore(mine, theirs);
  assert.deepEqual([labels(m.store), m.changed, m.kept], ["o,a,b 2", true, true]);
  const other = mergeStore(theirs, mine);
  assert.deepEqual([labels(other.store), other.changed, other.kept], ["o,a,b 2", false, false]);
  assert.deepEqual(mergeStore(m.store, other.store), { store: other.store, changed: false, kept: false }); // and then it is quiet
  // An undo in the other tab shows here too.
  m = mergeStore(local([o, v("a", 2)]), local([o, v("a", 2)], 0));
  assert.deepEqual([labels(m.store), m.changed, m.kept], ["o,a 0", true, false]);
  // Each tab keeps the plan it has open; a plan deleted elsewhere is gone, and the next one opens.
  const two = { v: 1, active: "q", plans: [local([o]).plans[0], { id: "q", versions: [o], cursor: 0 }] };
  assert.equal(mergeStore(local([o]), two).store.active, "p");
  assert.equal(mergeStore(local([o]), two).changed, false);
  m = mergeStore(local([o]), { ...two, plans: [two.plans[1]] });
  assert.deepEqual([m.store.active, m.store.plans.length, m.changed], ["q", 1, true]);
  // Never more versions than are kept.
  const many = Array.from({ length: MAX_VERSIONS }, (_, n) => v(`v${n}`, n + 10));
  m = mergeStore(local([o, v("a", 5)]), local(many));
  assert.equal(m.store.plans[0].versions.length, MAX_VERSIONS);
  assert.equal(m.store.plans[0].versions.at(-2).label, "a");
});
