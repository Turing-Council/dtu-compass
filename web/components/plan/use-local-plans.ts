"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { backup, DELETED_KEY, forgetCourses, forgetDeleted, KEY, type LocalPlan, loadStore, parseStore, saveStore, type Store } from "@/lib/plan";
import type { StoreFlags } from "@/lib/plan-text";

/**
 * The plans saved in this browser (PLAN-01): read after mount, saved on every change, following other tabs.
 * `store` is null until read; `onLoaded` (stable) is called in the same commit that sets it. `flags` say what went
 * wrong (lib/plan-text `planNotes`). `update` changes the active plan, `activate` picks another, `link` and `drop`
 * serve the account import, `discardBackup` keeps the store before something is dropped, `deletePlan` deletes one for good: no copy stays.
 */
export function useLocalPlans(onLoaded?: () => void) {
  const [store, setStore] = useState<Store | null>(null);
  const [flags, setFlags] = useState<StoreFlags>({ unreadable: false, saveFailed: false, frozen: false, newer: false, addFailed: false });

  // Load the plans (localStorage is only readable after hydration); follow other tabs.
  useEffect(() => {
    const { store: loaded, unreadable, newer } = loadStore(localStorage);
    forgetDeleted(localStorage);
    setStore(loaded); // eslint-disable-line react-hooks/set-state-in-effect
    // Saved by a newer planner: read-only here (no saves at all), so that version's data survives this one.
    setFlags((f) => ({ ...f, unreadable: unreadable && !newer, frozen: newer, newer }));
    onLoaded?.();
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const next = parseStore(e.newValue);
      // Another tab wrote something this version can't fully read (a newer planner, say): take nothing from it and
      // stop saving here, or the next save would overwrite it.
      if (next.unreadable || next.dropped) setFlags((f) => ({ ...f, frozen: true }));
      else setStore(next.store);
    };
    addEventListener("storage", onStorage);
    return () => removeEventListener("storage", onStorage);
  }, [onLoaded]);

  // A layout effect: the store is written in the same commit that draws it, before paint, so a reload (or a closed tab)
  // right after an edit that is already on screen never loses it (a passive effect could still be pending then).
  useLayoutEffect(() => {
    if (!store || flags.frozen) return;
    const failed = !saveStore(localStorage, store);
    setFlags((f) => (f.saveFailed === failed ? f : { ...f, saveFailed: failed })); // eslint-disable-line react-hooks/set-state-in-effect
  }, [store, flags.frozen]);

  const update = (fn: (p: LocalPlan) => LocalPlan) => setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === st.active ? fn(p) : p)) } : st));
  const activate = (id: string) => setStore((st) => st && { ...st, active: id });
  const link = (id: string, accountId: string) => setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === id ? { ...p, account_id: accountId } : p)) } : st));
  const without = (id: string) => store?.plans.filter((p) => p.id !== id) ?? [];
  const drop = (id: string) => {
    forgetCourses(localStorage, without(id));
    setStore((st) => (st ? { ...st, plans: st.plans.filter((p) => p.id !== id), active: st.active === id ? (st.plans.find((p) => p.id !== id)?.id ?? null) : st.active } : st));
  };
  const discardBackup = () => backup(localStorage, JSON.stringify(store), DELETED_KEY);
  function deletePlan(id: string) {
    if (!store) return;
    const plans = without(id);
    forgetCourses(localStorage, plans);
    setStore({ ...store, plans, active: plans[0]?.id ?? null });
  }

  return { store, setStore, flags, setFlags, update, activate, link, drop, discardBackup, deletePlan };
}
