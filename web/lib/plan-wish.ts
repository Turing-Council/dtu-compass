// "Create a plan" on a course page (CRS-03): the course waits in this tab until the planner has made the plan, and is in it
// from the start. Pure but for the storage it is given.
import { addCourse, current, nextOfferedTerm, type Plan, type Store } from "./plan.ts";

const KEY = "plan-wish";
const KEEP = 30 * 60_000; // a wish from another day is no wish
type Wish = { code: string; periods: string[]; at: number };

export function setWish(storage: Pick<Storage, "setItem">, code: string, periods: readonly string[], now: number): void {
  try {
    storage.setItem(KEY, JSON.stringify({ code, periods, at: now }));
  } catch {
    // Then the plan starts without the course.
  }
}

function readWish(storage: Pick<Storage, "getItem">, now: number): Wish | null {
  try {
    const wish = JSON.parse(storage.getItem(KEY) ?? "null") as Wish | null;
    return wish && /^[A-Z0-9]{1,10}$/.test(wish.code) && Array.isArray(wish.periods) && now - wish.at < KEEP ? wish : null;
  } catch {
    return null;
  }
}

/** The course that would come into `plan` when it is added now, or null. */
export function waitingCourse(storage: Pick<Storage, "getItem">, plan: Plan, now: number): string | null {
  const wish = readWish(storage, now);
  return wish && !plan.items.some((i) => i.code === wish.code) ? wish.code : null;
}

/** A plan of somebody else's is copied as it is: no course waits any longer. */
export function forgetWish(storage: Pick<Storage, "removeItem">): void {
  try {
    storage.removeItem(KEY);
  } catch {
    // Storage is blocked: then no course waits either.
  }
}

/** The store with the waiting course in its new plan `planId`, as a change of its own, so Undo takes only the course back. */
export function withWish(store: Store, planId: string, storage: Pick<Storage, "getItem" | "removeItem">, now: Date): Store {
  const wish = readWish(storage, now.getTime());
  forgetWish(storage); // once
  const plan = store.plans.find((p) => p.id === planId);
  if (!wish || !plan || current(plan).items.some((i) => i.code === wish.code)) return store;
  const term = nextOfferedTerm(wish.periods, now, current(plan).start_term);
  return addCourse(store, planId, wish.code, term, `+ ${wish.code}`, { id: planId, title: "", label: "" }, now.getTime())?.store ?? store;
}
