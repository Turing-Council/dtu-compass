"use client";

import { useRef } from "react";
import { commit, importToAccount, current, MAX_PLANS, newLocal, type Kept, type Plan, saveStore } from "@/lib/plan";
import type { S } from "@/lib/plan-text";
import { withWish } from "@/lib/plan-wish";
import { call } from "./api";
import { browserStorage, tabStorage } from "./storage";
import type { useAccountPlans } from "./use-account-plans";
import type { useLocalPlans } from "./use-local-plans";

/** A plan was added and its name has not had the focus yet. Kept beside the hook: /plan/import adds one and /plan shows it. */
const added = { focus: false };

/** `plan` with the grades `from` has for the same items (an account plan created from `from`, whose grades call failed). */
const withGrades = (plan: Plan, from: Plan): Plan => ({
  ...plan,
  items: plan.items.map((i) => {
    const grade = from.items.find((x) => x.item_id === i.item_id)?.grade;
    return grade != null ? { ...i, grade } : i;
  }),
});

/**
 * Adding a whole new plan (from a template, blank, an import or a link; ACC-01): to the account when signed in, else to
 * this browser. `addPlan(plan, label, until)` answers false when it could not be kept, "signedOut" when the session ended (`until`: the last term to show, LocalPlan). `claimTitle()` is true once, on the
 * render after a plan was added, also on another page, for the view to move focus to its name. `onAdded` closes the start view.
 */
export function useAddPlan({ s, account, local: saved, onAdded }: { s: S; account: ReturnType<typeof useAccountPlans>; local: ReturnType<typeof useLocalPlans>; onAdded: () => void }) {
  const { acct, setOpen, setSync, load, loadAccount, leave } = account;
  const { store, flags, setFlags, setStore } = saved;
  const creating = useRef(false);
  const claimTitle = () => {
    const want = added.focus;
    added.focus = false;
    return want;
  };

  /** Signed in, a new plan goes to the account (create_plan, then any grades, as an import does) and opens. */
  async function addToAccount(p: Plan, label: string, until?: string): Promise<Kept> {
    if (creating.current || !leave()) return false; // a second click while the first is on its way
    creating.current = true;
    try {
      const { accountId, done } = await importToAccount(newLocal(p, "new", label, Date.now()), p.title || s.untitled, call);
      if (!accountId && done === "signedOut") return done;
      if (!accountId) {
        setSync({ id: null, state: "unavailable" });
        return false;
      }
      added.focus = true;
      await loadAccount();
      await load(accountId);
      // The grades didn't make it: they wait on the open plan as an unsaved change and go with the next save.
      if (done !== true) setOpen((o) => (o?.a.id === accountId ? { ...o, local: commit(o.local, withGrades(current(o.local), p), label, Date.now()) } : o));
      if (until) setOpen((o) => (o?.a.id === accountId ? { ...o, local: { ...o.local, until } } : o));
      return true;
    } finally {
      creating.current = false;
    }
  }

  /** Adds a plan and saves it at once. False (and an error on screen) when the browser won't store it. */
  function addPlan(p: Plan, label: string, until?: string): boolean | Promise<Kept> {
    if (acct) return addToAccount(p, label, until);
    if (!store || store.plans.length >= MAX_PLANS) return false;
    if (flags.frozen) {
      setFlags((f) => ({ ...f, addFailed: true }));
      return false;
    }
    const local = { ...newLocal(p, crypto.randomUUID(), label, Date.now()), until };
    // A course that led here ("Create a plan" on its page) is in the plan from the start.
    const next = withWish({ ...store, active: local.id, plans: [...store.plans, local] }, local.id, tabStorage(), new Date());
    if (!saveStore(browserStorage(), next)) {
      setFlags((f) => ({ ...f, addFailed: true }));
      return false;
    }
    setFlags((f) => ({ ...f, addFailed: false }));
    added.focus = true;
    setStore(next);
    onAdded();
    return true;
  }

  return { addPlan, claimTitle };
}
