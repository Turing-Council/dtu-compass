"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clearToast, type Message, toast } from "@/components/toast";
import { canRedo, canUndo, commit, current, type Kept, type LocalPlan, MAX_PLANS, type Plan, planChoices, redo, restore, type Store, undo } from "@/lib/plan";
import { type Change, changedItem } from "@/lib/plan-changes";
import type { Check } from "@/lib/plan-checks";
import { stepText } from "@/lib/plan-history";
import { fill, type S, type StoreFlags, type Sync, termIn, termName } from "@/lib/plan-text";
import type { Info } from "@/lib/plan-view";
import { focusAfterWindow } from "@/lib/plan-window";
import type { Programme } from "@/lib/programme";
import type { Account } from "./api";
import { intakeOf } from "@/lib/programme";
import { aimFocus, menuOf, planName } from "./focus";
import { semesterId } from "./plan-semesters";
import { useAccountPlans } from "./use-account-plans";
import { useAddPlan } from "./use-add-plan";
import { useConnected, useOnline } from "./use-connected";
import { useCourseInfo } from "./use-course-info";
import { useLocalPlans } from "./use-local-plans";
import { usePlanCheck } from "./use-plan-check";
import { usePlace } from "./use-place";
import { useUndoKeys } from "./use-undo-keys";
import type { PlanWindow } from "./windows";

type AccountPlans = ReturnType<typeof useAccountPlans>;
type LocalPlans = ReturnType<typeof useLocalPlans>;

export type PlannerState = {
  // Words. `s`: t.plan.client, `w`: t.plan.windows, `prefix`: "" or "/da". `tn`: the name of a term ("Autumn 2027"), `tin`: inside a sentence.
  s: S;
  w: S;
  locale: "en" | "da";
  prefix: string;
  tn: (term: string) => string;
  tin: (term: string) => string;
  programmes: Programme[];
  // The plan on the screen. `sharedKey`: the plan as the check gets it; `check.key === sharedKey`: the result is for it.
  active: LocalPlan | null;
  plan: Plan | null;
  info: Info;
  addInfo: ReturnType<typeof useCourseInfo>["addInfo"];
  check: Check;
  checkAgain: () => void;
  /** The plan has just opened and its first check is about to answer: not drawn yet, or the answer would push it down. */
  waiting: boolean;
  sharedKey: string;
  /** Whether the courses of the plan could be loaded; `again` asks once more. */
  courseData: ReturnType<typeof useCourseInfo>["courseData"];
  // Changing it. `apply` shows what it did, with "Undo" (`said` of the change; nothing without). `say` speaks to screen
  // readers through `said`, which the page draws in a live region. `goBack` makes a copy of an earlier version the newest one.
  apply: (change: Change) => void;
  goBack: (index: number, label: string, said: string) => void;
  edit: (fn: (p: Plan) => Plan, label: string) => void;
  setActive: (fn: (p: LocalPlan) => LocalPlan) => void;
  say: (text: string) => void;
  said: string;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  // All plans.
  choices: ReturnType<typeof planChoices>;
  pick: (key: string) => void;
  full: boolean;
  max: number;
  addPlan: ReturnType<typeof useAddPlan>["addPlan"];
  claimTitle: () => boolean;
  /** Deletes the open plan, wherever it is stored: `id` says which one is meant, another one is never touched. False when it is still there. */
  deletePlan: (id: string) => Promise<Kept>;
  // Saving. `online`: a number that goes up when the browser is back online. `local`: deleting one that is not open.
  store: Store;
  flags: StoreFlags;
  sync: Sync;
  dirty: boolean;
  online: number;
  /** Whether there is a connection right now */
  connected: boolean;
  local: Pick<LocalPlans, "drop" | "saveAgain" | "seen">;
  account: (Account & { open: AccountPlans["open"] } & Pick<AccountPlans, "undoAssistant" | "dismissUndo" | "onAssistant" | "loadAccount" | "load" | "leave">) | null;
  // One open window. `back` gets the focus afterwards, else what had it when the window opened. `windowFocus` is the
  // `finalFocus` of the window's dialog. A plan opened or added closes the window and moves no focus. A window about a plan
  // is null as soon as that plan is not the open one.
  window: PlanWindow | null;
  openWindow: (window: PlanWindow, back?: HTMLElement | null) => void;
  closeWindow: () => void;
  windowFocus: () => HTMLElement | boolean;
  // What of the plan is on the screen: `place.view`, and the semester picked in the address (`place.term`, null: none).
  place: ReturnType<typeof usePlace>;
  /** Brings a semester into view and focuses its title. */
  showTerm: (term: string) => void;
};

/** What opens over the page (and the guards around it that catch the Tab key). */
const OVER_PAGE = "[role=dialog], [role=alertdialog], [role=menu], [data-base-ui-focus-guard]";

/** The windows about the open plan. The others only add one. */
const ofPlan = (w: PlanWindow) => w.kind !== "create" && w.kind !== "full";

/** The one open window and where the focus goes after it. `drop` closes it because another plan is on the screen. `of`: the plan it was opened for. */
function usePlanWindow() {
  const [shown, setShown] = useState<PlanWindow | null>(null);
  const [of, setOf] = useState<string | null>(null);
  const back = useRef<HTMLElement | null>(null);
  const closed = useRef(false); // by closeWindow: the focus is still to be moved
  const dropped = useRef(false);
  // The last thing on the page itself that had the focus: a window opened from another window or a sheet goes back there,
  // the button in that one is gone by then.
  const onPage = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const note = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && !target.closest(OVER_PAGE)) onPage.current = target;
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);

  function openWindow(next: PlanWindow, plan: string | null, to?: HTMLElement | null) {
    const focused = document.activeElement === document.body ? null : (document.activeElement as HTMLElement | null); // <body> is nothing to go back to
    back.current = focusAfterWindow(shown ? back.current : null, to, focused?.closest(OVER_PAGE) ? onPage.current : focused);
    closed.current = dropped.current = false;
    setShown(next);
    setOf(plan);
  }
  function closeWindow() {
    closed.current = true;
    setShown(null);
  }
  const drop = useCallback(() => {
    dropped.current = true;
    setShown(null);
  }, []);
  // For a window without a dialog of its own to hand the focus back.
  useEffect(() => {
    if (shown || !closed.current) return;
    closed.current = false;
    if (back.current?.isConnected) back.current.focus();
  }, [shown]);
  const windowFocus = () => (dropped.current ? false : back.current?.isConnected ? back.current : true);

  return { window: shown, of, forget: () => setShown(null), openWindow, closeWindow, windowFocus, drop };
}

/**
 * The planner's state and actions (PLAN-01…12): the plans of this browser and of the account, the open one with its
 * undo steps and check, and the one open window. planner.tsx calls it once and provides it (planner-context.tsx). Null
 * until the plans of this browser are read; `onReady` (stable) is called then. `mode` "import": /plan/import.
 */
export function usePlanner({ s, w, locale, mode, programmes, onReady }: { s: S; w: S; locale: "en" | "da"; mode: "plan" | "import"; programmes: Programme[]; onReady?: () => void }): PlannerState | null {
  const [said, say] = useState("");
  const prefix = locale === "da" ? "/da" : "";
  const tn = useCallback((t: string) => termName(t, locale), [locale]);
  const tin = useCallback((t: string) => termIn(t, locale), [locale]);
  const windows = usePlanWindow();
  const place = usePlace();

  const online = useOnline();
  const connected = useConnected();
  const local = useLocalPlans(onReady);
  const { store, flags } = local;
  const account = useAccountPlans({ s, mode, online, say, onOpened: windows.drop });
  const { acct, open, sync, dirty, load, loadAccount, leave } = account;

  const inBrowser = store?.plans.find((p) => p.id === store.active) ?? null;
  const active = open?.local ?? inBrowser;
  const plan = active ? current(active) : null;
  // Another plan is open now (this one went in another tab): its window closes, and does not come back.
  const stale = !!windows.window && ofPlan(windows.window) && windows.of !== active?.id;
  if (stale) windows.forget();
  const { info, addInfo, courseData } = useCourseInfo(plan, online, locale);
  const { check, waiting, sharedKey, checkAgain } = usePlanCheck(plan, online, active?.id, !open); // an account plan leaves nothing in the browser

  const isOpen = !!open;
  const setActive = useCallback(
    (fn: (p: LocalPlan) => LocalPlan) => {
      if (isOpen) account.update(fn);
      else local.update(fn);
    },
    [isOpen], // eslint-disable-line react-hooks/exhaustive-deps -- `update` only calls a state setter
  );
  const edit = useCallback((fn: (p: Plan) => Plan, label: string) => setActive((p) => commit(p, fn(current(p)), label, Date.now())), [setActive]);
  // The open plan as it is now: "Undo" in a message is pressed later than the drawing that made it.
  const live = useRef(active);
  // The message on the screen that offers to take a change back, and the version that this change made.
  const offer = useRef<{ message: Message; plan: string; at: number; label: string } | null>(null);
  useLayoutEffect(() => {
    live.current = active;
    const o = offer.current;
    const v = active?.versions[active.cursor];
    if (!o || (active?.id === o.plan && v?.at === o.at && v.label === o.label)) return;
    // Something else happened since: its "Undo" could no longer take that change back.
    offer.current = null;
    clearToast(o.message);
  }, [active]);

  /** One step back or on, said in words. `aim`: with the focus on the course it was about. */
  function travel(to: typeof undo, aim = true) {
    const was = live.current;
    const now = was && to(was);
    if (!was || !now || now === was) return;
    setActive(to);
    const back = to === undo;
    const what = fill(back ? s.undone : s.redone, { what: stepText(w, (back ? was : now).versions[(back ? was : now).cursor].label, locale) });
    say((old) => (old === what ? `${what}\u00a0` : what)); // the same words twice are only read when the text changes
    if (!aim) return;
    const item = changedItem(current(was), current(now));
    if (!item) return aimFocus(() => (document.activeElement === document.body ? planName() : null));
    const term = intakeOf(item.term);
    place.setTerm(term); // on a phone only one semester shows: the one it is in
    aimFocus(() => (item.gone ? document.getElementById(semesterId(term)) : menuOf(item.id)) ?? planName());
  }
  /** A change with its message. "Undo" takes back this change only: the message goes as soon as something else happens. `step`: another way to keep it. */
  function apply(change: Change, step = (p: LocalPlan, at: number) => commit(p, change.edit(current(p)), change.label, at)) {
    const at = Date.now();
    setActive((p) => step(p, at));
    say(""); // the message speaks for itself; the last word of the region is old now
    if (!change.said || !active) return;
    const message: Message = {
      kind: "done",
      text: change.said,
      action: { label: s.undo, onClick: () => offer.current?.message === message && travel(undo) },
    };
    offer.current = { message, plan: active.id, at, label: change.label };
    toast(message);
  }
  function goBack(index: number, label: string, said: string) {
    const then = active?.versions[index]?.plan;
    if (then) apply({ edit: () => then, label, said }, (p, at) => restore(p, index, label, at));
  }
  useUndoKeys(() => travel(undo), () => travel(redo));
  const { addPlan, claimTitle } = useAddPlan({ s, account, local, onAdded: windows.drop });

  /** The switcher: a key from planChoices. */
  function pick(key: string) {
    if (!leave()) return;
    if (key.startsWith("acct:")) return void load(key.slice(5));
    account.close();
    local.activate(key);
  }
  async function deletePlan(id: string) {
    if (active?.id !== id) return false;
    if (open) return account.remove();
    local.deletePlan(id);
    return true;
  }

  if (!store) return null;
  const max = acct ? acct.max : MAX_PLANS;

  return {
    s,
    w,
    locale,
    prefix,
    tn,
    tin,
    programmes,
    active,
    plan,
    info,
    addInfo,
    check,
    checkAgain,
    waiting,
    sharedKey,
    courseData,
    apply: (change) => apply(change),
    goBack,
    edit,
    setActive,
    say,
    said,
    undo: () => travel(undo, false),
    redo: () => travel(redo, false),
    canUndo: !!active && canUndo(active),
    canRedo: !!active && canRedo(active),
    choices: planChoices(store.plans, acct?.plans ?? [], s.untitled),
    pick,
    full: (acct ? acct.plans.length : store.plans.length) >= max,
    max,
    addPlan,
    claimTitle,
    deletePlan,
    store,
    flags,
    sync,
    dirty,
    online,
    connected,
    local: { drop: local.drop, saveAgain: local.saveAgain, seen: local.seen },
    account: acct && {
      ...acct,
      open,
      undoAssistant: account.undoAssistant,
      dismissUndo: account.dismissUndo,
      onAssistant: account.onAssistant,
      loadAccount,
      load,
      leave,
    },
    window: stale ? null : windows.window,
    openWindow: (next, back) => windows.openWindow(next, active?.id ?? null, back),
    closeWindow: windows.closeWindow,
    windowFocus: windows.windowFocus,
    place,
    showTerm: place.show,
  };
}
