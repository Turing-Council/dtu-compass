"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { askedPlan } from "@/lib/my-plans";
import { forgetCourses, forgetDeleted, KEY, type LocalPlan, loadStore, mergeStore, parseStore, saveStore, type Store } from "@/lib/plan";
import { forgetChecks } from "@/lib/plan-checks";
import type { StoreFlags } from "@/lib/plan-text";
import { browserStorage } from "./storage";

/**
 * The plans saved in this browser (PLAN-01): read after mount, saved on every change, following other tabs.
 * `store` is null until read; `onLoaded` (stable) is called in the same commit that sets it. `flags` say what went
 * wrong (lib/plan-text `StoreFlags`). `update` changes the active plan, `activate` picks another, `link` and `drop`
 * serve "Save to my account" (/plans), `deletePlan` deletes one for good: no copy stays. `saveAgain` tries a save that
 * failed once more, `seen` puts the note about the other tab away.
 */
export function useLocalPlans(onLoaded?: () => void) {
  const [store, setStore] = useState<Store | null>(null);
  const [flags, setFlags] = useState<StoreFlags>({ unreadable: false, saveFailed: false, blocked: false, frozen: false, newer: false, addFailed: false, otherTab: null });
  const [tries, setTries] = useState(0);
  const latest = useRef<Store | null>(null); // for the listener: the store as last read or drawn
  const theirs = useRef<Store | null>(null); // came from another tab: it is saved already
  const saved = useRef(false);

  // Load the plans (localStorage is only readable after hydration); follow other tabs.
  useEffect(() => {
    const { store: loaded, unreadable, newer } = loadStore(browserStorage());
    forgetDeleted(browserStorage());
    const asked = askedPlan(location.hash); // from /plans
    // A semester added by hand that stayed empty goes when the page opens again. Without a programme it is the length
    // the student chose.
    const plans = loaded.plans.map((p) => (p.until && p.versions[p.cursor].plan.programme ? { ...p, until: null } : p));
    const first = { ...loaded, plans, active: plans.some((p) => p.id === asked) ? asked : loaded.active };
    latest.current = first; // now, not when it is drawn: what another tab saves in between must not be written over
    setStore(first); // eslint-disable-line react-hooks/set-state-in-effect
    // Saved by a newer planner: read-only here (no saves at all), so that version's data survives this one.
    setFlags((f) => ({ ...f, unreadable: unreadable && !newer, frozen: newer, newer }));
    onLoaded?.();
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !latest.current) return;
      const next = parseStore(e.newValue);
      // Another tab wrote something this version can't fully read (a newer planner, say): take nothing from it and
      // stop saving here, or the next save would overwrite it.
      if (next.unreadable || next.dropped) return setFlags((f) => ({ ...f, frozen: true }));
      const { store: merged, changed, kept } = mergeStore(latest.current, next.store);
      const { active } = latest.current;
      const deleted = !!active && !merged.plans.some((p) => p.id === active);
      const as = { ...next.store, active: merged.active };
      if (JSON.stringify(as) === JSON.stringify(merged)) theirs.current = merged; // nothing of ours in it: don't write it back
      latest.current = merged; // a second event may come before this one is drawn
      setStore(merged);
      if (changed) setFlags((f) => ({ ...f, otherTab: deleted ? "deleted" : kept ? "kept" : (f.otherTab ?? "changed") }));
    };
    addEventListener("storage", onStorage);
    return () => removeEventListener("storage", onStorage);
  }, [onLoaded]);

  // A layout effect: the store is written in the same commit that draws it, before paint, so a reload (or a closed tab)
  // right after an edit that is already on screen never loses it (a passive effect could still be pending then).
  useLayoutEffect(() => {
    latest.current = store;
    if (!store || flags.frozen || theirs.current === store) return;
    const failed = !saveStore(browserStorage(), store);
    if (!failed) saved.current = true;
    const blocked = failed && !saved.current;
    setFlags((f) => (f.saveFailed === failed && f.blocked === blocked ? f : { ...f, saveFailed: failed, blocked }));
  }, [store, flags.frozen, tries]);

  // Nothing holds the last change but this page: the browser asks before it goes.
  const atRisk = flags.saveFailed && !!store?.plans.length;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [atRisk]);

  const update = (fn: (p: LocalPlan) => LocalPlan) => setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === st.active ? fn(p) : p)) } : st));
  const activate = (id: string) => setStore((st) => st && { ...st, active: id });
  const link = (id: string, accountId: string) => setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === id ? { ...p, account_id: accountId } : p)) } : st));
  const without = (id: string) => store?.plans.filter((p) => p.id !== id) ?? [];
  /** What is kept beside the plans goes with the plan it was about. */
  const forget = (left: LocalPlan[]) => {
    forgetCourses(browserStorage(), left);
    forgetChecks(browserStorage(), left);
  };
  const drop = (id: string) => {
    forget(without(id));
    setStore((st) => (st ? { ...st, plans: st.plans.filter((p) => p.id !== id), active: st.active === id ? (st.plans.find((p) => p.id !== id)?.id ?? null) : st.active } : st));
  };
  function deletePlan(id: string) {
    if (!store) return;
    const plans = without(id);
    forget(plans);
    setStore({ ...store, plans, active: plans[0]?.id ?? null });
  }
  const saveAgain = () => setTries((n) => n + 1);
  const seen = () => setFlags((f) => ({ ...f, otherTab: null }));

  return { store, setStore, flags, setFlags, update, activate, link, drop, deletePlan, saveAgain, seen };
}
