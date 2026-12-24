"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { Signal } from "@/components/signal";
import { SignedOut } from "@/components/signed-out";
import { buttonVariants } from "@/components/ui/button-variants";
import { useLater } from "@/components/use-later";
import { type Approval, type Outcome, goneOutcome, onAnswered, programName, refusedOutcome, tellAnswered } from "@/lib/approval";
import { callTool, signInUrl } from "@/lib/call-tool";
import { fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { whenText } from "@/lib/when";

const loadSignIn = () => import("@/components/sign-in-again").then((m) => ({ default: m.SignInAgain }));

export type ApprovalStrings = Dict["assistant"]["request"];

/**
 * One request of an assistant (AGT-08), on /approvals and in the assistant: what would happen, who asked, and the two answers. A
 * deletion is confirmed by holding; "Keep the plan" is one press. The card stays and says what became of it. An old sign-in is asked
 * to sign in again, back to this request; nothing changes before that. Titles and changes are text people or programs wrote: shown
 * as text (SEC-06). `gone`: the server's list no longer has it.
 */
export function ApprovalCard({ a, gone, s, locale, path, heading: Heading = "h2" }: { a: Approval; gone?: boolean; s: ApprovalStrings; locale: "en" | "da"; path: string; heading?: "h2" | "h3" }) {
  const [now] = useState(() => new Date());
  const [answered, setAnswered] = useState<Outcome>();
  const [mine, setMine] = useState(false); // answered here: the focus was on a button that is gone now
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>(); // the server's own words, when it will never do this
  const [problem, setProblem] = useState<"failed" | "signedOut">();
  const signIn = useLater(loadSignIn);
  const result = useRef<HTMLParagraphElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const id = useId();
  const outcome = answered ?? (gone ? goneOutcome(a, now) : undefined);

  useEffect(() => onAnswered((e) => e.id === a.approval_id && setAnswered(e.outcome)), [a.approval_id]);
  useEffect(() => {
    if (mine) result.current?.focus();
  }, [mine]);

  async function decide(decision: "approve" | "reject") {
    if (busy) return;
    setBusy(true);
    setProblem(undefined);
    const r = await callTool("/api/v1/decide_approval", { approval_id: a.approval_id, decision });
    setBusy(false);
    if (r.code === "recent_sign_in_required") return signIn.setOpen(true);
    if (r.code === "shared_by_link_only") return setRefused(r.message ?? s.failed);
    const end = r.body?.status ?? refusedOutcome(r.code);
    if (!end) return setProblem(r.status === 401 ? "signedOut" : "failed");
    setAnswered(end);
    setMine(true);
    tellAnswered({ id: a.approval_id, outcome: end });
  }

  const deletes = a.action === "delete";
  const good = outcome === "deleted" || outcome === "applied";
  const name = programName(a.client_id_untrusted);
  const by = a.requested_by === "assistant" ? s.byAssistant : name ? s.byName : s.byProgram;
  return (
    <article aria-labelledby={id} aria-busy={busy || undefined} className="flex flex-col gap-3.5 rounded-xl border bg-card p-(--card-pad)">
      <div className="flex gap-3">
        <Signal kind={good ? "good" : outcome ? "tip" : deletes ? "problem" : "warning"} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Heading id={id} className="pt-px text-body font-semibold [overflow-wrap:anywhere]">
            {fill(s[a.action], { title: a.plan_title_untrusted || s.untitled })}
          </Heading>
          <p className="text-detail text-muted-foreground">{fill(by, { name: name ?? "", when: whenText(a.created_at, now, locale, s.when) })}</p>
          {!outcome && deletes && <p className="text-detail text-muted-foreground">{s.deleteText}</p>}
          {!outcome && a.action === "edit" && (
            <ul className="mt-1.5 flex flex-col gap-1 rounded-md bg-muted px-3 py-2 text-detail [overflow-wrap:anywhere]">
              {a.requested_untrusted.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {outcome ? (
        <p ref={result} tabIndex={-1} className={`text-detail font-semibold outline-none ${good ? "text-good-text" : "text-muted-foreground"}`}>
          {s[outcome]}
        </p>
      ) : (
        <>
          <div ref={buttons} className="flex flex-wrap gap-2 max-sm:*:flex-auto max-sm:*:shrink-0">
            {deletes ? (
              <HoldButton
                onConfirm={() => void decide("approve")}
                className={buttonVariants({ variant: "secondary" })}
                strings={{ label: s.hold, hint: s.holdHint, holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.working }}
              />
            ) : (
              !refused && (
                <button type="button" onClick={() => void decide("approve")} className={buttonVariants({ variant: "secondary" })}>
                  {s.approve}
                </button>
              )
            )}
            <button type="button" onClick={() => void decide("reject")} className={buttonVariants({ variant: refused ? "secondary" : "ghost" })}>
              {deletes ? s.keep : s.reject}
            </button>
          </div>
          {(problem || refused) && (
            <p role="alert" className="text-detail text-bad-text">
              {refused ?? (problem === "signedOut" ? <SignedOut s={s} to={`${path}/${a.approval_id}`} /> : s.failed)}
            </p>
          )}
        </>
      )}
      {signIn.Part && (
        <signIn.Part
          open={signIn.open}
          onOpenChange={signIn.setOpen}
          title={deletes ? s.reauthDelete : s.reauthApprove}
          text={s.reauthText}
          href={signInUrl(`${path}/${a.approval_id}`, true)}
          action={s.signInAgain}
          cancel={s.cancel}
          closeLabel={s.close}
          finalFocus={() => buttons.current?.querySelector("button") ?? true}
        />
      )}
      {signIn.problem}
    </article>
  );
}
