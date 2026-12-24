"use client";

import { useEffect, useState } from "react";
import { DISMISSED_KEY, progress, remember, REVIEWED_KEY, showSetup } from "@/lib/onboarding";
import { current } from "@/lib/plan";
import type { Account } from "./api";
import type { OpenPlan } from "./use-account-plans";

/**
 * "Get set up" (PLAN-08) for a signed-in student: `steps` (null: don't show), `reviewed(then)` once the review prompt is
 * copied (`then` runs when the step has ticked), `dismiss()` for good.
 */
export function useSetupSteps(acct: Account | null, open: OpenPlan | null) {
  const [setupOk, setSetupOk] = useState(false); // it may show (not dismissed, the tour out of the way)
  const [, setReviewed] = useState(false); // re-renders once the review prompt is copied (the flag lives in localStorage)
  useEffect(() => {
    setSetupOk(showSetup(localStorage, sessionStorage)); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  // The open account plan counts too, so a first course added here ticks step 2 at once.
  const steps = acct && setupOk ? progress({ ...acct, plans: [...acct.plans, { item_count: open ? current(open.local).items.length : 0 }] }, localStorage) : null;
  function reviewed(then: () => void) {
    remember(localStorage, REVIEWED_KEY);
    // Let "Copied" show before the step ticks (and the card may close).
    setTimeout(() => {
      setReviewed(true);
      then();
    }, 1200);
  }
  function dismiss() {
    remember(localStorage, DISMISSED_KEY);
    setSetupOk(false);
  }
  return { steps, reviewed, dismiss };
}
