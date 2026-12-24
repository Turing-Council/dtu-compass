"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantEvent } from "@/components/assistant-launcher";
import { undoTarget } from "@/lib/assistant";
import { askedPlan, firstPlan } from "@/lib/my-plans";
import { type AccountPlan, accountOps, current, fromAccount, type Kept, loadStore, type LocalPlan, newLocal, saveToAccount } from "@/lib/plan";
import type { S, Sync, SyncState } from "@/lib/plan-text";
import { type Account, call, readMe } from "./api";
import { browserStorage } from "./storage";

/** The open account plan, edited in memory like a local one. `undo`: what "Undo" after the assistant restores (AGT-08). */
export type OpenPlan = { a: AccountPlan; local: LocalPlan; undo?: { to: number; at: number } };

/**
 * The signed-in student's plans (PLAN-01). `acct` is the list (null signed out), `open` the account plan on screen
 * (null: a local one). Every change to it (`update`) is saved through edit_plan after a moment; `dirty` until it is,
 * `sync` says how the last save or load went. `load(id)` opens a plan, `close` goes back to local ones, `leave()` asks
 * before unsaved changes are let go, `remove` deletes the open plan. `onAssistant` follows the assistant's turns,
 * `undoAssistant` and `dismissUndo` answer its offer. `onOpened` (stable) is called when a plan is opened by choice,
 * not reloaded. `online` (useOnline) retries a save; in `mode` "plan" the newest account plan opens by itself.
 */
export function useAccountPlans({ s, mode, online, say, onOpened }: { s: S; mode: "plan" | "import"; online: number; say: (msg: string) => void; onOpened: () => void }) {
  // The account's plans and the open one. `sync`: how the last save or load went, for one plan (`id`) or for none in
  // particular (null); its note shows only next to that plan.
  const [acct, setAcct] = useState<Account | null>(null);
  const [open, setOpen] = useState<OpenPlan | null>(null);
  const [sync, setSync] = useState<Sync>(null);
  const [kick, setKick] = useState(0); // a save ended: look again for changes made meanwhile
  const turnBase = useRef<{ id: string; version: number } | null>(null); // the open plan when the assistant's turn began
  const inflight = useRef(false);

  // Back from the AI's tab (it connected, imported a plan): "Get set up" re-reads the account. Same as loadAccount.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && void readMe().then((me) => me && setAcct(me));
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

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
      if (!a) return setSync({ id: null, state: r.status === 401 ? "signedOut" : "unavailable" });
      const fresh = { a, local: newLocal(a.plan, a.id, s.fromAccount, Date.now()) };
      setOpen((o) => (reload && o?.a.id !== id ? o : fresh));
      setSync(note ? { id, state: note } : null);
      if (!reload) onOpened();
    },
    [s.fromAccount, onOpened],
  );
  // Local plans draw at once; signed in, the plan that /plans asked for (or the newest-changed
  // account plan) opens when the account answers.
  useEffect(() => {
    const asked = askedPlan(location.hash);
    void readMe().then(async (me) => {
      setAcct(me);
      if (asked) history.replaceState(history.state, "", location.pathname + location.search); // it is for this visit only
      const id = mode === "plan" && me ? firstPlan(asked, me.plans, loadStore(browserStorage()).store.plans) : null;
      if (id) await load(id);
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
  const dismissUndo = () => setOpen((o) => o && { ...o, undo: undefined });
  /** Undo: restore_plan_version back to before the assistant's changes, against the version it made (expect_version). */
  async function undoAssistant(id: string, u: { to: number; at: number }) {
    dismissUndo();
    const r = await call("/api/v1/restore_plan_version", { plan_id: id, version: u.to, expect_version: u.at });
    await load(id, r.status === 200 ? undefined : "refused", true); // a reload: never reopens a plan left meanwhile
    if (r.status === 200) say(s.assistantUndone);
  }

  /** Before the open account plan is replaced by another: true when nothing is unsaved, or the student lets it go. */
  const leave = () => !dirty || confirm(s.unsavedLeave);
  const update = (fn: (p: LocalPlan) => LocalPlan) => setOpen((o) => o && { ...o, local: fn(o.local) });
  const close = () => setOpen(null);

  /** Deletes the open account plan (delete_plan: the owner's own web call applies at once) and opens the next one. False when it is still there, "signedOut" when the session ended. */
  async function remove(): Promise<Kept> {
    if (!open) return false;
    const r = await call("/api/v1/delete_plan", { plan_id: open.a.id });
    if (r.status === 401) return "signedOut";
    if (r.status !== 200 && r.status !== 404) {
      setSync({ id: null, state: "unavailable" });
      return false;
    }
    say(s.deleted); // only now: the hold itself said "Deleting…"
    setOpen(null);
    const plans = await loadAccount();
    if (plans?.[0]) await load(plans[0].plan_id);
    return true;
  }

  return { acct, open, setOpen, sync, setSync, dirty, load, loadAccount, leave, update, close, remove, onAssistant, undoAssistant, dismissUndo };
}
