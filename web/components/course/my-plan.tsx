"use client";

import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { Banner } from "@/components/banner";
import { fill } from "@/lib/format";
import { activePlan, itemIn, useMyPlans } from "@/components/plan/use-my-plan";

// Small parts of the course page that come from the plan in this browser. The server draws nothing in their place.

const PASSED = "inline-flex h-6.5 w-fit shrink-0 items-center gap-1 rounded-sm bg-good-surface px-2 text-small font-semibold whitespace-nowrap text-good-text";

/** "You passed 02402": which of these courses your plan says you passed. */
export function Passed({ codes, text }: { codes: readonly string[]; text: string }) {
  const plan = activePlan(useMyPlans());
  return codes
    .filter((code) => plan?.items.some((i) => i.code === code && i.status === "passed"))
    .map((code) => (
      <span key={code} className={PASSED}>
        <CheckIcon aria-hidden strokeWidth={1.75} className="size-3.5" />
        {fill(text, { code })}
      </span>
    ));
}

/** Your plan has a course that overlaps with this one: said at the top, before you add it. */
export function Overlap({ code, overlaps, compareHref, s }: { code: string; overlaps: readonly string[]; compareHref: string; s: { title: string; text: string; action: string } }) {
  const plan = activePlan(useMyPlans());
  const other = overlaps.find((x) => itemIn(plan, x));
  if (!other) return null;
  return (
    <Banner
      tone="warning"
      title={fill(s.title, { code: other })}
      className="handoff"
      action={
        <Link prefetch={false} href={`${compareHref}?c=${code},${other}`} className="hit-pad rounded-xs text-detail font-semibold text-link underline-offset-4 hover:underline">
          {s.action}
        </Link>
      }
    >
      {s.text}
    </Banner>
  );
}
