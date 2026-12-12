// The guided tour (I-6): steps and where it stands. Pure (storage is passed in), tested in tests/tour.test.mjs.
// The step lives in sessionStorage so the tour survives the page loads between routes; finishing or skipping is
// remembered in localStorage (functional storage, like FDB-03's `dismissed` flag: nothing leaves the browser).

export const SEEN_KEY = "tour"; // localStorage: "done" | "skipped"
export const STEP_KEY = "tour-step"; // sessionStorage: the current step, while the tour runs

/**
 * `path` is where the step's zone lives ({course}: the demo course). `sel` are tried in order and the first visible one
 * is spotlit; `phone` (below 768 px) goes first on phones. With none visible, the card shows centred, without a spotlight.
 */
export type TourStep = { id: string; path: string; sel: string[]; phone?: string[] };

export const STEPS: TourStep[] = [
  { id: "search", path: "/search", sel: ['[data-tour="search"]', "#search-form"] },
  { id: "grades", path: "/course/{course}", sel: ["#grades", "#glance-h + *"] },
  { id: "evaluations", path: "/course/{course}", sel: ["#evaluations", "#workload"] },
  { id: "plan", path: "/course/{course}", sel: ['[data-tour="add-to-plan"]'] },
  // The checks with a plan open; the start options before there is one.
  { id: "planner", path: "/plan", sel: ['[data-tour="plan-checks"]', '[data-tour="plan-start"]'], phone: ['[data-tour="plan-bar"]'] },
  // The dock shows only for a signed-in student; otherwise the sign-in link.
  { id: "assistant", path: "/plan", sel: ["#assistant-dock button:not([hidden])", "#assistant-panel:not([hidden])", 'a[href^="/api/auth/login"]'] },
  { id: "connect", path: "/connect", sel: ['[data-tour="connect"]'] },
];

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Storage can throw (disabled, quota, private mode): the tour then just doesn't remember.
function get(s: Store, k: string): string | null {
  try {
    return s.getItem(k);
  } catch {
    return null;
  }
}
function set(s: Store, k: string, v: string | null): void {
  try {
    if (v === null) s.removeItem(k);
    else s.setItem(k, v);
  } catch {}
}

/** The running tour's step, or null when none runs (or the stored value is junk). */
export function readStep(session: Store): number | null {
  const raw = get(session, STEP_KEY);
  const n = raw !== null && /^\d+$/.test(raw) ? Number(raw) : -1;
  return n >= 0 && n < STEPS.length ? n : null;
}

/** The welcome prompt shows until the tour was finished or skipped, and not while it runs. */
export const shouldWelcome = (local: Store, session: Store) => get(local, SEEN_KEY) === null && readStep(session) === null;

/** Moves to step `n` (clamped); returns it. */
export function goTo(session: Store, n: number): number {
  const step = Math.max(0, Math.min(STEPS.length - 1, n));
  set(session, STEP_KEY, String(step));
  return step;
}

/** Ends the tour and remembers how. */
export function endTour(local: Store, session: Store, how: "done" | "skipped"): void {
  set(local, SEEN_KEY, how);
  set(session, STEP_KEY, null);
}

/** Stops the tour without remembering it (the student left its page): the welcome can come back on a later visit. */
export const clearStep = (session: Store) => set(session, STEP_KEY, null);

/** The unprefixed path a step runs on. */
export const stepPath = (step: TourStep, course: string) => step.path.replace("{course}", encodeURIComponent(course));

/** Whether `pathname` (with or without the /da prefix) is the page step `n` runs on. */
export const onStepPage = (n: number, course: string, pathname: string) =>
  (pathname.replace(/^\/da(?=\/|$)/, "") || "/") === stepPath(STEPS[n], course);
