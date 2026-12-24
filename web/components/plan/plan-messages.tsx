"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Banner } from "@/components/banner";
import { toast } from "@/components/toast";
import { signInUrl } from "@/lib/call-tool";
import { fill, type PlanMessage, planMessages, plural } from "@/lib/plan-text";
import { usePlannerState } from "./planner-context";
import { aimFocus, planName } from "./focus";
import { downloadPlan } from "./use-share";
import { backToPlan, useSignedOut } from "./use-signed-out";

const LINK = "hit-pad min-h-6 rounded-xs text-left font-semibold underline underline-offset-4 hover:no-underline";
const clock = (at: number) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(at);

/** A last change that did not hold. */
const LOST: PlanMessage["key"][] = ["notSaved", "notSavedAccount", "refused", "conflict", "signedOut", "gone"];

/**
 * What the student must know about keeping this plan, over the plan (PLAN-01, UX-04): not saved, offline, changed
 * somewhere else, signed out, a request that waits. The words are the client strings `b_…`. `empty`: nothing is planned
 * yet, so this is the moment to say where the plan is kept.
 */
export function PlanMessages({ empty }: { empty?: boolean }) {
  const { s, prefix, plan, flags, sync, account, connected, check, local, openWindow, dirty } = usePlannerState();
  const [closed, setClosed] = useState<string[]>([]);
  const open = account?.open ?? null;
  const signedOut = useSignedOut();
  // A message that goes away takes the focus with it: on to the plan's name.
  const close = (key: string) => {
    setClosed([...closed, key]);
    aimFocus(planName);
  };
  const seen = () => {
    local.seen();
    aimFocus(planName);
  };
  const messages = planMessages(flags, sync, open?.a.id, connected);
  // A change is made far down the page and these stand at its top: when one did not hold, the message at the bottom says it
  // too, in place of "removed" with its "Undo".
  const lost = messages.find((m) => LOST.includes(m.key))?.key;
  const box = useRef<HTMLDivElement>(null);
  const tell = useEffectEvent((key: string) => {
    if ((box.current?.getBoundingClientRect().top ?? 0) < 0) toast({ kind: "problem", text: key === "signedOut" ? signedOut() : s[`b_${key}`] });
  });
  useEffect(() => {
    if (!lost) return;
    const timer = setTimeout(() => tell(lost), 500); // after the focus has found its place (focus.ts), which may scroll
    return () => clearTimeout(timer);
  }, [lost]);
  const download = plan && (
    <button type="button" className={LINK} onClick={() => downloadPlan(plan)}>
      {s.downloadPlan}
    </button>
  );
  const button = (text: string, onClick: () => void) => (
    <button type="button" className={LINK} onClick={onClick}>
      {text}
    </button>
  );
  const link = (text: string, href: string) => (
    <a href={href} className={LINK}>
      {text}
    </a>
  );

  function parts(key: PlanMessage["key"]): { text: string; action?: React.ReactNode; other?: React.ReactNode; onClose?: () => void } {
    if (key === "notSaved") return { text: s.b_notSavedText, action: button(s.tryAgain, local.saveAgain), other: download };
    if (key === "noKeep") return { text: s.b_noKeepText, action: download };
    if (key === "newer" || key === "frozen") return { text: s[`b_${key}Text`], action: button(s.reload, () => location.reload()) };
    if (key === "signedOut") return { text: s.b_signedOutText, action: link(s.signInAgain, signInUrl(backToPlan(open?.a.id))), other: download };
    if (key === "otherTab") return flags.otherTab === "kept" ? { text: s.b_otherTabText, action: button(s.openHistory, () => openWindow({ kind: "history" })), onClose: seen } : { text: s.b_otherTabPlain, onClose: seen };
    if (key === "gone" && flags.otherTab === "deleted") return { text: s.b_goneText, onClose: seen };
    if (key === "offline") {
      const times = check.at && plan?.items.length ? fill(s.b_offlineChecks, { time: clock(check.at) }) : null;
      return { text: [open ? s.b_offlineAccount : s.b_offlineSafe, times, s.b_offlineNeeds].filter(Boolean).join(" ") };
    }
    return { text: s[`b_${key}Text`] };
  }

  const pending = open?.a.pending ?? [];
  // Undo only while the plan is still as the assistant left it: an edit since moves the version on.
  const undo = open?.undo && open.undo.at === open.a.version && !dirty ? open.undo : null;
  return (
    <div ref={box} role="status" aria-label={s.messages} className="flex flex-col gap-3 empty:hidden">
      {messages.map(({ key, tone }) => {
        const { text, action, other, onClose } = parts(key);
        return (
          <Banner key={key} tone={tone} title={s[`b_${key}`]} action={action} otherAction={other} {...(onClose ? { onClose, closeLabel: s.close } : { onClose: undefined })}>
            {text}
          </Banner>
        );
      })}
      {open && open.a.by && !closed.includes(`by ${open.a.id} ${open.a.version}`) && (
        <Banner
          tone="info"
          title={open.a.by === "assistant" ? s.b_assistant : s.b_agent}
          action={undo && button(s.undo, () => {
            void account?.undoAssistant(open.a.id, undo);
            aimFocus(planName);
          })}
          onClose={() => {
            account?.dismissUndo();
            close(`by ${open.a.id} ${open.a.version}`);
          }}
          closeLabel={s.close}
        />
      )}
      {pending.length > 0 && (
        <Banner tone="info" title={plural(s, "b_request", pending.length)} action={link(pending.length === 1 ? s.seeRequest : s.seeRequests, `${prefix}/approvals${pending.length === 1 ? `/${pending[0].id}` : ""}`)}>
          {pending.some((p) => p.action === "delete") ? fill(s.b_requestDelete, { name: open?.a.plan.title || s.untitled }) : s.b_requestText}
        </Banner>
      )}
      {empty && !open && !messages.length && !closed.includes("empty") && (
        <Banner tone="info" title={s.b_browserOnly} action={download} onClose={() => close("empty")} closeLabel={s.close}>
          {s.b_browserOnlyText}
        </Banner>
      )}
    </div>
  );
}
