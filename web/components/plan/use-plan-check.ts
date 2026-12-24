"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkPlan, type Failed } from "@/app/(site)/plan/actions";
import { type Plan, stripGrades } from "@/lib/plan";
import { type Check, checkOf } from "@/lib/plan-checks";
import { isFailed } from "./api";

/** Resolves when no menu is open. An answer adds and takes away rows over the semesters: an open menu there would move from under the pointer. */
async function menuClosed() {
  while (document.querySelector("[role=menu]")) await new Promise((done) => setTimeout(done, 100));
}

/**
 * validate_plan on the plan as it is now (PLAN-05). `check` keeps the last result while one runs or fails; `sharedKey` is the plan as posted, without grades, so `check.key === sharedKey` means "for this plan".
 * `id`: the id of the plan. When another one opens, the result of the last one is gone at once.
 * `plan` must keep its identity while unchanged. `online` (useOnline) runs a failed check again, and so does `checkAgain`.
 */
export function usePlanCheck(plan: Plan | null, online: number, id = "") {
  const [check, setCheck] = useState<Check>({ result: null, state: "idle", of: id });
  const [tries, setTries] = useState(0);
  const seq = useRef(0);
  // Grades stay in this browser: everything posted to the server is the plan without them (PLAN-01, PLAN-03).
  const shared = useMemo(() => (plan ? stripGrades(plan) : null), [plan]);
  const sharedKey = shared ? JSON.stringify(shared) : "";

  // Debounced after every change; a stale answer is dropped.
  useEffect(() => {
    if (!sharedKey) return;
    const n = ++seq.current;
    const say = (state: Check["state"]) => setCheck((c) => ({ ...checkOf(c, id), state }));
    say("busy");
    const timer = setTimeout(async () => {
      const res = await checkPlan(JSON.parse(sharedKey)).catch((): Failed => ({ error: "unavailable" }));
      await menuClosed();
      if (n !== seq.current) return;
      if (!isFailed(res)) setCheck({ result: res, state: "idle", key: sharedKey, at: Date.now(), of: id });
      else if (res.error === "invalid") setCheck({ result: null, state: "invalid", of: id }); // it stays so until the plan changes
      else if (res.error === "limited") say("limited");
      else say(navigator.onLine ? "paused" : "offline");
    }, 400);
    return () => clearTimeout(timer);
  }, [sharedKey, online, tries, id]);

  return { check: checkOf(check, id), sharedKey, checkAgain: () => setTries((n) => n + 1) };
}
