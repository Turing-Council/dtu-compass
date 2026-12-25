"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkPlan, type Failed } from "@/app/(site)/plan/actions";
import { type Plan, stripGrades } from "@/lib/plan";
import { type Check, checkOf, keepCheck, keptCheck, notNow } from "@/lib/plan-checks";
import { isFailed } from "./api";
import { browserStorage } from "./storage";

const AFTER_CHANGE = 400; // ms without another change before the server is asked
const FIRST_ANSWER = 500; // ms a plan that opens waits for its first answer, at the most

/** Resolves when no menu is open. An answer adds and takes away rows over the semesters: an open menu there would move from under the pointer. */
async function menuClosed() {
  while (document.querySelector("[role=menu]")) await new Promise((done) => setTimeout(done, 100));
}

/**
 * validate_plan on the plan as it is now (PLAN-05): asked at once when a plan opens, and a moment after every change. `check` keeps the last result while one runs or fails; `sharedKey` is the plan as posted, without grades, so `check.key === sharedKey` means "for this plan".
 * `id`: the id of the plan. When another one opens, the result of the last one is gone at once.
 * `keep`: the plan is one of this browser. Its last answer is kept there and stands from the first drawing of the next opening until the server answers; when it can't, the answer stays and the page says from when it is (`check.at`).
 * `waiting`: a plan has just opened without a kept answer and the first one is on its way. Half a second at the most: what is drawn before it would be pushed down.
 * `plan` must keep its identity while unchanged. `online` (useOnline) runs a failed check again, and so does `checkAgain`. After a failure what the page says stays until there is an answer (`check.again`), and "Try again" with it: it may have the focus.
 */
export function usePlanCheck(plan: Plan | null, online: number, id = "", keep = false) {
  const [check, setCheck] = useState<Check>({ result: null, state: "idle", of: id });
  const [tries, setTries] = useState(0);
  const [waited, setWaited] = useState<string | null>(null); // the plan that has waited long enough
  const asked = useRef<string | null>(null); // the plan the server was last asked about
  // Grades stay in this browser: everything posted to the server is the plan without them (PLAN-01, PLAN-03).
  const shared = useMemo(() => (plan ? stripGrades(plan) : null), [plan]);
  const sharedKey = shared ? JSON.stringify(shared) : "";
  // Read while drawing, not in an effect: the first frame has it. (The planner is only ever drawn in the browser.)
  const opened = useMemo<Check | null>(() => {
    const kept = keep && shared ? keptCheck(browserStorage(), id, shared) : null;
    return kept && { ...kept, state: "busy", key: sharedKey, of: id };
  }, [id, keep]); // eslint-disable-line react-hooks/exhaustive-deps -- as the plan was when it opened

  // Debounced after every change; a stale answer is dropped.
  useEffect(() => {
    if (!sharedKey) return;
    let stale = false;
    const say = (state: Check["state"]) => setCheck((c) => ({ ...checkOf(c, id, opened), state, again: false }));
    const ask = () => setCheck((c) => (c.of === id && notNow(c) ? { ...c, again: true } : { ...checkOf(c, id, opened), state: "busy" }));
    ask();
    const timer = setTimeout(
      async () => {
        asked.current = id;
        const res = await checkPlan(JSON.parse(sharedKey)).catch((): Failed => ({ error: "unavailable" }));
        await menuClosed();
        if (stale) return;
        if (!isFailed(res)) {
          const at = Date.now();
          setCheck({ result: res, state: "idle", key: sharedKey, at, of: id });
          if (keep) keepCheck(browserStorage(), id, JSON.parse(sharedKey), res, at);
        } else if (res.error === "invalid") setCheck({ result: null, state: "invalid", of: id }); // it stays so until the plan changes
        else if (res.error === "limited") say("limited");
        else say(navigator.onLine ? "paused" : "offline");
      },
      asked.current === id ? AFTER_CHANGE : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [sharedKey, online, tries, id, keep, opened]);

  useEffect(() => {
    const timer = setTimeout(() => setWaited(id), FIRST_ANSWER);
    return () => clearTimeout(timer);
  }, [id]);

  const now = checkOf(check, id, opened);
  const waiting = waited !== id && now.state === "busy" && !now.result && !!plan && (plan.items.length > 0 || !!plan.thesis);
  return { check: now, waiting, sharedKey, checkAgain: () => setTries((n) => n + 1) };
}
