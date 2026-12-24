"use client";

import { useRef, useState } from "react";
import { type Failed, planLink } from "@/app/(site)/plan/actions";
import { useConfirm } from "@/components/motion/use-confirm";
import { latest } from "@/lib/latest";
import { forLink, type LinkChoices, type Plan } from "@/lib/plan";
import { linkKey, linkNow, type MadeLink, NOTHING_MORE, switchChoice } from "@/lib/plan-share";
import { isFailed } from "./api";

/**
 * The link of "Share this plan" (SHR-01, PLAN-01). Nothing is sent before `make`, and then only what the link may hold; both switches are off at first. `link` is
 * the answer for the plan and the switches as they are now, so a link to an earlier state is never shown or copied. Once
 * a link was asked for, a switch makes a new one (`renewing`). `copied` for two seconds. `prefix`: the page language's path prefix.
 */
export function useShareLink(plan: Plan, prefix: string) {
  const [choices, setChoices] = useState(NOTHING_MORE);
  const [made, setMade] = useState<MadeLink | null>(null);
  const [asked, setAsked] = useState<string | null>(null); // what the link on its way holds
  const [ask] = useState(latest);
  const [done, confirmed] = useConfirm(2000);
  const [taken, setTaken] = useState(""); // the address that was copied: a newer one is not "Copied"
  const field = useRef<HTMLInputElement>(null);
  const link = linkNow(made, plan, choices);

  async function make(next: Required<LinkChoices> = choices) {
    const key = linkKey(plan, next);
    const isLast = ask();
    setAsked(key);
    const res = await planLink(forLink(plan, next), next).catch((): Failed => ({ error: "unavailable" }));
    if (!isLast()) return;
    setAsked(null);
    if (isFailed(res)) setMade({ key, failed: res.error === "invalid" ? "too-big" : "again" });
    else setMade(res.fragment ? { key, url: `${location.origin}${prefix}/plan/import#${res.fragment}` } : { key, failed: "again" });
  }
  function change(which: keyof LinkChoices, on: boolean) {
    const next = switchChoice(choices, which, on);
    setChoices(next);
    if (link || asked) void make(next);
  }
  async function copy() {
    if (!link || !("url" in link)) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setTaken(link.url);
      confirmed();
    } catch {
      field.current?.select(); // the browser does not let us: the address is marked, to copy by hand
      field.current?.focus();
    }
  }
  const busy = asked === linkKey(plan, choices);
  const renewing = busy && !!made && "url" in made && !link; // a switch was pressed: the field stays in its place
  return { choices, change, link, busy, renewing, make: () => void make(), copy, copied: done && !!link && "url" in link && link.url === taken, field };
}
