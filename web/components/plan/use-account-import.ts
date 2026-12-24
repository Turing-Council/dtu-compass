"use client";

import { useState } from "react";
import { current, importToAccount, type LocalPlan } from "@/lib/plan";
import { fill, type S } from "@/lib/plan-text";
import { postJson } from "./api";

/**
 * Signed in with plans in this browser (PLAN-01): `importPlan` makes one an account plan (create_plan from the plan
 * without grades, then one edit_plan that puts the grades back: lib/plan.ts importToAccount), `discard` drops one.
 * Nothing happens without a call; the local copy goes (`onRemove`) only after the account has the whole plan. Once the
 * account plan exists its id stays on the local plan (`onLink`), so a retry never creates a second one. `busy`: the
 * plan being imported, one at a time. `msg`: what just happened.
 */
export function useAccountImport({
  s,
  onImported,
  onLink,
  onRemove,
  onDiscard,
}: {
  s: S;
  onImported: (accountId: string) => void;
  onLink: (id: string, accountId: string) => void;
  onRemove: (id: string) => void;
  onDiscard: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  async function importPlan(p: LocalPlan) {
    if (busy) return; // one at a time
    const title = current(p).title || s.untitled;
    setBusy(p.id);
    const { accountId, done } = await importToAccount(p, title, postJson);
    setBusy(null);
    setMsg(fill(done ? s.imported : s.importFailed, { title }));
    if (done) onRemove(p.id);
    else if (accountId) onLink(p.id, accountId); // a retry only sends the grades again
    if (done && accountId) onImported(accountId); // it shows up in the planner from the account at once
  }

  function discard(p: LocalPlan) {
    setMsg(fill(s.discardedPlan, { title: current(p).title || s.untitled }));
    onDiscard(); // the last discarded plan can still be recovered by hand, like a deleted one
    onRemove(p.id);
  }

  return { busy, msg, importPlan, discard };
}
