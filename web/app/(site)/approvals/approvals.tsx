"use client";

import { startTransition, useCallback, useEffect, useOptimistic, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { HoldButton } from "@/components/motion/hold-button";
import { buttonVariants } from "@/components/ui/button-variants";
import type { components } from "@/lib/api/schema";
import { Confirmed } from "../account/confirmed";

type S = Record<string, string>;
const fill = (t: string, vars: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
const CARD = "glass handoff mt-6 rounded-lg border p-5 sm:p-6"; // handoff: fades in over the skeleton

type Approval = components["schemas"]["ApprovalOut"];
type Decided = components["schemas"]["DecideApprovalOut"];
type Answer<T> = { status: number; body: T | { code?: string } | null };
const NONE: Approval[] = [];

/** A same-origin POST with the session cookie (CSRF: the api checks Sec-Fetch-Site / Origin). */
async function post<T>(path: "/api/v1/list_approvals" | "/api/v1/decide_approval", body: object): Promise<Answer<T>> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch {
    return { status: 0, body: null };
  }
}

const code = (a: Answer<unknown>) => (a.body && typeof a.body === "object" && "code" in a.body ? a.body.code : undefined);

/**
 * The owner's open requests (AGT-08). Approve applies exactly what the agent asked for; the api asks for a sign-in
 * within the last 10 minutes first, so an old session is sent through the council sign-in again (`reauth=1`) and
 * comes back here to click Approve once more. Agent-written text (plan title, requested changes) is shown as text.
 */
export function Approvals({ s, locale, focus }: { s: S; locale: "en" | "da"; focus: string | null }) {
  const [list, setList] = useState<Approval[] | "loading" | "signedOut" | "unavailable">("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  // A decided request leaves the list at once and comes back if deciding fails (T10).
  const [shown, drop] = useOptimistic(Array.isArray(list) ? list : NONE, (cur: Approval[], id: string) => cur.filter((a) => a.approval_id !== id));
  const noteRef = useRef<HTMLParagraphElement>(null);

  const load = useCallback(async () => {
    const r = await post<{ approvals: Approval[] }>("/api/v1/list_approvals", {});
    if (r.status === 401) return setList("signedOut");
    if (r.status !== 200 || !r.body || !("approvals" in r.body)) return setList("unavailable");
    setList(r.body.approvals);
  }, []);
  useEffect(() => {
    void load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [load]);

  /** The request's card goes at once, so focus moves to the note that reports the result (it was on the card's button). */
  function decide(a: Approval, decision: "approve" | "reject") {
    flushSync(() => {
      setBusy(true);
      setNote(s.working);
    });
    noteRef.current?.focus();
    startTransition(async () => {
      drop(a.approval_id);
      const r = await post<Decided>("/api/v1/decide_approval", { approval_id: a.approval_id, decision });
      if (code(r) === "recent_sign_in_required") {
        setNote(s.reauth);
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the api's sign-in, not a Next page
        location.assign(`/api/auth/login?reauth=1&return_to=${encodeURIComponent(location.pathname)}`);
        return;
      }
      setBusy(false);
      const status = r.status === 200 && r.body && "status" in r.body ? r.body.status : null;
      const c = code(r);
      setNote(status ? s[status] : c === "approval_closed" ? s.closed : c === "approval_expired" ? s.expired : s.failed);
      if (status || c === "approval_closed" || c === "approval_expired") await load();
    });
  }

  const when = (iso: string) => new Date(iso).toLocaleString(locale === "da" ? "da-DK" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  const status = (
    <p ref={noteRef} tabIndex={-1} role="status" className="mt-6 outline-none empty:hidden">
      {note === s.applied || note === s.deleted ? <Confirmed>{note}</Confirmed> : note}
    </p>
  );
  if (list === "loading") return <ApprovalSkeleton label={s.loading} />;
  if (list === "unavailable") return <p className={CARD}>{s.unavailable}</p>;
  if (list === "signedOut") {
    return (
      <div className={`${CARD} flex flex-wrap items-center gap-4`}>
        <p>{s.signedOut}</p>
        <a className={buttonVariants({ size: "lg" })} href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`}>
          {s.signIn}
        </a>
      </div>
    );
  }
  // The request the agent linked to comes first.
  const sorted = [...shown].sort((a, b) => Number(b.approval_id === focus) - Number(a.approval_id === focus));
  return (
    <>
      {status}
      {focus && !list.some((a) => a.approval_id === focus) && <p className="glass mt-6 rounded-lg border border-dashed px-5 py-4">{s.notOpen}</p>}
      {list.length === 0 && <p className={`${CARD} text-muted-foreground`}>{s.empty}</p>}
      <ul className="mt-6 flex flex-col gap-4">
        {sorted.map((a) => (
          <li key={a.approval_id} className={`glass handoff rounded-lg border p-5 sm:p-6 ${a.approval_id === focus ? "border-ring" : ""}`}>
            <p className="label-mono text-muted-foreground [overflow-wrap:anywhere]">{a.plan_title_untrusted}</p>
            <h2 className="mt-1 text-body font-semibold">{s[`action_${a.action}`]}</h2>
            <p className="mt-2 text-caption font-normal">{s.requested}</p>
            <ul className="mt-2 rounded-md border bg-card px-3 py-2 font-mono text-caption [overflow-wrap:anywhere]">
              {a.requested_untrusted.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            <p className="mt-3 text-caption font-normal text-muted-foreground tabular-nums">
              {a.requested_by === "assistant" ? s.byAssistant : s.byAgent}
              {a.client_id_untrusted && <span className="font-mono [overflow-wrap:anywhere]"> ({a.client_id_untrusted})</span>}
              {" · "}
              {fill(s.asked, { when: when(a.created_at) })} · {fill(s.expires, { when: when(a.expires_at) })}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
              {a.action === "delete" ? (
                // Approving deletes the plan for good: hold to confirm (T12). The other actions can be undone.
                <HoldButton
                  onConfirm={() => decide(a, "approve")}
                  disabled={busy}
                  className={buttonVariants({ variant: "destructive", size: "lg" })}
                  strings={{ label: s.approveHold, hint: s.approveHoldHint, holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.working }}
                />
              ) : (
                <button type="button" className={buttonVariants({ size: "lg" })} disabled={busy} onClick={() => decide(a, "approve")}>
                  {s.approve}
                </button>
              )}
              <button type="button" className={buttonVariants({ variant: "secondary", size: "lg" })} disabled={busy} onClick={() => decide(a, "reject")}>
                {s.reject}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** One request card's shape while the list loads (T15), so the first card doesn't push the page down. */
function ApprovalSkeleton({ label }: { label: string }) {
  const bar = "rounded-sm bg-muted";
  return (
    <div className={CARD} aria-busy="true">
      <p className="sr-only">{label}</p>
      <div aria-hidden>
        <div className={`${bar} h-4 w-32`} />
        <div className={`${bar} mt-2 h-5 w-64 max-w-full`} />
        <div className={`${bar} mt-3 h-4 w-24`} />
        <div className="mt-2 h-9 rounded-md border bg-card" />
        <div className={`${bar} mt-3 h-4 w-3/4`} />
        <div className="mt-4 flex gap-2 border-t pt-4">
          <div className="h-11 w-28 rounded-full bg-muted" />
          <div className="h-11 w-24 rounded-full border" />
        </div>
      </div>
    </div>
  );
}
