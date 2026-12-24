"use client";

import { useSyncExternalStore } from "react";
import type { Item, Plan, Store } from "@/lib/plan";
import { browserStorage } from "./storage";

/**
 * The plans in this browser, for every page but the planner: "In your plan" on a card or a course page, "You passed 02402",
 * the overlap message. The page itself is the same for everyone (it is cached), so these fill in after it has loaded. The
 * planner's own code reads and writes the plans; it is fetched only when there is a plan to read (PERF-03).
 */
export type MyPlans = {
  store: Store;
  /** Saved by a newer planner: never written from here. */
  newer: boolean;
};

const KEY = "plans"; // lib/plan.ts KEY; not imported, so its code stays away
let now: MyPlans | null | undefined; // undefined: not read yet; null: there is no plan
let started = false;
const listeners = new Set<() => void>();
const show = (next: MyPlans | null) => {
  now = next;
  for (const f of listeners) f();
};

async function read() {
  let raw: string | null = null;
  try {
    raw = browserStorage().getItem(KEY);
  } catch {
    // Storage is blocked: there is no plan here.
  }
  if (raw === null) return show(null);
  const file = await import("@/lib/plan").catch(() => null);
  if (!file) return void (started = false); // no connection: read again when the next part of the page asks
  const { store, newer } = file.loadStore(browserStorage());
  show(store.plans.length > 0 || newer ? { store, newer } : null);
}

function subscribe(changed: () => void) {
  listeners.add(changed);
  if (!started) {
    started = true;
    void read();
    addEventListener("storage", (e) => {
      if (e.key === KEY || e.key === null) void read();
    });
    // Back from the planner by the back button: the browser may show this page as it was left.
    addEventListener("pageshow", (e) => {
      if (e.persisted) void read();
    });
  } else if (now !== undefined && listeners.size === 1) void read(); // the first on this page: the planner may have changed it
  return () => void listeners.delete(changed);
}

/** Undefined until the plans are read, null when there are none. */
export const useMyPlans = (): MyPlans | null | undefined => useSyncExternalStore(subscribe, () => now, () => undefined);

/** Writes the plans, and every part of the page follows. False when the browser did not keep them. */
export async function writePlans(store: Store): Promise<boolean> {
  const file = await import("@/lib/plan").catch(() => null);
  if (!file?.saveStore(browserStorage(), store)) return false;
  show({ store, newer: false });
  return true;
}

export const activePlan = (mine: MyPlans | null | undefined): Plan | null => {
  const local = mine?.store.plans.find((p) => p.id === mine.store.active) ?? mine?.store.plans[0];
  return local ? local.versions[local.cursor].plan : null;
};

/** Where the course is in the plan that is open: a failed try does not count, it can be taken again. */
export const itemIn = (plan: Plan | null, code: string): Item | undefined => plan?.items.find((i) => i.code === code && i.status !== "failed");
