"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { checkPlan, type Failed } from "@/app/(site)/plan/actions";
import { type Plan, stripGrades } from "@/lib/plan";
import type { Check } from "@/lib/plan-checks";
import { isFailed } from "./api";

/**
 * validate_plan on the plan as it is now (PLAN-05). `check` keeps the last result while one runs or fails (lib/plan-checks
 * `checkStatus`); `sharedKey` is the plan as posted, without grades, so `check.key === sharedKey` means "for this plan".
 * `plan` must keep its identity while unchanged. `online` (useOnline) runs a failed check again, and so does `checkAgain`.
 */
export function usePlanCheck(plan: Plan | null, online: number) {
  const [check, setCheck] = useState<Check>({ result: null, state: "idle" });
  const [tries, setTries] = useState(0);
  const seq = useRef(0);
  // Grades stay in this browser: everything posted to the server is the plan without them (PLAN-01, PLAN-03).
  const shared = useMemo(() => (plan ? stripGrades(plan) : null), [plan]);
  const sharedKey = shared ? JSON.stringify(shared) : "";

  // Debounced after every change; a stale answer is dropped.
  useEffect(() => {
    if (!sharedKey) return;
    const id = ++seq.current;
    setCheck((c) => ({ ...c, state: "busy" })); // eslint-disable-line react-hooks/set-state-in-effect
    const timer = setTimeout(async () => {
      const res = await checkPlan(JSON.parse(sharedKey)).catch((): Failed => ({ error: "unavailable" }));
      if (id !== seq.current) return;
      if (!isFailed(res)) setCheck({ result: res, state: "idle", key: sharedKey, at: Date.now() });
      else if (res.error === "limited") setCheck((c) => ({ ...c, state: "limited" }));
      else setCheck((c) => ({ ...c, state: navigator.onLine ? "paused" : "offline" }));
    }, 400);
    return () => clearTimeout(timer);
  }, [sharedKey, online, tries]);

  return { check, sharedKey, checkAgain: () => setTries((n) => n + 1) };
}
