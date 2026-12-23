"use client";

import { useRef } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { ProgressButton } from "@/components/motion/progress-button";
import { useAccountImport } from "@/components/plan/use-account-import";
import { buttonVariants } from "@/components/ui/button-variants";
import { current, type LocalPlan } from "@/lib/plan";
import { fill, type S } from "@/lib/plan-text";
import { BTN_PRIMARY } from "./shared";

/**
 * Signed in with plans in this browser (PLAN-01): per plan, "Import as new plan" (create_plan from the plan without
 * grades, then one edit_plan that puts the grades back: lib/plan.ts importToAccount) or "Discard". Nothing happens
 * without a click; the local copy is removed only after the account has the whole plan. Once the account plan exists
 * its id stays on the local plan, so a retry never creates a second one. One action at a time (no double import).
 */
export function AccountImport({
  s,
  signedIn,
  plans,
  onImported,
  onLink,
  onRemove,
  onDiscard,
}: {
  s: S;
  signedIn: boolean;
  plans: LocalPlan[];
  onImported: (accountId: string) => void;
  onLink: (id: string, accountId: string) => void;
  onRemove: (id: string) => void;
  onDiscard: () => void;
}) {
  const { busy, msg, importPlan, discard } = useAccountImport({ s, onImported, onLink, onRemove, onDiscard });
  const box = useRef<HTMLElement>(null);
  if (!signedIn || (plans.length === 0 && !msg)) return null;

  return (
    <section ref={box} tabIndex={-1} className="mt-6 rounded-lg border border-border-strong bg-card p-4 outline-none md:p-5">
      {plans.length > 0 && (
        <>
          <h2 className="text-[1.125rem] leading-7 font-semibold">{s.accountH}</h2>
          <p className="mt-1 text-caption font-normal text-muted-foreground">{s.accountLead}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">{current(p).title || s.untitled}</span>
                {busy && busy !== p.id ? (
                  // Another plan is importing: one at a time (a ProgressButton has no disabled state).
                  <button type="button" className={BTN_PRIMARY} disabled>
                    {s.importToAccount}
                  </button>
                ) : (
                  <ProgressButton pending={busy === p.id} pendingLabel={s.importing} doneLabel="" className="h-11 px-5 text-body" onClick={() => importPlan(p)}>
                    {s.importToAccount}
                  </ProgressButton>
                )}
                <HoldButton
                  className={`${buttonVariants({ variant: "destructive" })} max-md:min-h-11 pointer-coarse:min-h-11`}
                  disabled={busy !== null}
                  onConfirm={() => {
                    discard(p);
                    box.current?.focus(); // its row (and the button that had focus) is gone; the message below says what happened
                  }}
                  strings={{ label: s.holdDiscard, hint: fill(s.discardConfirm, { title: current(p).title || s.untitled }), holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.discarded }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      <p role="status" className="mt-2 text-caption font-normal empty:hidden">
        {msg}
      </p>
    </section>
  );
}
