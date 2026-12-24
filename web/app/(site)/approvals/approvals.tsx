"use client";

import { useCallback, useEffect, useState } from "react";
import { ApprovalCard, type ApprovalStrings } from "@/components/approval-card";
import { Banner } from "@/components/banner";
import { EmptyState } from "@/components/empty-state";
import { NotLoaded, type PersonalStrings, usePersonal } from "@/components/personal";
import { SignedOut } from "@/components/signed-out";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast";
import { type Approval, withNew } from "@/lib/approval";
import { callTool } from "@/lib/call-tool";
import type { Dict } from "@/lib/i18n";

/** The open requests; "out" when signed out, null when they could not load. */
async function openRequests() {
  const r = await callTool("/api/v1/list_approvals");
  return r.status === 401 ? "out" : (r.body?.approvals ?? null);
}

type Props = { s: Dict["approvals"]["page"]; personal: PersonalStrings; card: ApprovalStrings; locale: "en" | "da"; path: string; focus: string | null };

/** The owner's requests (AGT-08). The one the link names (`focus`) comes first. */
export function Approvals({ s, personal, ...rest }: Props) {
  const [state, retry] = usePersonal(openRequests);
  if (typeof state === "string")
    return (
      <NotLoaded state={state} retry={retry} s={personal} signedOut={s.signedOut} title={s.unavailable} text={s.unavailableText}>
        <div className="rounded-xl border bg-card p-(--card-pad)">
          <Skeleton of="text" />
        </div>
      </NotLoaded>
    );
  return <Requests s={s} first={state.data} {...rest} />;
}

function Requests({ s, card, locale, path, focus, first }: Omit<Props, "personal"> & { first: Approval[] }) {
  const [open, setOpen] = useState(first);
  const [shown, setShown] = useState(() => [...first].sort((a, b) => Number(b.approval_id === focus) - Number(a.approval_id === focus)));
  const again = useCallback(async () => {
    const now = await openRequests();
    if (now === "out") toast({ kind: "problem", text: <SignedOut s={card} /> });
    if (!Array.isArray(now)) return; // what is on the page stays
    setOpen(now);
    setShown((cards) => withNew(cards, now));
  }, [card]);
  // Back from the chat: a request may be new, or answered there.
  useEffect(() => {
    const look = () => document.visibilityState === "visible" && void again();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [again]);

  return (
    <div className="flex flex-col gap-4">
      {focus && !shown.some((a) => a.approval_id === focus) && (
        <Banner title={s.notOpen} role="status">
          {s.notOpenText}
        </Banner>
      )}
      {shown.length === 0 && <EmptyState title={s.empty}>{s.emptyText}</EmptyState>}
      {shown.map((a) => (
        <ApprovalCard key={a.approval_id} a={a} gone={!open.some((o) => o.approval_id === a.approval_id)} s={card} locale={locale} path={path} />
      ))}
    </div>
  );
}
