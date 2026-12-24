// Local study plans (PLAN-01…12, ACC-01; 02-architecture §3.2): up to 5 plans in localStorage, in the same JSON
// shape as validate_plan's `plan_json`, each with its own version snapshots for undo and redo (PLAN-10).
// Pure: no framework, no clock, no storage of its own (callers pass `now` and a Storage), so node:test loads it
// directly (tests/plan.test.mjs). Checks (clashes, prerequisites, ECTS targets) are never re-implemented here:
// they come from validate_plan (OPS-02). Term arithmetic below is only for drawing the timeline.

export type Status = "planned" | "enrolled" | "passed" | "failed";
export type Item = {
  item_id: string;
  code: string;
  start_term: string;
  span_periods?: number | null;
  status: Status;
  grade?: number | null;
  suggested?: boolean;
};
/** The master's thesis (PLAN-13): the semester it starts in, and 30, 32.5 or 35 ECTS. */
export type Thesis = { start_term: string; ects: 30 | 32.5 | 35 };
/** What a plan holds besides courses, as the api's `PlanExtras`: a key is there only when the plan has one. */
export type Extras = { thesis?: Thesis | null };
export type Plan = Extras & {
  title: string;
  programme?: string | null;
  start_term: string;
  ects_target: number;
  items: Item[];
};
/** An edit_plan op as validate_plan's `fix_ops` gives it. */
export type FixOp = { type: "add" | "remove" | "update"; code?: string | null; item_id?: string | null; start_term?: string | null };
export type Version = { plan: Plan; label: string; at: number };
/** One local plan: its snapshots, the one shown (`cursor`), and view settings that are not part of the plan. */
export type LocalPlan = { id: string; versions: Version[]; cursor: number; until?: string | null; summer?: boolean; account_id?: string };
export type Store = { v: 1; active: string | null; plans: LocalPlan[] };

export const KEY = "plans";
export const BACKUP_KEY = "plans-backup"; // data we couldn't read, or are about to drop, is kept here first
export const DELETED_KEY = "plans-deleted"; // only read to remove it: before 2027 the last deleted or discarded plan
export const MAX_PLANS = 5;
export const MAX_VERSIONS = 50;
export const MAX_ITEMS = 100;
export const STATUSES: readonly Status[] = ["planned", "enrolled", "passed", "failed"];
export const GRADES: readonly number[] = [12, 10, 7, 4, 2, 0, -3];
export const THESIS_ECTS: readonly Thesis["ects"][] = [30, 32.5, 35];
export const PERIODS = ["autumn", "jan", "spring", "jun", "jul", "aug"] as const;
export const TERM = /^([1-9]\d{3})-(autumn|jan|spring|jun|jul|aug)$/;
const CODE = /^[A-Z0-9]{1,10}$/;
const ITEM_ID = /^[\w-]{1,32}$/; // as the api's item ids (an agent's may be longer than ours)
const MAX_SPAN = 6; // the api's limit: a longer span is left out, so the course's own is used

// --- terms ----------------------------------------------------------------------------------

/** Position on one timeline (consecutive periods differ by 1), as backend domain/terms.py. */
export function ordinal(term: string): number {
  const m = TERM.exec(term);
  if (!m) return NaN;
  const i = PERIODS.indexOf(m[2] as (typeof PERIODS)[number]);
  return (i === 0 ? Number(m[1]) : Number(m[1]) - 1) * 6 + i;
}

export function fromOrdinal(n: number): string {
  const start = Math.floor(n / 6);
  const i = n - start * 6;
  return `${i === 0 ? start : start + 1}-${PERIODS[i]}`;
}

export const addTerms = (term: string, n: number) => fromOrdinal(ordinal(term) + n);
export const period = (term: string) => term.slice(5);
export const isMain = (term: string) => period(term) === "autumn" || period(term) === "spring";
/** Autumn + January, or spring + June to August (PLAN-05): the unit the ECTS target is checked on. */
export const semesterOf = (term: string) => Math.floor(ordinal(term) / 6) * 2 + (PERIODS.indexOf(period(term) as (typeof PERIODS)[number]) >= 2 ? 1 : 0);

/**
 * The terms an item occupies (PLAN-12, ADR-003): consecutive periods, except that a course of 26+ weeks (a multiple
 * of 13) starting in autumn or spring steps through the 13-week periods only.
 */
export function spanTerms(start: string, span: number, durationWeeks?: number | null): string[] {
  const n = Math.max(1, span || 1);
  const mainOnly = !!durationWeeks && durationWeeks >= 26 && durationWeeks % 13 === 0 && isMain(start);
  const out = [start];
  while (out.length < n) out.push(addTerms(out.at(-1)!, mainOnly ? (period(out.at(-1)!) === "autumn" ? 2 : 4) : 1));
  return out;
}

/** The term a new plan starts in: the coming autumn, or the coming spring once autumn has begun. */
export function defaultStart(now: Date): string {
  const y = now.getFullYear();
  return now.getMonth() < 8 ? `${y}-autumn` : `${y + 1}-spring`;
}

/** The next `count` autumn and spring terms from `first` on (the start options). */
export function mainTerms(first: string, count: number): string[] {
  const out: string[] = [];
  for (let n = 0; out.length < count; n++) if (isMain(addTerms(first, n))) out.push(addTerms(first, n));
  return out;
}

/** The term running on `now`'s date (January is "jan", February to May "spring", September to December "autumn"). */
export function termAt(now: Date): string {
  const m = now.getMonth();
  return `${now.getFullYear()}-${m === 0 ? "jan" : m < 5 ? "spring" : m === 5 ? "jun" : m === 6 ? "jul" : m === 7 ? "aug" : "autumn"}`;
}

/**
 * The terms the timeline draws: from the plan's start through its last occupied term, `until`, and at least one
 * academic year. July and August only when asked for (`summer`) or when an item uses them.
 */
export function timeline(plan: Plan, ends: string[], until?: string | null, summer?: boolean): string[] {
  if (plan.thesis) ends = [...ends, plan.thesis.start_term];
  const first = ordinal(plan.start_term);
  let last = Math.max(first + (period(plan.start_term) === "autumn" ? 3 : 1), ...ends.map(ordinal).filter((n) => !Number.isNaN(n)), until ? ordinal(until) : -Infinity);
  if (summer && last % 6 >= 2) last = Math.floor(last / 6) * 6 + 5; // through August of that year
  const out: string[] = [];
  const used = new Set(ends);
  for (let n = Math.min(first, ...ends.map(ordinal).filter((x) => !Number.isNaN(x))); n <= last; n++) {
    const t = fromOrdinal(n);
    if ((period(t) === "jul" || period(t) === "aug") && !summer && !used.has(t)) continue;
    out.push(t);
  }
  return out;
}

// --- validation of untrusted plan data (localStorage, imports, links) ------------------------

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");

/** The extras in untrusted plan JSON: only the keys that hold something valid, so a plan without any is as before. */
export function cleanExtras(raw: Extras | Record<string, unknown>): Extras {
  const t = raw.thesis as Partial<Record<keyof Thesis, unknown>> | null | undefined;
  const start = typeof t?.start_term === "string" ? t.start_term.trim().toLowerCase() : "";
  return TERM.test(start) && isMain(start) && THESIS_ECTS.includes(t?.ects as Thesis["ects"]) ? { thesis: { start_term: start, ects: t!.ects as Thesis["ects"] } } : {};
}

/** A plan from untrusted JSON (storage, a file, a link), cleaned; null when it isn't a plan at all. */
export function cleanPlan(raw: unknown): Plan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.items)) return null;
  const ids = new Set<string>();
  const items: Item[] = [];
  for (const x of r.items.slice(0, MAX_ITEMS)) {
    if (!x || typeof x !== "object") continue;
    const i = x as Record<string, unknown>;
    const code = typeof i.code === "string" ? i.code.trim().toUpperCase() : "";
    const start = typeof i.start_term === "string" ? i.start_term.trim().toLowerCase() : "";
    if (!CODE.test(code) || !TERM.test(start)) continue;
    let id = typeof i.item_id === "string" && ITEM_ID.test(i.item_id) && !ids.has(i.item_id) ? i.item_id : "";
    if (!id) id = nextId(ids);
    ids.add(id);
    const item: Item = { item_id: id, code, start_term: start, status: STATUSES.includes(i.status as Status) ? (i.status as Status) : "planned" };
    if (Number.isInteger(i.span_periods) && (i.span_periods as number) >= 1 && (i.span_periods as number) <= MAX_SPAN) item.span_periods = i.span_periods as number;
    if (GRADES.includes(i.grade as number)) item.grade = i.grade as number;
    if (i.suggested === true) item.suggested = true;
    items.push(item);
  }
  const startRaw = typeof r.start_term === "string" ? r.start_term.trim().toLowerCase() : "";
  const earliest = items.map((i) => i.start_term).sort((a, b) => ordinal(a) - ordinal(b))[0];
  const extras = cleanExtras(r);
  const start = TERM.test(startRaw) ? startRaw : (earliest ?? extras.thesis?.start_term);
  if (!start) return null; // no start, no items and no thesis: nothing to place on a timeline
  const target = Number(r.ects_target);
  return {
    title: text(r.title, 120),
    programme: text(r.programme, 80) || null,
    start_term: start,
    ects_target: Number.isFinite(target) && target >= 1 && target <= 100 ? Math.round(target * 2) / 2 : 30, // the api's range
    items,
    ...extras,
  };
}

function nextId(taken: Iterable<string>): string {
  let max = 0;
  for (const id of taken) {
    const m = /^i(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `i${max + 1}`;
}

/** A fresh item id for `plan` (i1, i2, … like validate_plan's own). */
export const newItemId = (plan: Plan) => nextId(plan.items.map((i) => i.item_id));

/** The plan without grades: what checks and JSON exports carry (PLAN-01). */
export function stripGrades(plan: Plan): Plan {
  return {
    ...plan,
    items: plan.items.map((x) => {
      const i = { ...x };
      delete i.grade;
      return i;
    }),
  };
}

/**
 * The plan as a copy of someone else's starts (SHR-03): every course planned, no grades. A failed attempt goes when the
 * course is in the plan again, because the double would tell that it was failed. `suggested` and the thesis stay.
 * Numbered afresh, because a gap in the ids would tell it too. As the api's `without_results`.
 */
export function asCopy(plan: Plan): Plan {
  const kept = plan.items.filter((i, n) => i.status !== "failed" || !plan.items.some((o, m) => o.code === i.code && (o.status !== "failed" || m > n)));
  return { ...plan, items: stripGrades({ ...plan, items: kept }).items.map((i, n) => ({ ...i, item_id: `i${n + 1}`, status: "planned" })) };
}

/** What the owner puts in a link besides the plan itself (SHR-01), both off unless they turn it on. */
export type LinkChoices = { status?: boolean; grades?: boolean };
/** The plan as a link with these choices holds it. Grades bring the status with them, as in make_plan_link. */
export const forLink = (plan: Plan, { status, grades }: LinkChoices = {}): Plan => (grades ? plan : status ? stripGrades(plan) : asCopy(plan));

/**
 * The edit_plan ops that put a local plan's grades back on its account copy: create_plan(from_plan_json) refuses
 * grades (an agent's JSON must never carry them), so a signed-in import sends the plan without them and
 * then this one batch (PLAN-01). Item ids are kept by create_plan, so they still match.
 */
export const gradeOps = (plan: Plan) =>
  plan.items.filter((i) => i.grade != null).map((i) => ({ type: "update" as const, item_id: i.item_id, grade: i.grade as number }));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A same-origin POST of a signed-in tool: its JSON answer, or null when it failed. */
/** Whether a plan was kept in the account; "signedOut": the session ended, so trying again can't work. */
export type Kept = boolean | "signedOut";

/**
 * Imports a local plan into the signed-in account (PLAN-01): create_plan without grades, then the grades in one
 * edit_plan. `accountId` is the account plan once it exists: the caller stores it on the local plan, so a retry (after
 * a failed grades call, or a copy another tab saved back) sends only the grades again and never a second plan.
 * `done`: the account has the whole plan and the local copy may go.
 * shortcut: a create_plan whose answer is lost still leaves the local plan without `account_id`, so a retry makes a
 * second account plan; an idempotency key on create_plan would close that.
 */
export async function importToAccount(local: LocalPlan, title: string, call: ToolCall): Promise<{ accountId: string | null; done: Kept }> {
  const plan = current(local);
  let accountId = local.account_id ?? null;
  if (!accountId) {
    // An account plan's target is whole ECTS (create_plan refuses 22.5).
    const made = await call("/api/v1/create_plan", { title, from_plan_json: { ...stripGrades(plan), ects_target: Math.round(plan.ects_target) } });
    if (made.status !== 200 || typeof made.body?.plan_id !== "string") return { accountId: null, done: made.status === 401 && "signedOut" };
    accountId = made.body.plan_id;
  }
  const ops = gradeOps(plan);
  if (!ops.length) return { accountId, done: true };
  const graded = await call("/api/v1/edit_plan", { plan_id: accountId, ops });
  return { accountId, done: graded.status === 401 ? "signedOut" : graded.status === 200 };
}

// --- account plans in the planner (signed in; 02-architecture §3.2, §6) ------------------------

/** A plan in get_me's list. */
export type AccountSummary = { plan_id: string; title_untrusted: string };
/** An open account plan: the plan as the account has it (`version`), open requests and who changed it last. */
export type AccountPlan = { id: string; version: number; plan: Plan; pending: { id: string; action: unknown }[]; by: "assistant" | "mcp" | null };

/** One entry of the plan switcher: local plans first, then the account's (`key` "acct:<id>"), each labelled by where it lives. `untitled`: the words for a plan without a name. */
export const planChoices = (local: LocalPlan[], account: AccountSummary[], untitled: string) => [
  ...local.map((p) => ({ key: p.id, title: current(p).title || untitled, account: false })),
  ...account.map((p) => ({ key: `acct:${p.plan_id}`, title: p.title_untrusted || untitled, account: true })),
];

/**
 * get_plan(history=true)'s answer as the planner's plan (grades included: the owner's own, PLAN-03); null when it
 * isn't one. `pending`: the open requests (AGT-08). `by`: who made the newest version, when not the student in the web.
 */
export function fromAccount(raw: unknown, now: Date): AccountPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown> & { history?: { actor_kind?: unknown }[]; pending_approvals?: { approval_id?: unknown; action?: unknown }[] };
  const items = Array.isArray(r.items) ? r.items : [];
  // An account plan may have no start term: the earliest item's, or the coming one for an empty plan.
  const plan = cleanPlan({ title: r.title_untrusted, programme: r.programme_untrusted, start_term: r.start_term ?? (items.length ? null : defaultStart(now)), ects_target: r.ects_target, items, thesis: r.thesis });
  if (typeof r.plan_id !== "string" || !Number.isInteger(r.version) || !plan) return null;
  const by = r.history?.[0]?.actor_kind;
  return {
    id: r.plan_id,
    version: r.version as number,
    plan,
    pending: (r.pending_approvals ?? []).flatMap((a) => (typeof a.approval_id === "string" && UUID.test(a.approval_id) ? [{ id: a.approval_id, action: a.action }] : [])),
    by: by === "assistant" || by === "mcp" ? by : null,
  };
}

/**
 * The edit_plan ops that turn the account's `saved` plan into `next`: changed title, target, programme or first term, then the whole item list
 * (item ids kept; a span over the api's limit left out), then the thesis. An empty title is never sent (the api refuses it).
 */
export function accountOps(saved: Plan, next: Plan): object[] {
  const meta = {
    ...(next.title && next.title !== saved.title ? { title: next.title } : {}),
    ...(next.ects_target !== saved.ects_target ? { ects_target: Math.round(next.ects_target) } : {}),
    // The MSc programme picker (PLAN-13): an empty programme removes it.
    ...((next.programme ?? "") !== (saved.programme ?? "") ? { programme: next.programme ?? "" } : {}),
    ...(next.start_term !== saved.start_term ? { start_term: next.start_term } : {}),
  };
  const items = JSON.stringify(next.items) === JSON.stringify(saved.items) ? null : next.items.map(({ span_periods, ...i }) => (span_periods != null && span_periods <= MAX_SPAN ? { ...i, span_periods } : i));
  const { thesis } = next;
  const moved = thesis?.start_term !== saved.thesis?.start_term || thesis?.ects !== saved.thesis?.ects;
  return [
    ...(Object.keys(meta).length ? [{ type: "set_meta", ...meta }] : []),
    ...(items ? [{ type: "replace_items", items }] : []),
    ...(moved ? [thesis ? { type: "set_thesis", ...thesis } : { type: "remove_thesis" }] : []),
  ];
}

/** A same-origin POST of a signed-in tool: the status (0 when offline), the JSON answer and any Retry-After (seconds). */
export type ToolCall = (path: string, body: object) => Promise<{ status: number; body: Record<string, unknown> | null; retryAfter?: number }>;

/** How a save ended: the new version, or why not. `retry`: wait that many ms, then send the latest state again. */
export type Saved = { version: number } | { retry: number } | "conflict" | "signedOut" | "gone" | "refused";

/**
 * Saves the planner's change to an account plan: one edit_plan against the version the planner shows. "conflict": the
 * plan changed since (an agent, the assistant, another tab); "gone": deleted elsewhere; "refused": the api won't take
 * the change. Too many calls, a server error or no network: `retry` after Retry-After, else 1 s doubling per `tries`.
 */
export async function saveToAccount(a: AccountPlan, next: Plan, message: string, call: ToolCall, tries = 0): Promise<Saved> {
  const ops = accountOps(a.plan, next);
  if (!ops.length) return { version: a.version };
  const r = await call("/api/v1/edit_plan", { plan_id: a.id, ops, expect_version: a.version, message: message.slice(0, 200) || null });
  if (r.status === 200 && Number.isInteger(r.body?.version)) return { version: r.body!.version as number };
  if (r.status === 409 && r.body?.code === "version_conflict") return "conflict";
  if (r.status === 401) return "signedOut";
  if (r.status === 404) return "gone";
  if (r.status === 0 || r.status === 429 || r.status >= 500) {
    const after = r.retryAfter ?? Number(r.body?.retry_after_seconds);
    return { retry: after > 0 ? after * 1000 : Math.min(1000 * 2 ** tries, 30_000) };
  }
  return "refused";
}

// --- edits ----------------------------------------------------------------------------------

/**
 * Applies edit_plan ops (an issue's `fix_ops`) to a plan: one call is one undo step. An op on an item that is
 * gone, or an add with a bad code or term, is skipped, like a remove of a missing item in edit_plan.
 */
export function applyOps(plan: Plan, ops: FixOp[], spans: Record<string, number | null | undefined> = {}): Plan {
  let items = plan.items.slice();
  for (const op of ops) {
    if (op.type === "add" && op.code && CODE.test(op.code) && op.start_term && TERM.test(op.start_term) && items.length < MAX_ITEMS) {
      const item: Item = { item_id: nextId(items.map((i) => i.item_id)), code: op.code, start_term: op.start_term, status: "planned" };
      if (spans[op.code]) item.span_periods = spans[op.code];
      items.push(item);
    } else if (op.type === "remove") {
      items = items.filter((i) => i.item_id !== op.item_id);
    } else if (op.type === "update" && op.start_term && TERM.test(op.start_term)) {
      items = items.map((i) => (i.item_id === op.item_id ? { ...i, start_term: op.start_term! } : i));
    }
  }
  return { ...plan, items };
}

// --- the store: plans, versions, undo/redo ----------------------------------------------------

export const current = (p: LocalPlan) => p.versions[p.cursor].plan;
export const canUndo = (p: LocalPlan) => p.cursor > 0;
export const canRedo = (p: LocalPlan) => p.cursor < p.versions.length - 1;

/** A new local plan with `plan` as version 1. */
export function newLocal(plan: Plan, id: string, label: string, now: number): LocalPlan {
  return { id, versions: [{ plan, label, at: now }], cursor: 0 };
}

/** `plan` as the next version: anything that was undone is dropped (as in any editor); at most MAX_VERSIONS kept. */
export function commit(p: LocalPlan, plan: Plan, label: string, now: number): LocalPlan {
  const versions = [...p.versions.slice(0, p.cursor + 1), { plan, label, at: now }].slice(-MAX_VERSIONS);
  return { ...p, versions, cursor: versions.length - 1 };
}

/**
 * "Add to plan" (the course page and Explore's one-tap + Plan): `code` as a planned item in `term` of plan `planId`,
 * or of a new plan (`fresh`: its id, title and version label) when there is no such plan. The changed plan becomes
 * the active one. Null when a new plan is needed but MAX_PLANS exist.
 */
export function addCourse(store: Store, planId: string | null, code: string, term: string, label: string, fresh: { id: string; title: string; label: string }, now: number): { store: Store; planId: string; created: boolean } | null {
  let next = store;
  let local = store.plans.find((p) => p.id === planId);
  const created = !local;
  if (!local) {
    if (store.plans.length >= MAX_PLANS) return null;
    local = newLocal({ title: fresh.title, programme: null, start_term: term, ects_target: 30, items: [] }, fresh.id, fresh.label, now);
    next = { ...store, plans: [...store.plans, local] };
  }
  const plan = current(local);
  const updated = commit(local, { ...plan, items: [...plan.items, { item_id: newItemId(plan), code, start_term: term, status: "planned" }] }, label, now);
  return { store: { ...next, active: updated.id, plans: next.plans.map((p) => (p.id === updated.id ? updated : p)) }, planId: updated.id, created };
}

/** The terms a course can still be taken in: twelve from the first that has not begun, 3-week periods too, but never before `from` (a plan's first term). */
export function comingTerms(now: Date, from?: string): string[] {
  const next = addTerms(termAt(now), 1);
  const start = from && ordinal(from) > ordinal(next) ? from : next;
  return Array.from({ length: 12 }, (_, n) => addTerms(start, n));
}

/** The first coming term the course runs in, by its offered periods; the first autumn or spring when DTU names none. */
export function nextOfferedTerm(periods: string[], now: Date, from?: string): string {
  const terms = comingTerms(now, from);
  return terms.find((t) => periods.includes(period(t))) ?? terms.find(isMain)!;
}

export const undo = (p: LocalPlan): LocalPlan => (canUndo(p) ? { ...p, cursor: p.cursor - 1 } : p);
export const redo = (p: LocalPlan): LocalPlan => (canRedo(p) ? { ...p, cursor: p.cursor + 1 } : p);

/**
 * "Go back to this" (PLAN-10): a copy of that version becomes the newest one. Nothing is lost: what was undone stays, before
 * the version that was open, so Undo goes to that one.
 */
export function restore(p: LocalPlan, index: number, label: string, now: number): LocalPlan {
  const v = p.versions[index];
  if (!v) return p;
  const versions = [...p.versions.slice(0, p.cursor), ...p.versions.slice(p.cursor + 1), p.versions[p.cursor], { plan: v.plan, label, at: now }].slice(-MAX_VERSIONS);
  return { ...p, versions, cursor: versions.length - 1 };
}

export const emptyStore = (): Store => ({ v: 1, active: null, plans: [] });

export const STORE_VERSION = 1;

/**
 * Brings stored data written by an older version of this planner up to STORE_VERSION; null when it can't (corrupt,
 * or written by a newer version: never guess at a future schema, keep it untouched instead).
 * shortcut: v1 is the only schema so far; the one step is "no `v` but a plans array" (pre-release data). Add a step
 * here per future version, with a test.
 */
export function migrate(data: unknown): Partial<Store> | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.v === undefined && Array.isArray(d.plans)) return { ...d, v: 1 } as Partial<Store>;
  return d.v === STORE_VERSION ? (d as Partial<Store>) : null;
}

/**
 * The store from its JSON. `unreadable` is true when there was something that isn't a store (corrupt or from a
 * newer version); `dropped` when some plans or versions didn't validate and were left out. In both cases the caller
 * keeps the raw text in BACKUP_KEY before anything is written. At most MAX_PLANS are kept.
 */
export function parseStore(raw: string | null): { store: Store; unreadable: boolean; dropped: boolean } {
  if (raw === null) return { store: emptyStore(), unreadable: false, dropped: false };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { store: emptyStore(), unreadable: true, dropped: false };
  }
  const d = migrate(data);
  if (!d || !Array.isArray(d.plans)) return { store: emptyStore(), unreadable: true, dropped: false };
  const plans: LocalPlan[] = [];
  let dropped = d.plans.length > MAX_PLANS;
  for (const p of d.plans) {
    if (!p || typeof p.id !== "string" || !Array.isArray(p.versions) || plans.some((x) => x.id === p.id)) {
      dropped = true;
      continue;
    }
    const versions: Version[] = [];
    for (const v of p.versions.slice(-MAX_VERSIONS)) {
      const plan = cleanPlan(v?.plan);
      if (plan) versions.push({ plan, label: text(v.label, 120), at: Number(v.at) || 0 });
      else dropped = true;
    }
    if (!versions.length) continue;
    const cursor = Number.isInteger(p.cursor) ? Math.min(Math.max(p.cursor, 0), versions.length - 1) : versions.length - 1;
    const account = typeof p.account_id === "string" && UUID.test(p.account_id) ? { account_id: p.account_id } : {};
    plans.push({ id: p.id.slice(0, 40), versions, cursor, until: typeof p.until === "string" && TERM.test(p.until) ? p.until : null, summer: p.summer === true, ...account });
    if (plans.length === MAX_PLANS) break;
  }
  const active = plans.some((p) => p.id === d.active) ? d.active! : (plans[0]?.id ?? null);
  const unreadable = plans.length === 0 && d.plans.length > 0;
  return { store: { v: 1, active, plans }, unreadable, dropped: dropped && !unreadable };
}

/**
 * What another tab saved (`theirs`), with the open plan of this tab and nothing of `mine` lost: a version that is on this
 * screen and that the other tab never saw is kept in the plan's history, the newest one is shown. Both tabs come to the
 * same result, so they do not answer each other. `changed`: the open plan looks different now; `kept`: it holds a version
 * of this tab that is no longer the one shown.
 */
export function mergeStore(mine: Store, theirs: Store): { store: Store; changed: boolean; kept: boolean } {
  const same = (a: Version, b: Version) => a.at === b.at && a.label === b.label;
  let kept = false;
  const plans = theirs.plans.map((p) => {
    const old = mine.plans.find((x) => x.id === p.id);
    const shown = old?.versions[old.cursor];
    if (!shown || p.versions.some((v) => same(v, shown))) return p;
    const now = p.versions[p.cursor];
    const upTo = p.versions.slice(0, p.cursor);
    const [first, last] = shown.at > now.at || (shown.at === now.at && shown.label > now.label) ? [now, shown] : [shown, now];
    if (p.id === mine.active && last === now) kept = true;
    const versions = [...upTo, first, last].slice(-MAX_VERSIONS);
    return { ...p, versions, cursor: versions.length - 1 };
  });
  const active = plans.some((p) => p.id === mine.active) ? mine.active : theirs.active;
  const shownIn = (s: Store) => {
    const p = s.plans.find((x) => x.id === active);
    return p && p.versions[p.cursor];
  };
  const store = { ...theirs, active, plans };
  const [was, is] = [shownIn(mine), shownIn(store)];
  return { store, changed: !!mine.active && (active !== mine.active || !was || !is || !same(was, is)), kept };
}

/** Keeps a store that could not be read (one slot, the latest). False when storage refuses. */
export function backup(storage: Pick<Storage, "setItem">, raw: string): boolean {
  try {
    storage.setItem(BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

/** A deleted plan is gone: empties the copy that earlier versions kept. Only when there is one, so nothing is written otherwise. */
export function forgetDeleted(storage: Pick<Storage, "getItem" | "removeItem">): void {
  try {
    if (storage.getItem(DELETED_KEY) !== null) storage.removeItem(DELETED_KEY);
  } catch {
    // storage blocked: nothing is kept there either
  }
}

/** Facts of the plans' courses (title, slots) kept for reading a plan offline. */
export const COURSES_KEY = "plan-courses";

/** After a deletion: the kept facts name no course that is in none of the plans left (nor in their earlier versions). */
export function forgetCourses(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">, left: readonly LocalPlan[]): void {
  const codes = new Set(left.flatMap((p) => p.versions.flatMap((v) => v.plan.items.map((i) => i.code))));
  try {
    const kept = Object.entries(JSON.parse(storage.getItem(COURSES_KEY) ?? "{}") ?? {}).filter(([code]) => codes.has(code));
    if (kept.length) storage.setItem(COURSES_KEY, JSON.stringify(Object.fromEntries(kept)));
    else storage.removeItem(COURSES_KEY);
  } catch {
    // storage blocked, or a broken cache: the next answer writes it anew
  }
}

/** Written by a newer planner than this code (a `v` above STORE_VERSION): read-only here, never written over. */
export function isNewer(raw: string | null): boolean {
  try {
    const v = raw === null ? undefined : JSON.parse(raw)?.v;
    return typeof v === "number" && v > STORE_VERSION;
  } catch {
    return false;
  }
}

/**
 * Reads the store, backing up anything unreadable or partly dropped first so a later save can't destroy it.
 * `newer`: the data comes from a newer version; the caller must not save at all (the backup is only a safety net).
 */
export function loadStore(storage: Pick<Storage, "getItem" | "setItem">): { store: Store; unreadable: boolean; dropped: boolean; newer: boolean } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(KEY);
  } catch {
    return { store: emptyStore(), unreadable: false, dropped: false, newer: false }; // storage blocked: the planner works for this visit only
  }
  const out = parseStore(raw);
  const newer = isNewer(raw);
  if ((out.unreadable || out.dropped) && raw !== null && !newer) backup(storage, raw);
  return { ...out, newer };
}

/**
 * Writes the store. When the browser's quota is full, older versions are dropped (the current plans always
 * survive) and it tries again. False when it still can't write (private mode, storage blocked).
 */
export function saveStore(storage: Pick<Storage, "setItem">, store: Store): boolean {
  for (const keep of [MAX_VERSIONS, 10, 1]) {
    const trimmed: Store = { ...store, plans: store.plans.map((p) => trim(p, keep)) };
    try {
      storage.setItem(KEY, JSON.stringify(trimmed));
      return true;
    } catch {
      // quota or blocked: retry smaller
    }
  }
  return false;
}

function trim(p: LocalPlan, keep: number): LocalPlan {
  if (p.versions.length <= keep) return p;
  const from = Math.max(0, Math.min(p.cursor, p.versions.length - keep));
  const versions = p.versions.slice(from, from + keep);
  return { ...p, versions, cursor: p.cursor - from };
}

// --- plan links (02-architecture §5.1: `…/plan/import#v1.<base64url(deflate(json))>`) ---------------

const MAX_COMPRESSED = 4 * 1024;
const MAX_INFLATED = 64 * 1024;

/**
 * The plan in a plan link (or just its `v1.<payload>`), decoded in the browser: the fragment never reaches a server.
 * Null when it isn't a plan link or is over the caps. The result is untrusted and goes through cleanPlan.
 */
export async function decodeLink(link: string): Promise<Plan | null> {
  const payload = link.trim().split("#").at(-1) ?? "";
  if (!payload.startsWith("v1.")) return null;
  const b64 = payload.slice(3).replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]*$/.test(b64) || (b64.length * 3) / 4 > MAX_COMPRESSED) return null;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  for (const format of ["deflate", "deflate-raw"] as const) {
    try {
      const json = await inflate(bytes, format);
      if (json !== null) return cleanPlan(JSON.parse(json));
    } catch {
      // try the next format
    }
  }
  return null;
}

async function inflate(bytes: Uint8Array, format: "deflate" | "deflate-raw"): Promise<string | null> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_INFLATED) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

/** Whether pasted text is a plan link (or its `v1.…` part) rather than plan JSON or a studieplan. */
export const isPlanLink = (input: string) => /(^|#)v1\./.test(input.trim()) && !input.trim().startsWith("{");

/**
 * A pasted plan link or plan JSON (an export of this planner, or an agent's `plan_json`), as it was written: a link
 * holds the status and grades its owner put in it (SHR-01). A plan added from a link goes through `asCopy`.
 */
export async function readImport(input: string): Promise<Plan | null> {
  const s = input.trim();
  if (!s) return null;
  if (isPlanLink(s)) return decodeLink(s);
  try {
    const data = JSON.parse(s);
    return cleanPlan(data?.plan_json ?? data); // also accepts get_shared_plan's and validate_plan's wrappers
  } catch {
    return null;
  }
}
