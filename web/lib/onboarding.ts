// The planner's "Get set up" checklist (PLAN-08, AGT-12): which steps are done and which comes next. Pure (storage is
// passed in), tested in tests/onboarding.test.mjs. Flags live in localStorage (functional storage: nothing leaves it).
import { readStep, SEEN_KEY } from "./tour.ts";

export const DISMISSED_KEY = "setup-dismissed";
export const REVIEWED_KEY = "setup-reviewed"; // the review prompt was copied

export const STEP_IDS = ["connect", "import", "review"] as const;
export type StepId = (typeof STEP_IDS)[number];

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Storage can throw (disabled, quota, private mode): the checklist then just doesn't remember.
function get(s: Store, k: string): string | null {
  try {
    return s.getItem(k);
  } catch {
    return null;
  }
}
export function remember(s: Store, k: string): void {
  try {
    s.setItem(k, "1");
  } catch {}
}

/** get_me's answer as the planner has it: `agent_connected` may be missing (older api), plans carry `item_count`. */
export type Me = { agent_connected?: boolean | null; plans: { item_count?: number }[] };

/** Each step's state, the next undone one (null: all done) and how many are done. */
export function progress(me: Me, local: Store) {
  const done: Record<StepId, boolean> = {
    connect: me.agent_connected ?? false,
    import: me.plans.some((p) => (p.item_count ?? 0) >= 1),
    review: get(local, REVIEWED_KEY) !== null,
  };
  return { done, next: STEP_IDS.find((id) => !done[id]) ?? null, count: STEP_IDS.filter((id) => done[id]).length };
}

/**
 * Shown unless dismissed, and only once the guided tour is out of the way: while the tour runs, or before it was
 * finished or skipped (its welcome prompt is still up), the checklist waits, so the two never show on one visit.
 */
export const showSetup = (local: Store, session: Store) =>
  get(local, DISMISSED_KEY) === null && get(local, SEEN_KEY) !== null && readStep(session) === null;
