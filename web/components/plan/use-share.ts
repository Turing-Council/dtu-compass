"use client";

import { useEffect, useState } from "react";
import { type Failed, planLink } from "@/app/(site)/plan/actions";
import { useConfirm } from "@/components/motion/use-confirm";
import { type LocalPlan, type Plan, stripGrades } from "@/lib/plan";
import { planFileName, type S } from "@/lib/plan-text";
import { isFailed } from "./api";

/** Gives the student a file made here. */
export function saveFile(content: string, type: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** PLAN-01: exported JSON never includes grades. */
export const downloadPlan = (plan: Plan) => saveFile(JSON.stringify(stripGrades(plan), null, 2), "application/json", planFileName(plan.title));

/**
 * "Copy link" (PLAN-01): `copy` makes a link without grades and puts it on the clipboard. `link` is the address and what
 * to say about it (null until asked, or once the plan changes; `url` "" when making it failed), `busy` while it is made,
 * `done` for a moment after it was copied. `prefix`: the page language's path prefix.
 */
export function usePlanLink(s: S, plan: Plan, active: LocalPlan, prefix: string) {
  const [link, setLink] = useState<{ url: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, confirmed] = useConfirm();
  useEffect(() => {
    setLink(null); // eslint-disable-line react-hooks/set-state-in-effect -- a link is for the version it was made from
  }, [plan.title, active.id, active.cursor]);

  async function copy() {
    if (busy) return;
    setBusy(true);
    const res = await planLink(stripGrades(plan)).catch((): Failed => ({ error: "unavailable" }));
    setBusy(false);
    if (isFailed(res) || !res.fragment) return setLink({ url: "", msg: s.linkFailed });
    const url = `${location.origin}${prefix}/plan/import#${res.fragment}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return setLink({ url, msg: s.copyByHand }); // the link is shown below to copy by hand: no "Copied"
    }
    setLink({ url, msg: s.copied });
    confirmed();
  }

  return { link, busy, done, copy };
}
