"use client";

import { SignedOut } from "@/components/signed-out";
import { openHash } from "@/lib/my-plans";
import { usePlannerState } from "./planner-context";

/** Where signing in leads back to: the planner takes `#plan=…` out of the address, so an open account plan is named again. */
export const backToPlan = (id: string | undefined) => (id ? location.pathname + location.search + openHash(`acct:${id}`) : undefined);

/** "You are signed out", for the planner's windows and messages: signing in leads back to the open plan. */
export function useSignedOut() {
  const { w, account } = usePlannerState();
  const id = account?.open?.a.id;
  const signedOut = () => <SignedOut s={{ signedOutNow: w.signedOutNow, signInAgain: w.signInAgain }} to={backToPlan(id)} />;
  return signedOut;
}
