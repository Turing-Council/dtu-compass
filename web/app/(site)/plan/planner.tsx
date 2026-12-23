"use client";

import { CircleCheck, Cloud, HardDrive, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { type AssistantEvent, AssistantLauncher, type AssistantStrings } from "@/components/assistant-launcher";
import { undoTarget } from "@/lib/assistant";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { IconSwap } from "@/components/motion/icon-swap";
import { Magnetic } from "@/components/motion/magnetic";
import { ProgressButton } from "@/components/motion/progress-button";
import { useConfirm } from "@/components/motion/use-confirm";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  type AccountPlan,
  type AccountSummary,
  accountOps,
  addTerms,
  asCopy,
  backup,
  canRedo,
  canUndo,
  cleanPlan,
  DELETED_KEY,
  commit,
  importToAccount,
  isPlanLink,
  current,
  defaultStart,
  KEY,
  type LocalPlan,
  loadStore,
  mainTerms,
  MAX_PLANS,
  newItemId,
  newLocal,
  nextOfferedTerm,
  ordinal,
  parseStore,
  type Plan,
  planChoices,
  type PostTool,
  fromAccount,
  readImport,
  redo,
  restore,
  saveStore,
  saveToAccount,
  type Store,
  stripGrades,
  type ToolCall,
  undo,
} from "@/lib/plan";
import { type Checked, checkPlan, courseInfo, type Failed, parsePaste, planLink, type Template, templatePlan, templates } from "./actions";
import { DISMISSED_KEY, type Me, progress, remember, REVIEWED_KEY, showSetup } from "@/lib/onboarding";
import { Board } from "./board";
import { ProgrammeFields, ProgressCard } from "./programme";
import { intakeName, type Programme, START_OPTIONS } from "@/lib/programme";
import { Setup } from "./setup";
import { BTN, BTN_PRIMARY, ectsText, FIELD, fill, type Info, issueText, plural, type S, SELECT, summary, termName } from "./shared";
import EXAMPLE from "@/lib/example-plan.json";

const INFO_KEY = "plan-courses"; // course titles and slots, so a plan still reads well offline
const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;
/** `key`: the plan (as posted) the result is for, so a result is never taken for another plan's. */
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited"; key?: string };

/** Starts the student can pick: the next autumn and spring terms from today. */
const starts = (now: Date) => mainTerms(defaultStart(now), START_OPTIONS);

/** The planner (PLAN-01…12): plan store, undo/redo, checks, start options and export. `mode="import"`: /plan/import. */
export default function Planner({ s, a: as, locale, mode, programmes, onReady }: { s: S; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes: Programme[]; onReady?: () => void }) {
  const [store, setStore] = useState<Store | null>(null);
  const [flags, setFlags] = useState({ unreadable: false, saveFailed: false, frozen: false, newer: false, addFailed: false });
  const [info, setInfo] = useState<Info>({});
  const [starting, setStarting] = useState(false);
  const [check, setCheck] = useState<Check>({ result: null, state: "idle" });
  const [online, setOnline] = useState(0); // bumps when the browser comes back online: run the checks again
  const [said, say] = useState(""); // the live region: what an action just did (moves, removals, fixes)
  // Signed in (PLAN-01): the account's plans (null signed out or without web sign-in) and the open one, edited in memory
  // like a local plan (its undo steps) and saved through edit_plan after every change. `sync`: how the last save or
  // load went, for one plan (`id`) or for none in particular (null); its note shows only next to that plan.
  const [acct, setAcct] = useState<Account | null>(null);
  const [setupOk, setSetupOk] = useState(false); // "Get set up" may show (not dismissed, the tour out of the way)
  const [, setReviewed] = useState(false); // re-renders once the review prompt is copied (the flag lives in localStorage)
  // `undo`: "Assistant changed… · Undo" (AGT-08): what Undo restores (`to`), offered while the plan is at version `at`.
  const [open, setOpen] = useState<{ a: AccountPlan; local: LocalPlan; undo?: { to: number; at: number } } | null>(null);
  const [sync, setSync] = useState<{ id: string | null; state: SyncState; tries?: number; wait?: number } | null>(null);
  const [kick, setKick] = useState(0); // a save ended: look again for changes made meanwhile
  const turnBase = useRef<{ id: string; version: number } | null>(null); // the open plan when the assistant's turn began
  const area = useRef<HTMLDivElement>(null);
  const inflight = useRef(false);
  const creating = useRef(false);
  const fetched = useRef(new Set<string>());
  const focusTitle = useRef(false);
  const claimTitle = () => {
    const want = focusTitle.current;
    focusTitle.current = false;
    return want;
  };
  const seq = useRef(0);
  const prefix = locale === "da" ? "/da" : "";
  const tn = useCallback((t: string) => termName(t, locale), [locale]);

  // Load the plans and the course cache (localStorage is only readable after hydration); follow other tabs.
  useEffect(() => {
    const { store: loaded, unreadable, newer } = loadStore(localStorage);
    setStore(loaded); // eslint-disable-line react-hooks/set-state-in-effect
    // Saved by a newer planner: read-only here (no saves at all), so that version's data survives this one.
    setFlags((f) => ({ ...f, unreadable: unreadable && !newer, frozen: newer, newer }));
    onReady?.();
    setSetupOk(showSetup(localStorage, sessionStorage));
    try {
      setInfo(JSON.parse(localStorage.getItem(INFO_KEY) ?? "{}") ?? {});
    } catch {
      // a broken cache is only a cache
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const next = parseStore(e.newValue);
      // Another tab wrote something this version can't fully read (a newer planner, say): take nothing from it and
      // stop saving here, or the next save would overwrite it.
      if (next.unreadable || next.dropped) setFlags((f) => ({ ...f, frozen: true }));
      else setStore(next.store);
    };
    const onOnline = () => setOnline((n) => n + 1);
    // Back from the AI's tab (it connected, imported a plan): "Get set up" re-reads the account. Same as loadAccount.
    const onVisible = () => document.visibilityState === "visible" && void readMe().then((me) => me && setAcct(me));
    addEventListener("storage", onStorage);
    addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      removeEventListener("storage", onStorage);
      removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onReady]);

  // A layout effect: the store is written in the same commit that draws it, before paint, so a reload (or a closed tab)
  // right after an edit that is already on screen never loses it (a passive effect could still be pending then).
  useLayoutEffect(() => {
    if (!store || flags.frozen) return;
    const failed = !saveStore(localStorage, store);
    setFlags((f) => (f.saveFailed === failed ? f : { ...f, saveFailed: failed })); // eslint-disable-line react-hooks/set-state-in-effect
  }, [store, flags.frozen]);

  async function loadAccount() {
    const me = await readMe();
    // Only a good answer replaces the list: a blip must not sign the planner out (and unmount the assistant mid-turn).
    if (me) setAcct(me);
    return me?.plans ?? null;
  }
  /**
   * Opens an account plan as the account has it now. With a `note`, or `reload`, it is a reload (after a conflict, a
   * refusal, an Undo): it replaces the plan only while that plan is still the open one, and the note says why.
   */
  const load = useCallback(
    async (id: string, note?: SyncState, reload = !!note) => {
      const r = await call("/api/v1/get_plan", { plan_id: id, history: true });
      const a = r.status === 200 ? fromAccount(r.body, new Date()) : null;
      if (!a) return setSync({ id: null, state: "unavailable" });
      const fresh = { a, local: newLocal(a.plan, a.id, s.fromAccount, Date.now()) };
      setOpen((o) => (reload && o?.a.id !== id ? o : fresh));
      setSync(note ? { id, state: note } : null);
      if (!reload) setStarting(false);
    },
    [s.fromAccount],
  );
  // Local plans draw at once; signed in, the newest-changed account plan opens when the account answers.
  useEffect(() => {
    void readMe().then(async (me) => {
      setAcct(me);
      if (mode === "plan" && me?.plans[0]) await load(me.plans[0].plan_id);
    });
  }, [mode, load]);

  const dirty = !!open && accountOps(open.a.plan, current(open.local)).length > 0;
  // Every change to the open account plan (edits, undo, restore) goes to edit_plan against the version shown, 400 ms
  // after the last one (the api allows 5 writes a second, shared with the assistant and agents), one call at a time.
  useEffect(() => {
    if (!open || !dirty || inflight.current) return;
    const mine = sync?.id === open.a.id ? sync : null;
    if (mine?.state === "signedOut") return; // nothing can be saved until the student signs in again
    const { a, local } = open;
    const next = current(local);
    const timer = setTimeout(async () => {
      inflight.current = true;
      if (mine?.state !== "retry") setSync({ id: a.id, state: "saving" });
      const res = await saveToAccount(a, next, local.versions[local.cursor].label, call, mine?.tries ?? 0);
      inflight.current = false;
      setKick((k) => k + 1);
      if (typeof res === "object" && "version" in res) {
        setSync((st) => (st?.id === a.id ? null : st));
        // Changes made meanwhile stay on top: only the saved state and its version move.
        return setOpen((o) => (o?.a.id === a.id ? { ...o, a: { ...o.a, version: res.version, plan: next, by: null } } : o));
      }
      if (typeof res === "object") return setSync({ id: a.id, state: "retry", tries: (mine?.tries ?? 0) + 1, wait: res.retry });
      if (res === "conflict" || res === "refused") return load(a.id, res);
      if (res === "signedOut") return setSync({ id: a.id, state: "signedOut" });
      // "gone": deleted elsewhere; the account's newest plan opens instead
      setOpen((o) => (o?.a.id === a.id ? null : o));
      const plans = await loadAccount();
      if (plans?.[0]) await load(plans[0].plan_id);
      setSync({ id: null, state: "gone" });
    }, mine?.state === "retry" ? (mine.wait ?? 1000) : 400);
    return () => clearTimeout(timer);
  }, [open, dirty, sync, kick, online, load]);

  // Leaving with a change not yet in the account: the browser asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  /**
   * The assistant's turn: at its start, note the open plan's version; after each of its plan writes, reload the open
   * plan and offer Undo back to before the assistant's changes. A request it filed for approval changes no version:
   * the banner's approval link shows instead. The reload is dropped when the plan has an unsaved edit (its save meets
   * the conflict and says so: acctConflict), is no longer open, or already shows a newer version (an older reply).
   */
  async function onAssistant(e: AssistantEvent) {
    if (e.type === "start") {
      turnBase.current = open ? { id: open.a.id, version: open.a.version } : null;
      return;
    }
    void loadAccount(); // a plan it created or renamed shows in the switcher
    const base = turnBase.current;
    if (!base || open?.a.id !== base.id) return;
    const r = await call("/api/v1/get_plan", { plan_id: base.id, history: true });
    const a = r.status === 200 ? fromAccount(r.body, new Date()) : null;
    if (!a) return;
    const to = undoTarget(base.version, r.body?.history);
    // The Undo offer goes in with the reload, in one update: there is no Undo for a reload that wasn't applied.
    setOpen((o) =>
      o?.a.id !== a.id || o.a.version > a.version || accountOps(o.a.plan, current(o.local)).length > 0
        ? o
        : { a, local: newLocal(a.plan, a.id, s.fromAccount, Date.now()), undo: to === null ? undefined : { to, at: a.version } },
    );
  }
  /** Undo: restore_plan_version back to before the assistant's changes, against the version it made (expect_version). */
  async function undoAssistant(id: string, u: { to: number; at: number }) {
    setOpen((o) => o && { ...o, undo: undefined });
    area.current?.focus(); // the bar goes away: focus stays in the plan
    const r = await call("/api/v1/restore_plan_version", { plan_id: id, version: u.to, expect_version: u.at });
    await load(id, r.status === 200 ? undefined : "refused", true); // a reload: never reopens a plan left meanwhile
    if (r.status === 200) say(s.assistantUndone);
  }

  /** Before the open account plan is replaced by another: true when nothing is unsaved, or the student lets it go. */
  const leave = () => !dirty || confirm(s.unsavedLeave);

  const inBrowser = store?.plans.find((p) => p.id === store.active) ?? null;
  const active = open?.local ?? inBrowser;
  const plan = active ? current(active) : null;
  // Grades stay in this browser: everything posted to the server is the plan without them (PLAN-01, PLAN-03).
  const shared = useMemo(() => (plan ? stripGrades(plan) : null), [plan]);
  const sharedKey = shared ? JSON.stringify(shared) : "";

  // Course details for codes we don't know yet (once per code per visit).
  const missing = plan ? [...new Set(plan.items.map((i) => i.code))].filter((c) => !info[c]).join(",") : "";
  useEffect(() => {
    const list = missing.split(",").filter((c) => c && !fetched.current.has(c));
    if (!list.length) return;
    list.forEach((c) => fetched.current.add(c));
    void courseInfo(list).then(
      (res) => {
        if (isFailed(res)) {
          list.forEach((c) => fetched.current.delete(c));
          return;
        }
        setInfo((old) => {
          const next = { ...old, ...Object.fromEntries(res.map((c) => [c.code, c])) };
          try {
            localStorage.setItem(INFO_KEY, JSON.stringify(Object.fromEntries(Object.entries(next).slice(-300))));
          } catch {
            // cache only
          }
          return next;
        });
      },
      () => list.forEach((c) => fetched.current.delete(c)),
    );
  }, [missing, online]);

  // PLAN-05: validate_plan after every change, debounced; a stale answer is dropped.
  useEffect(() => {
    if (!sharedKey) return;
    const id = ++seq.current;
    setCheck((c) => ({ ...c, state: "busy" })); // eslint-disable-line react-hooks/set-state-in-effect
    const timer = setTimeout(async () => {
      const res = await checkPlan(JSON.parse(sharedKey)).catch((): Failed => ({ error: "unavailable" }));
      if (id !== seq.current) return;
      if (!isFailed(res)) setCheck({ result: res, state: "idle", key: sharedKey });
      else if (res.error === "limited") setCheck((c) => ({ ...c, state: "limited" }));
      else setCheck((c) => ({ ...c, state: navigator.onLine ? "paused" : "offline" }));
    }, 400);
    return () => clearTimeout(timer);
  }, [sharedKey, online]);

  const isOpen = !!open;
  const setActive = useCallback(
    (fn: (p: LocalPlan) => LocalPlan) => {
      if (isOpen) setOpen((o) => o && { ...o, local: fn(o.local) });
      else setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === st.active ? fn(p) : p)) } : st));
    },
    [isOpen],
  );
  const edit = useCallback((fn: (p: Plan) => Plan, label: string) => setActive((p) => commit(p, fn(current(p)), label, Date.now())), [setActive]);

  /** The switcher: a key from planChoices. */
  function pick(key: string) {
    if (!leave()) return;
    if (key.startsWith("acct:")) return void load(key.slice(5));
    setOpen(null);
    setStore((st) => st && { ...st, active: key });
  }

  /** Deletes the open account plan (delete_plan: the owner's own web call applies at once) and opens the next one. */
  async function deleteAccount(id: string) {
    const r = await call("/api/v1/delete_plan", { plan_id: id });
    if (r.status !== 200 && r.status !== 404) return setSync({ id: null, state: "unavailable" });
    say(s.deleted); // only now: the hold itself said "Deleting…"
    setOpen(null);
    const plans = await loadAccount();
    if (plans?.[0]) await load(plans[0].plan_id);
  }

  /** Signed in, a new plan goes to the account (create_plan, then any grades, as an import does) and opens. */
  async function addToAccount(p: Plan, label: string): Promise<boolean> {
    if (creating.current || !leave()) return false; // a second click while the first is on its way
    creating.current = true;
    try {
      const { accountId, done } = await importToAccount(newLocal(p, "new", label, Date.now()), p.title || s.untitled, postJson);
      if (!accountId) {
        setSync({ id: null, state: "unavailable" });
        return false;
      }
      focusTitle.current = true;
      await loadAccount();
      await load(accountId);
      // The grades didn't make it: they wait on the open plan as an unsaved change and go with the next save.
      if (!done) setOpen((o) => (o?.a.id === accountId ? { ...o, local: commit(o.local, withGrades(current(o.local), p), label, Date.now()) } : o));
      return true;
    } finally {
      creating.current = false;
    }
  }

  /** Adds a plan and saves it at once. False (and an error on screen) when the browser won't store it. */
  function addPlan(p: Plan, label: string): boolean | Promise<boolean> {
    if (acct) return addToAccount(p, label);
    if (!store || store.plans.length >= MAX_PLANS) return false;
    if (flags.frozen) {
      setFlags((f) => ({ ...f, addFailed: true }));
      return false;
    }
    const local = newLocal(p, crypto.randomUUID(), label, Date.now());
    const next = { ...store, active: local.id, plans: [...store.plans, local] };
    if (!saveStore(localStorage, next)) {
      setFlags((f) => ({ ...f, addFailed: true }));
      return false;
    }
    setFlags((f) => ({ ...f, addFailed: false }));
    focusTitle.current = true;
    setStore(next);
    setStarting(false);
    return true;
  }

  // Undo / redo from the keyboard, except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setActive(e.shiftKey ? redo : undo);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [setActive]);

  if (!store || acct === undefined) return null; // the loader's placeholder stays until here
  const full = acct ? acct.plans.length >= acct.max : store.plans.length >= MAX_PLANS;

  const note = (text: string) => <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{text}</p>;
  const notes = (
    <div role="status">
      {flags.unreadable && note(s.unreadable)}
      {flags.newer ? note(s.newerStore) : flags.frozen && note(s.otherTab)}
      {flags.saveFailed && note(s.saveFailed)}
      {flags.addFailed && !flags.frozen && note(s.saveError)}
      {sync && NOTES[sync.state] && (sync.id === null || sync.id === open?.a.id) && (
        <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">
          {s[NOTES[sync.state]!]}
          {sync.state === "signedOut" && (
            <>
              {" "}
              <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`} className="text-link underline">
                {s.signInAgain}
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );

  if (mode === "import") return <ImportLink s={s} locale={locale} tn={tn} prefix={prefix} full={full} onAdd={addPlan} notes={notes} />;

  // PLAN-01: a signed-in student chooses, per local plan, to import it into the account or discard it.
  const account = !flags.frozen && (
    <AccountImport
      s={s}
      signedIn={!!acct}
      plans={store.plans}
      onImported={async (id) => {
        await loadAccount();
        if (leave()) await load(id);
      }}
      onLink={(id, accountId) => setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === id ? { ...p, account_id: accountId } : p)) } : st))}
      onRemove={(id) => setStore((st) => (st ? { ...st, plans: st.plans.filter((p) => p.id !== id), active: st.active === id ? (st.plans.find((p) => p.id !== id)?.id ?? null) : st.active } : st))}
      onDiscard={() => backup(localStorage, JSON.stringify(store), DELETED_KEY)}
    />
  );

  // Signed in, the assistant (AGT-06) with the open account plan as its page context.
  const assistant = as && acct && <AssistantLauncher s={as} locale={locale} planId={open?.a.id} onEvent={onAssistant} />;
  // Signed in, "Get set up" (PLAN-08): the open account plan counts too, so a first course added here ticks step 2 at once.
  const steps = acct && setupOk ? progress({ ...acct, plans: [...acct.plans, { item_count: open ? current(open.local).items.length : 0 }] }, localStorage) : null;
  const empty = !active || !plan || starting;
  // The card goes away (dismissed, or its last step done): focus moves to the plan, not to <body>.
  const toPlan = () => (area.current ?? document.getElementById("start-import"))?.focus();
  const setup = steps?.next && (
    <Setup
      s={s}
      prefix={prefix}
      steps={steps}
      next={steps.next}
      empty={empty}
      onReviewed={() => {
        remember(localStorage, REVIEWED_KEY);
        // Let "Copied" show before the step ticks (and the card may close).
        setTimeout(() => {
          setReviewed(true);
          toPlan();
        }, 1200);
      }}
      onDismiss={() => {
        remember(localStorage, DISMISSED_KEY);
        setSetupOk(false);
        toPlan();
      }}
    />
  );
  // `assistant` and `account` keep their places in both views: the conversation and the import message survive a switch.
  // What an action just did; outside both views, so a message survives the switch (the last plan deleted).
  const live = (
    <p aria-live="polite" className="sr-only">
      {said}
    </p>
  );
  if (empty) {
    return (
      <>
        {live}
        {assistant}
        {setup}
        {account}
        {notes}
        <Start s={s} locale={locale} tn={tn} prefix={prefix} full={full} setup={!!setup} programmes={programmes} onCreate={addPlan} onCancel={active ? () => setStarting(false) : undefined} />
      </>
    );
  }

  // PLAN-13: progress in the plan's MSc programme comes with the check (validate_plan `requirements`); a programme with
  // no rules for this intake says so. `req.programme` guards against the previous plan's answer while the next one loads.
  const covered = programmes.some((p) => p.code === plan.programme);
  const requirements = check.result?.requirements ?? null;
  const req = requirements?.programme === plan.programme ? requirements : null;
  const firstTerm = plan.start_term;
  /** "+ Plan" in the requirements: the term is chosen as Explore's "+ Plan" does, the next one the course runs in. */
  function addFromProgramme(code: string, periods: string[]) {
    const term = nextOfferedTerm(periods, new Date(), firstTerm); // the rules count only items from the intake on
    edit((p) => ({ ...p, items: [...p.items, { item_id: newItemId(p), code, start_term: term, status: "planned" }] }), `+ ${code} · ${tn(term)}`);
    say(fill(s.added, { code, term: tn(term) }));
  }

  return (
    <>
      {live}
      {assistant}
      {setup}
      {account}
      <div className="mt-6 outline-none" ref={area} tabIndex={-1}>
        {notes}
        {open && (open.a.by || open.a.pending.length > 0) && (
          <div role="status" className="mb-4 flex flex-col gap-1 rounded-lg border border-border-strong bg-glass px-4 py-3 text-caption font-normal">
            {/* Undo only while the plan is still as the assistant left it: an edit since moves the version on. */}
            {open.undo && open.undo.at === open.a.version && !dirty ? (
              <p className="flex flex-wrap items-center gap-2">
                {s.assistantChanged}
                <button type="button" className={LINK_BTN} onClick={() => open.undo && undoAssistant(open.a.id, open.undo)}>
                  {s.undoAssistant}
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    setOpen((o) => o && { ...o, undo: undefined });
                    area.current?.focus();
                  }}
                >
                  {s.dismiss}
                </button>
              </p>
            ) : (
              open.a.by && <p>{open.a.by === "assistant" ? s.byAssistant : s.byAgent}</p>
            )}
            {open.a.pending.length > 0 && (
              <p>
                {plural(s, "pending", open.a.pending.length)}{" "}
                <a href={`${prefix}/approvals${open.a.pending.length === 1 ? `/${open.a.pending[0]}` : ""}`} className="text-link underline">
                  {s.review}
                </a>
              </p>
            )}
          </div>
        )}
        <Toolbar
          s={s}
          store={store}
          active={active}
          plan={plan}
          prefix={prefix}
          claimTitle={claimTitle}
          setStore={setStore}
          setActive={setActive}
          edit={edit}
          onNew={() => setStarting(true)}
          full={full}
          choices={planChoices(store.plans, acct?.plans ?? [])}
          pick={pick}
          account={open && { saving: dirty, onDelete: () => deleteAccount(open.a.id) }}
          info={info}
          check={check}
          locale={locale}
          programmes={programmes}
        />
        {covered && !req && check.result && check.state === "idle" && check.key === sharedKey && note(s.prog_uncovered)}
        {req && <ProgressCard key={`${active.id}:${plan.programme}`} s={s} locale={locale} req={req} items={plan.items} onAdd={addFromProgramme} />}
        <Board
          s={s}
          locale={locale}
          plan={plan}
          local={active}
          info={info}
          setInfo={setInfo}
          check={check}
          edit={edit}
          say={say}
          setView={(v) => setActive((p) => ({ ...p, ...v }))}
          tn={tn}
          undo={{ can: canUndo(active), run: () => setActive(undo) }}
        />
      </div>
    </>
  );
}

type SyncState = "saving" | "retry" | "signedOut" | "gone" | "refused" | "conflict" | "unavailable";
/** The note each state shows (saving: the toolbar's status line says it). */
const NOTES: Partial<Record<SyncState, string>> = {
  retry: "acctRetry",
  signedOut: "acctSignedOut",
  gone: "acctGone",
  refused: "acctRefused",
  conflict: "acctConflict",
  unavailable: "acctUnavailable",
};

/** `plan` with the grades `from` has for the same items (an account plan created from `from`, whose grades call failed). */
const withGrades = (plan: Plan, from: Plan): Plan => ({
  ...plan,
  items: plan.items.map((i) => {
    const grade = from.items.find((x) => x.item_id === i.item_id)?.grade;
    return grade != null ? { ...i, grade } : i;
  }),
});

/** A same-origin POST with the session cookie (CSRF: the api checks Sec-Fetch-Site / Origin). */
const call: ToolCall = async (path, body) => {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    const retryAfter = Number(r.headers.get("retry-after")) || undefined;
    return { status: r.status, body: await r.json().catch(() => null), retryAfter };
  } catch {
    return { status: 0, body: null };
  }
};
/** get_me as the planner uses it: "Get set up"'s fields plus the plan list and the plan limit. */
type Account = Me & { plans: AccountSummary[]; max: number };
/** The signed-in student's plans (get_me); null when signed out or the api has no web sign-in (AUTH_ENABLED off). */
async function readMe(): Promise<Account | null> {
  const r = await call("/api/v1/get_me", {});
  return r.status === 200 && Array.isArray(r.body?.plans)
    ? { plans: r.body.plans as Account["plans"], max: Number(r.body.max_plans) || 20, agent_connected: r.body.agent_connected === true }
    : null;
}
/** The parsed answer, or null when it failed. */
const postJson: PostTool = async (path, body) => {
  const r = await call(path, body);
  return r.status === 200 ? r.body : null;
};

/**
 * Signed in with plans in this browser (PLAN-01): per plan, "Import as new plan" (create_plan from the plan without
 * grades, then one edit_plan that puts the grades back: lib/plan.ts importToAccount) or "Discard". Nothing happens
 * without a click; the local copy is removed only after the account has the whole plan. Once the account plan exists
 * its id stays on the local plan, so a retry never creates a second one. One action at a time (no double import).
 */
function AccountImport({
  s,
  signedIn,
  plans,
  onImported,
  onLink,
  onRemove,
  onDiscard,
}: {
  s: S;
  signedIn: boolean;
  plans: LocalPlan[];
  onImported: (accountId: string) => void;
  onLink: (id: string, accountId: string) => void;
  onRemove: (id: string) => void;
  onDiscard: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null); // the plan being imported
  const [msg, setMsg] = useState("");
  const box = useRef<HTMLElement>(null);
  if (!signedIn || (plans.length === 0 && !msg)) return null;

  async function importPlan(p: LocalPlan) {
    if (busy) return; // one at a time
    const title = current(p).title || s.untitled;
    setBusy(p.id);
    const { accountId, done } = await importToAccount(p, title, postJson);
    setBusy(null);
    setMsg(fill(done ? s.imported : s.importFailed, { title }));
    if (done) onRemove(p.id);
    else if (accountId) onLink(p.id, accountId); // a retry only sends the grades again
    if (done && accountId) onImported(accountId); // it shows up in the planner from the account at once
  }

  function discard(p: LocalPlan) {
    setMsg(fill(s.discardedPlan, { title: current(p).title || s.untitled }));
    onDiscard(); // the last discarded plan can still be recovered by hand, like a deleted one
    onRemove(p.id);
    box.current?.focus(); // its row (and the button that had focus) is gone; the message below says what happened
  }

  return (
    <section ref={box} tabIndex={-1} className="mt-6 rounded-lg border border-border-strong bg-card p-4 outline-none md:p-5">
      {plans.length > 0 && (
        <>
          <h2 className="text-[1.125rem] leading-7 font-semibold">{s.accountH}</h2>
          <p className="mt-1 text-caption font-normal text-muted-foreground">{s.accountLead}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">{current(p).title || s.untitled}</span>
                {busy && busy !== p.id ? (
                  // Another plan is importing: one at a time (a ProgressButton has no disabled state).
                  <button type="button" className={BTN_PRIMARY} disabled>
                    {s.importToAccount}
                  </button>
                ) : (
                  <ProgressButton pending={busy === p.id} pendingLabel={s.importing} doneLabel="" className="h-11 px-5 text-body" onClick={() => importPlan(p)}>
                    {s.importToAccount}
                  </ProgressButton>
                )}
                <HoldButton
                  className={`${buttonVariants({ variant: "destructive" })} max-md:min-h-11 pointer-coarse:min-h-11`}
                  disabled={busy !== null}
                  onConfirm={() => discard(p)}
                  strings={{ label: s.holdDiscard, hint: fill(s.discardConfirm, { title: current(p).title || s.untitled }), holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.discarded }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      <p role="status" className="mt-2 text-caption font-normal empty:hidden">
        {msg}
      </p>
    </section>
  );
}

/** Plan name and undo/redo/history always; switcher, settings and export under "Plan options" on phones. */
function Toolbar({
  s,
  store,
  active,
  plan,
  prefix,
  claimTitle,
  setStore,
  setActive,
  edit,
  onNew,
  full,
  choices,
  pick,
  account,
  info,
  check,
  locale,
  programmes,
}: {
  s: S;
  store: Store;
  active: LocalPlan;
  plan: Plan;
  prefix: string;
  claimTitle: () => boolean;
  setStore: (st: Store) => void;
  setActive: (fn: (p: LocalPlan) => LocalPlan) => void;
  edit: (fn: (p: Plan) => Plan, label: string) => void;
  onNew: () => void;
  full: boolean;
  choices: ReturnType<typeof planChoices>;
  pick: (key: string) => void;
  /** The open plan is an account plan (not saved in this browser). */
  account: { saving: boolean; onDelete: () => Promise<void> } | null;
  info: Info;
  check: Check;
  locale: "en" | "da";
  programmes: Programme[];
}) {
  const [title, setTitle] = useState(plan.title);
  const [link, setLink] = useState<{ url: string; msg: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkDone, linkConfirm] = useConfirm();
  const [options, setOptions] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    setTitle(plan.title); // eslint-disable-line react-hooks/set-state-in-effect
    setLink(null); // a link is for the version it was made from
  }, [plan.title, active.id, active.cursor]);
  useEffect(() => {
    if (claimTitle()) heading.current?.focus(); // a new plan was just added: start from its name
  }, [active.id, claimTitle]);

  function rename() {
    const next = title.trim().slice(0, 120);
    if (next && next !== plan.title) edit((p) => ({ ...p, title: next }), `“${next}”`);
    else setTitle(plan.title);
  }

  async function copyLink() {
    if (linkBusy) return;
    setLinkBusy(true);
    const res = await planLink(stripGrades(plan)).catch((): Failed => ({ error: "unavailable" }));
    setLinkBusy(false);
    if (isFailed(res) || !res.fragment) return setLink({ url: "", msg: s.linkFailed });
    const url = `${location.origin}${prefix}/plan/import#${res.fragment}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return setLink({ url, msg: s.copyByHand }); // the link is shown below to copy by hand: no "Copied"
    }
    setLink({ url, msg: s.copied });
    linkConfirm();
  }

  function download() {
    // PLAN-01: exported JSON never includes grades.
    const blob = new Blob([JSON.stringify(stripGrades(plan), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(plan.title || "plan").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "plan"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /**
   * "Hold to delete plan" (T12) confirmed: the menu closes and focus goes to the next plan's name, or the start card's
   * heading. Never a field: a held Enter's key repeat would land in it (and submit "Start blank").
   */
  async function remove() {
    document.getElementById(`${id}-more`)?.hidePopover();
    const refocus = () => requestAnimationFrame(() => (heading.current?.isConnected ? heading.current : document.getElementById("start-h"))?.focus());
    if (account) {
      await account.onDelete(); // the next plan (or the start card) is on screen only once the account has answered
      return refocus();
    }
    refocus();
    backup(localStorage, JSON.stringify(store), DELETED_KEY); // the last deletion can still be recovered by hand
    const plans = store.plans.filter((p) => p.id !== active.id);
    setStore({ ...store, plans, active: plans[0]?.id ?? null });
  }

  const versions = active.versions;
  const picked = account ? `acct:${active.id}` : active.id;
  const { total, goal, semesters } = summary(plan, active, info, check.result);
  const issues = check.result?.issues ?? [];
  // Courses that clash, counted once per pair (a pair can clash weekly and at the exam).
  const clashes = new Set(issues.filter((i) => i.code === "schedule_clash" || i.code === "exam_clash").map((i) => [i.item_id, ...i.related].sort().join())).size;
  const prereqs = issues.filter((i) => i.code.endsWith("_prereq_missing")).length;
  return (
    <div className="glass flex flex-col gap-5 rounded-lg border p-5 max-md:gap-3 max-md:p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4 max-md:gap-x-4 max-md:gap-y-3">
        <Dial s={s} total={total} goal={goal} per={plan.ects_target} semesters={semesters} locale={locale} />
        <div className="mr-auto min-w-0 flex-1 basis-60 max-md:basis-40">
          <p className="label-mono text-muted-foreground max-md:hidden">{s.timeline}</p>
          <h2 ref={heading} tabIndex={-1} className="mt-2 min-w-0 text-h2 outline-none [overflow-wrap:anywhere] max-md:mt-0 max-md:text-[1.375rem] max-md:leading-tight md:text-h1">
            {plan.title || s.untitled}
          </h2>
          {/* The check's verdict in words, an icon of its own shape beside it (never colour alone). */}
          {check.result && (
            <ul className="mt-4 grid divide-y rounded-md border text-caption font-normal sm:w-fit sm:grid-cols-2 sm:divide-x sm:divide-y-0 max-md:mt-3">
              <Verdict warn={prereqs > 0}>{prereqs ? plural(s, "prereqs", prereqs) : s.prereqsOk}</Verdict>
              <Verdict warn={clashes > 0}>{clashes ? plural(s, "clashes", clashes) : s.noClashes}</Verdict>
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${BTN} max-md:hidden`} onClick={() => setActive(undo)} disabled={!canUndo(active)} aria-keyshortcuts="Control+Z Meta+Z">
            <span aria-hidden className="-translate-y-px">↶</span> {s.undo}
          </button>
          <button type="button" className={`${BTN} max-md:hidden`} onClick={() => setActive(redo)} disabled={!canRedo(active)} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">
            <span aria-hidden className="-translate-y-px">↷</span> {s.redo}
          </button>
          <button type="button" className={BTN} popoverTarget={`${id}-history`} aria-haspopup="dialog" onClick={instant}>
            {s.history}
          </button>
          <button type="button" className={`${BTN} lg:hidden`} aria-expanded={options} aria-controls={`${id}-options`} onClick={() => setOptions(!options)}>
            {s.planOptions} <span aria-hidden>{options ? "−" : "+"}</span>
          </button>
        </div>
      </div>
      {/* A native popover: Escape and a click outside close it. Anchored under its trigger and growing from it (T17). */}
      <div id={`${id}-history`} popover="auto" className={`${MENU} w-[min(26rem,calc(100vw-2rem))]`}>
        <p className="label-mono px-2 py-1 text-muted-foreground">{s.history}</p>
        {/* The list scrolls, not the menu: its edge fade (T28) must not fade the menu's own surface. */}
        <ol className="edge-fade-y flex max-h-[min(60vh,32rem)] flex-col gap-px overflow-y-auto">
          {versions
            .map((v, i) => [v, i] as const)
            .reverse()
            .map(([v, i]) => (
              // Concentric with the popover (T23): its radius minus its padding.
              <li key={i} className={`flex min-h-11 items-center gap-3 rounded-inner px-2 py-1 [--pad:--spacing(2)] ${i === active.cursor ? "bg-muted" : ""}`}>
                <span className="min-w-0 flex-1 text-caption font-normal">
                  <span className="label-mono mr-2 tabular-nums">{fill(s.version, { n: i + 1 })}</span>
                  <span className="[overflow-wrap:anywhere]">{v.label}</span>
                </span>
                {i === active.cursor ? (
                  <span className="label-mono text-muted-foreground">{s.current}</span>
                ) : (
                  <button type="button" className={BTN} onClick={() => setActive((p) => restore(p, i, fill(s.restored, { n: i + 1 }), Date.now()))}>
                    {s.restore}
                  </button>
                )}
              </li>
            ))}
        </ol>
      </div>
      <div id={`${id}-options`} className={`${options ? "flex" : "hidden"} flex-col gap-4 lg:flex`}>
        <div className="flex flex-wrap items-end gap-3">
          {choices.length > 1 && (
            <label className="flex min-w-0 flex-col gap-1">
              <span className="label-mono text-muted-foreground">{s.plans}</span>
              <select className={`${SELECT} h-11 max-w-64`} value={picked} title={plan.title || s.untitled} onChange={(e) => pick(e.target.value)}>
                {(choices.some((c) => c.account) ? [false, true] : [null]).map((acct) => {
                  const options = choices
                    .filter((c) => acct === null || c.account === acct)
                    .map((c) => {
                      const title = (c.key === picked ? plan.title : c.title) || s.untitled; // a rename shows before the list is read again
                      return (
                        <option key={c.key} value={c.key} title={title}>
                          {title}
                        </option>
                      );
                    });
                  // Grouped by where the plans live only once the account has some.
                  if (acct === null) return options;
                  return (
                    options.length > 0 && (
                      <optgroup key={String(acct)} label={acct ? s.inAccount : s.inBrowser}>
                        {options}
                      </optgroup>
                    )
                  );
                })}
              </select>
            </label>
          )}
          <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.planTitle}</span>
            <input
              className={FIELD}
              value={title}
              maxLength={120}
              placeholder={s.untitled}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </label>
          <label className="flex w-40 flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.target}</span>
            <select className={`${SELECT} h-11`} value={plan.ects_target} onChange={(e) => edit((p) => ({ ...p, ects_target: Number(e.target.value) }), `ECTS ${e.target.value}`)}>
              {[...new Set([20, 22.5, 25, 27.5, 30, 32.5, 35, plan.ects_target])]
                .filter((n) => !account || Number.isInteger(n)) // an account plan's target is whole ECTS (edit_plan)
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
          </label>
          {programmes.length > 0 && (
            <ProgrammeFields
              row
              s={s}
              programmes={programmes}
              programme={plan.programme ?? null}
              start={plan.start_term}
              onChange={(v) =>
                edit(
                  (p) => ({ ...p, programme: v.programme, start_term: v.start_term }),
                  v.programme === (plan.programme ?? null) ? intakeName(s, v.start_term) : v.programme ? (programmes.find((x) => x.code === v.programme)?.name ?? v.programme) : s.prog_noProgramme,
                )
              }
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Phones: Undo is in the sticky bar, Redo here (one toolbar row). */}
          <button type="button" className={`${BTN} md:hidden`} onClick={() => setActive(redo)} disabled={!canRedo(active)}>
            <span aria-hidden className="-translate-y-px">↷</span> {s.redo}
          </button>
          <ProgressButton tone="secondary" pending={linkBusy} done={linkDone} pendingLabel={s.linkMaking} doneLabel={s.linkCopied} className="h-9 px-3.5 max-md:min-h-11 pointer-coarse:min-h-11" onClick={copyLink}>
            {s.copyLink}
          </ProgressButton>
          <button type="button" className={BTN} onClick={download}>
            {s.download}
          </button>
          <span className="flex-1" />
          <button type="button" className={BTN} onClick={onNew} disabled={full} title={full ? s.full : undefined}>
            + {s.newPlan}
          </button>
          {/* Hick (T9): the rare, destructive action waits in a menu of its own. */}
          <button type="button" className={BTN} popoverTarget={`${id}-more`} aria-haspopup="dialog" onClick={instant}>
            {s.more}
          </button>
          <div id={`${id}-more`} popover="auto" className={`${MENU} w-max max-w-[calc(100vw-2rem)]`}>
            <div className="flex flex-col items-stretch gap-2">
              <HoldButton
                key={active.id} // a fresh button per plan: never still drawn "done" for the next one
                className={`${buttonVariants({ variant: "destructive" })} h-9 max-md:min-h-11 pointer-coarse:min-h-11`}
                onConfirm={() => void remove()}
                strings={{
                  label: s.holdDelete,
                  hint: fill(account ? s.deleteAccountConfirm : s.deleteConfirm, { title: plan.title || s.untitled }),
                  holding: s.holding,
                  cancelled: s.holdCancelled,
                  armed: s.pressAgain,
                  done: account ? s.deleting : s.deleted, // an account plan is gone only once delete_plan answers
                }}
              />
            </div>
          </div>
        </div>
        <div aria-live="polite" className="empty:hidden">
          {link && (
            <div className="flex flex-col gap-2">
              <p className="text-caption font-normal">{link.msg}</p>
              {link.url && (
                <label className="flex flex-col gap-1">
                  <span className="sr-only">{s.linkLabel}</span>
                  <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className={`${FIELD} h-9 font-mono text-caption`} />
                </label>
              )}
            </div>
          )}
        </div>
        <p className="text-caption font-normal text-muted-foreground">{s.noGrades}</p>
      </div>
      {/* PLAN-01: said once a plan exists, every visit. */}
      {/* The card's footer: where the plan lives. */}
      <p aria-live="polite" className="-mx-5 -mb-5 flex items-start gap-3 rounded-b-lg border-t bg-muted/40 px-5 py-3 text-caption font-normal text-muted-foreground max-md:-mx-4 max-md:-mb-4 max-md:px-4 md:-mx-8 md:-mb-8 md:px-8">
        {account ? <Cloud aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /> : <HardDrive aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />}
        <span>{account ? (account.saving ? s.acctSaving : s.savedAccount) : s.saved}</span>
      </p>
    </div>
  );
}

const LINK_BTN = "inline-flex min-h-9 items-center px-1 text-caption text-link underline underline-offset-4 tactile hover:no-underline max-md:min-h-11 pointer-coarse:min-h-11";
/**
 * The toolbar's menus (History, More): `.info-popover` (globals.css) anchors them under their trigger where CSS anchor
 * positioning exists, growing from the trigger's corner (T17); they open towards the left, as their triggers sit at the
 * right. A floating surface, so the layered float shadow (T25).
 */
const MENU = "info-popover origin-top-right rounded-lg border bg-popover p-2 text-popover-foreground shadow-float [position-area:bottom_span-left] data-instant:transition-none";
/** A menu opened from the keyboard appears at once (DESIGN.md: keyboard-opened UI doesn't animate); `detail` 0: no pointer. */
const instant = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.popoverTargetElement?.toggleAttribute("data-instant", e.detail === 0);

let dialDrawn = false;

/**
 * The plan's ECTS against a target: the per-semester target times the semesters shown (not a degree total, which we
 * don't have), labelled as such. A single-colour arc (DESIGN.md); the whole sentence for screen readers and on hover.
 */
function Dial({ s, total, goal, per, semesters, locale }: { s: S; total: number; goal: number; per: number; semesters: number; locale: "en" | "da" }) {
  const c = 2 * Math.PI * 52;
  const f = goal ? Math.min(total / goal, 1) : 0;
  const said = fill(s.dialSr, { n: ectsText(total, locale), target: goal, per, semesters });
  // The arc draws in once per visit, when the first plan shows (T5); later edits and plan switches just set it (T7).
  const arc = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    if (dialDrawn) return;
    dialDrawn = true;
    if (f > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) arc.current?.animate?.({ strokeDashoffset: [c, c * (1 - f)] }, { duration: 600, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first show only
  }, []);
  return (
    <div className="relative grid size-32 shrink-0 place-items-center max-md:hidden" title={said}>
      <svg aria-hidden viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--border-hover)" strokeWidth="7" />
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--link)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} ref={arc} />
      </svg>
      <p className="relative flex flex-col items-center">
        <span className="sr-only">{said}</span>
        <span aria-hidden className="text-h2 font-bold tabular-nums">{ectsText(total, locale)}</span>
        <span aria-hidden className="label-mono text-muted-foreground">{s.dialTarget}</span>
        <span aria-hidden className="label-mono tabular-nums text-muted-foreground">{goal} ECTS</span>
      </p>
    </div>
  );
}

/** The icon crossfades when the verdict flips (T3); the count's digits keep their width as it changes (T21). */
function Verdict({ warn, children }: { warn: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 px-3 py-2 tabular-nums">
      <IconSwap on={!warn} className="size-4 shrink-0" from={<TriangleAlert className="size-4 text-warning" />} to={<CircleCheck className="size-4 text-success" />} />
      {children}
    </li>
  );
}

/** First visit and "New plan": from a programme template, blank, or an import (ACC-01: always a new plan). */
function Start({ s, locale, tn, prefix, full, setup, programmes, onCreate, onCancel }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; setup: boolean; programmes: Programme[]; onCreate: (p: Plan, label: string) => boolean | Promise<boolean>; onCancel?: () => void }) {
  const options = useMemo(() => starts(new Date()), []);
  const [list, setList] = useState<Template[] | "failed" | null>(null);
  const [tpl, setTpl] = useState("");
  const [tplStart, setTplStart] = useState(options.find((t) => t.endsWith("autumn")) ?? options[0]);
  const [blankStart, setBlankStart] = useState(options[0]);
  const [blankProgramme, setBlankProgramme] = useState<string | null>(null); // an MSc programme: its intake replaces the first term
  const [blankTitle, setBlankTitle] = useState("");
  const [preview, setPreview] = useState<{ plan: Plan; warnings: string[]; fromLink: boolean; label: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [file, setFile] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileId = useId();

  useEffect(() => {
    void templates().then(
      (res) => {
        setList(isFailed(res) ? "failed" : res);
        if (!isFailed(res) && res[0]) setTpl(res[0].id);
      },
      () => setList("failed"),
    );
  }, []);

  async function fromTemplate() {
    setBusy(true);
    setMsg("");
    const res = await templatePlan(tpl, tplStart).catch((): Failed => ({ error: "unavailable" }));
    setBusy(false);
    if (isFailed(res)) return setMsg(s.paused);
    setPreview({ plan: res.plan, warnings: [...res.warnings, ...res.itemWarnings], fromLink: false, label: res.title });
  }

  async function fromImport(text: string) {
    setBusy(true);
    setMsg("");
    try {
      const read = await readImport(text);
      const linked = read && isPlanLink(text) ? asCopy(read) : read; // SHR-03; a JSON file is the student's own
      if (linked) return setPreview({ plan: { ...linked, title: linked.title || s.untitled }, warnings: [], fromLink: true, label: s.importH });
      const res = await parsePaste(text).catch((): Failed => ({ error: "unavailable" }));
      if (isFailed(res)) return setMsg(res.error === "limited" ? s.limited : s.paused);
      if (!res.items.length) return setMsg(s.importNone);
      const start = options[0];
      const terms = res.items.map((i) => i.term).filter((t): t is string => !!t).sort((a, b) => ordinal(a) - ordinal(b));
      const items = res.items.map((i, n) => ({ item_id: `i${n + 1}`, code: i.code, start_term: i.term ?? start, status: i.status, ...(i.grade != null ? { grade: i.grade } : {}) }));
      const plan = cleanPlan({ title: s.untitled, start_term: terms[0] ?? start, ects_target: 30, items });
      if (!plan) return setMsg(s.importNone);
      setPreview({ plan, warnings: res.items.some((i) => !i.term) ? [fill(s.pasteNoTerm, { term: tn(start) })] : [], fromLink: false, label: s.importH });
    } finally {
      setBusy(false);
    }
  }

  if (preview) {
    return (
      <Preview
        s={s}
        locale={locale}
        tn={tn}
        plan={preview.plan}
        warnings={preview.warnings}
        fromLink={preview.fromLink}
        full={full}
        onAdd={() => onCreate(preview.plan, preview.label)}
        onCancel={() => setPreview(null)}
      />
    );
  }

  const card = "glass flex min-w-0 flex-col gap-3 rounded-lg border p-5";
  const picked = list && list !== "failed" ? list.find((x) => x.id === tpl) : undefined;
  // The card appears only when there is something to show (templates, or the paused message): never while loading, so the empty case (production until a human approves one) does not move.
  const showCard = list === "failed" || (Array.isArray(list) && list.length > 0);
  return (
    <>
    {!onCancel && <Example s={s} locale={locale} tn={tn} start={tplStart} full={full} onCreate={onCreate} />}
    <section data-tour="plan-start" aria-labelledby="start-h" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="start-h" tabIndex={-1} className="text-[1.375rem] font-semibold leading-tight outline-none">
            {s.startH}
          </h2>
          <p className="mt-1 text-muted-foreground">{s.startLead}</p>
        </div>
        {onCancel && (
          <button type="button" className={BTN} onClick={onCancel}>
            {s.cancel}
          </button>
        )}
      </div>
      {full && note(s.full)}
      <div className={`mt-6 grid gap-4 ${showCard ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {showCard && (
          <div className={card}>
            <h3 className="font-semibold">{s.fromTemplate}</h3>
            <p className="text-caption font-normal text-muted-foreground">{s.fromTemplateHint}</p>
            {list === "failed" || !list ? (
              <p className="text-caption font-normal">{s.paused}</p>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  <span className="label-mono text-muted-foreground">{s.programme}</span>
                  <select className={`${SELECT} h-11 w-full`} value={tpl} onChange={(e) => setTpl(e.target.value)} title={picked?.title}>
                    {list.map((t) => (
                      <option key={t.id} value={t.id} title={t.title}>
                        {t.programme ?? t.title}
                      </option>
                    ))}
                  </select>
                </label>
                {picked && (
                  <p className="text-caption font-normal text-muted-foreground tabular-nums">
                    <span className="text-foreground [overflow-wrap:anywhere]">{picked.title}</span>
                    <br />
                    {fill(s.templateMeta, { n: picked.items, ects: picked.ects, s: picked.suggested })}
                  </p>
                )}
                <TermSelect s={s} tn={tn} options={options} value={tplStart} onChange={setTplStart} />
                <button type="button" className={`${BTN_PRIMARY} mt-auto`} onClick={fromTemplate} disabled={busy || full || !tpl}>
                  {s.preview}
                </button>
              </>
            )}
          </div>
        )}
        <form
          className={card}
          onSubmit={(e) => {
            e.preventDefault();
            onCreate({ title: blankTitle.trim() || s.untitled, programme: blankProgramme, start_term: blankStart, ects_target: 30, items: [] }, s.create);
          }}
        >
          <h3 className="font-semibold">{s.blank}</h3>
          <p className="text-caption font-normal text-muted-foreground">{s.blankHint}</p>
          <label className="flex flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.planTitle}</span>
            <input id="start-blank" className={FIELD} value={blankTitle} maxLength={120} placeholder={s.untitled} onChange={(e) => setBlankTitle(e.target.value)} />
          </label>
          {programmes.length > 0 && (
            <ProgrammeFields
              s={s}
              programmes={programmes}
              programme={blankProgramme}
              start={blankStart}
              onChange={(v) => {
                setBlankProgramme(v.programme);
                setBlankStart(v.programme || options.includes(v.start_term) ? v.start_term : options[0]);
              }}
            />
          )}
          {!blankProgramme && <TermSelect s={s} tn={tn} options={options} value={blankStart} onChange={setBlankStart} />}
          <button type="submit" className={`${BTN} mt-auto h-11 text-body`} disabled={full}>
            {s.blank}
          </button>
        </form>
        <div className={card}>
          <h3 className="font-semibold">{s.importH}</h3>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-normal text-muted-foreground">{s.importHint}</span>
            <span className="text-caption font-normal text-muted-foreground">{s.pastePrivacy}</span>
            <textarea id="start-import" ref={box} rows={4} maxLength={20000} aria-label={s.importLabel} className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-caption text-card-foreground focus-visible:border-ring max-md:text-base" />
          </label>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input
              id={fileId}
              type="file"
              accept="application/json,.json"
              className="peer sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                setFile(f?.name ?? "");
                if (f && f.size < 200_000) void fromImport(await f.text());
              }}
            />
            <label htmlFor={fileId} className={`${BTN} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-ring`}>
              {s.chooseFile}
            </label>
            <span className="min-w-0 truncate text-caption font-normal text-muted-foreground">{file || s.noFile}</span>
          </div>
          <button type="button" className={`${BTN} mt-auto h-11 text-body`} onClick={() => fromImport(box.current?.value ?? "")} disabled={busy || full}>
            {s.preview}
          </button>
        </div>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-caption font-normal">
        {busy ? s.checking : msg}
      </p>
      {/* "Get set up" already leads to /connect. */}
      {!setup && (
        <p className="flex min-h-11 flex-wrap items-center gap-x-1.5 text-caption font-normal text-muted-foreground">
          {s.assistant}
          <a href={`${prefix}/connect`} className="text-link underline">
            {s.assistantLink}
          </a>
        </p>
      )}
    </section>
    </>
  );
}

/**
 * The empty state's example (I-5): one fixed first year of real DTU courses (lib/example-plan.json, checked clash-free
 * by backend/tests/tools/test_example_plan.py), drawn read-only with the same board and labelled "Example". It needs
 * no API call, so it shows when no template is approved (production today) and when the API is down. "Start from
 * this" adds it as a new plan, moved by whole years to the coming autumn; "Start blank" and "Import" go to those forms.
 */
type ExampleData = typeof EXAMPLE;
type ExampleProps = { s: S; locale: "en" | "da"; tn: (t: string) => string; start: string; full: boolean; onCreate: (p: Plan, label: string) => boolean | Promise<boolean> };

// Bundled with the planner (about 1.2 KB gzip), not fetched on demand: a late example board appeared above "Start a
// plan" and pushed it down the page after first paint (a layout shift, e2e plan.spec "nothing moves").
const Example = (props: ExampleProps) => <ExampleBoard {...props} example={EXAMPLE} />;

function ExampleBoard({ s, locale, tn, start, full, onCreate, example }: ExampleProps & { example: ExampleData }) {
  const years = Number(start.slice(0, 4)) - Number(example.plan.start_term.slice(0, 4));
  const plan = useMemo<Plan>(
    () => ({
      title: s.exampleTitle,
      programme: example.plan.programme,
      start_term: addTerms(example.plan.start_term, 6 * years),
      ects_target: example.plan.ects_target,
      items: example.plan.items.map((i) => ({ ...i, status: "planned" as const, start_term: addTerms(i.start_term, 6 * years) })),
    }),
    [s.exampleTitle, years, example],
  );
  const info = useMemo<Info>(
    () =>
      Object.fromEntries(
        Object.entries(example.courses).map(([code, c]) => [
          code,
          { code, title: locale === "da" ? c.title_da : c.title_en, ects: c.ects, slots: c.slots, schedule_groups: c.schedule_groups, periods: c.offered_periods, weeks: c.duration_weeks, span: c.span_periods },
        ]),
      ),
    [locale, example],
  );
  const local = useMemo(() => newLocal(plan, "example", s.exampleLabel, 0), [plan, s.exampleLabel]);
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.focus();
  };
  const noop = () => {};
  return (
    <section aria-labelledby="example-h" className="mt-8">
      <p className="label-mono text-muted-foreground">{s.exampleLabel}</p>
      <h2 id="example-h" className="mt-2 text-[1.375rem] leading-tight font-semibold">
        {s.exampleTitle}
      </h2>
      <p className="mt-1 max-w-2xl text-muted-foreground">{s.exampleLead}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {/* The empty planner's one primary call to action (T13); seen once, never in the daily planner. */}
        <Magnetic>
          <button type="button" className={BTN_PRIMARY} disabled={full} onClick={() => onCreate(plan, s.exampleTitle)}>
            <span data-magnetic-label>{s.startFromThis}</span>
          </button>
        </Magnetic>
        <a href="#start-blank" className={`${BTN} h-11 text-body`} onClick={go("start-blank")}>
          {s.blank}
        </a>
        <a href="#start-import" className={`${BTN} h-11 text-body`} onClick={go("start-import")}>
          {s.importH}
        </a>
      </div>
      <div className="mt-2 rounded-lg border border-dashed p-4 max-md:px-3">
        <Board s={s} locale={locale} plan={plan} local={local} info={info} setInfo={noop} check={{ result: null, state: "idle" }} edit={noop} say={noop} setView={noop} tn={tn} readOnly />
      </div>
    </section>
  );
}

const note = (text: string) => <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{text}</p>;

function TermSelect({ s, tn, options, value, onChange }: { s: S; tn: (t: string) => string; options: string[]; value: string; onChange: (t: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="label-mono text-muted-foreground">{s.startTerm}</span>
      <select className={`${SELECT} h-11`} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((t) => (
          <option key={t} value={t}>
            {tn(t)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** What a plan from a template, a paste, a file or a link contains, checked, before it is added (ACC-01). */
function Preview({
  s,
  locale,
  tn,
  plan,
  warnings,
  fromLink,
  full,
  onAdd,
  onCancel,
}: {
  s: S;
  locale: "en" | "da";
  tn: (t: string) => string;
  plan: Plan;
  warnings: string[];
  fromLink: boolean;
  full: boolean;
  onAdd: () => unknown;
  onCancel?: () => void;
}) {
  const [checked, setChecked] = useState<Checked | "failed" | null>(null);
  const [adding, setAdding] = useState(false); // signed in, it goes to the account first (create_plan, then grades)
  useEffect(() => {
    void checkPlan(stripGrades(plan)).then((r) => setChecked(isFailed(r) ? "failed" : r), () => setChecked("failed"));
  }, [plan]);
  const terms = [...new Set(plan.items.map((i) => i.start_term))].sort((a, b) => ordinal(a) - ordinal(b));
  const found = checked && checked !== "failed" ? checked.issues.filter((i) => i.severity !== "info") : [];
  const errors = found.filter((i) => i.severity === "error").length;
  return (
    <section aria-labelledby="preview-h" className="glass mt-8 rounded-lg border p-5">
      <p className="label-mono text-muted-foreground">{s.previewH}</p>
      {fromLink && (
        <p className="mt-3 flex gap-2 rounded-md border border-dashed px-3 py-2 text-caption font-normal">
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
          {s.fromLink}
        </p>
      )}
      <h2 id="preview-h" className="mt-3 text-h2 [overflow-wrap:anywhere]">
        {plan.title || s.untitled}
      </h2>
      <p className="mt-1 text-muted-foreground tabular-nums">{fill(s.previewMeta, { courses: plural(s, "courses", plan.items.length), terms: plural(s, "terms", terms.length) })}</p>
      <div className="mt-2 text-caption font-normal" aria-live="polite">
        {checked === null ? (
          s.checking
        ) : checked === "failed" ? (
          s.previewUnchecked
        ) : found.length ? (
          <>
            <p>{fill(s.previewIssues, { problems: plural(s, "problems", errors), warnings: plural(s, "warnings", found.length - errors) })}</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {found.slice(0, 5).map((i, n) => (
                <li key={n} className="[overflow-wrap:anywhere]">
                  {issueText(s, locale, tn, i)}
                </li>
              ))}
            </ul>
          </>
        ) : (
          s.previewNoIssues
        )}
      </div>
      {warnings.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {warnings.map((w) => (
            <li key={w} className="flex gap-2 text-caption font-normal">
              <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
              <span className="[overflow-wrap:anywhere]">{w}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        {terms.map((t) => (
          <div key={t} className="contents">
            <dt className="label-mono text-muted-foreground">{tn(t)}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {plan.items
                .filter((i) => i.start_term === t)
                .map((i) => (
                  <span key={i.item_id} className={`label-mono rounded-sm border px-1.5 py-0.5 ${i.suggested ? "border-dashed" : ""}`} title={i.suggested ? s.suggested : undefined}>
                    {i.code}
                  </span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
      {full && note(s.full)}
      <div className="mt-5 flex flex-wrap gap-3">
        {full ? (
          <button type="button" className={BTN_PRIMARY} disabled>
            {s.addAsNew}
          </button>
        ) : (
          <ProgressButton
            pending={adding}
            pendingLabel={s.adding}
            doneLabel=""
            className="h-11 px-5 text-body"
            onClick={() => {
              const r = onAdd();
              if (r instanceof Promise) {
                setAdding(true);
                void r.finally(() => setAdding(false));
              }
            }}
          >
            {s.addAsNew}
          </ProgressButton>
        )}
        {onCancel && (
          <button type="button" className={`${BTN} h-11`} onClick={onCancel}>
            {s.cancel}
          </button>
        )}
      </div>
    </section>
  );
}

/** /plan/import#v1.…: the fragment is read here only (it never reaches a server), previewed, then added as a new plan. */
function ImportLink({ s, locale, tn, prefix, full, onAdd, notes }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; onAdd: (p: Plan, label: string) => boolean | Promise<boolean>; notes: React.ReactNode }) {
  const [plan, setPlan] = useState<Plan | null | "none">(null);
  const router = useRouter();
  useEffect(() => {
    void decode();
    async function decode() {
      const p = location.hash.length > 4 ? await readImport(location.hash.slice(1)) : null;
      setPlan(p ? { ...asCopy(p), title: p.title || s.untitled } : "none"); // SHR-03
    }
  }, [s.untitled]);
  if (plan === null) return <p className="mt-6 min-h-96 text-muted-foreground">{s.loading}</p>;
  if (plan === "none") {
    return (
      <div className="mt-6">
        <p>{s.importEmptyHash}</p>
        <a href={`${prefix}/plan`} className={`${BTN} mt-4 h-11`}>
          {s.openPlanner}
        </a>
      </div>
    );
  }
  return (
    <>
      {notes}
      <Preview
        s={s}
        locale={locale}
        tn={tn}
        plan={plan}
        warnings={[]}
        fromLink
        full={full}
        onAdd={async () => {
          // Only once it is really saved: on a failure the error above says so and the page stays.
          if (await onAdd(plan, s.importH)) router.push(`${prefix}/plan`);
        }}
      />
      <a href={`${prefix}/plan`} className="mt-4 inline-flex min-h-11 items-center text-caption text-link underline">
        {s.openPlanner}
      </a>
    </>
  );
}
