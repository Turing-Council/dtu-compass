"use client";

import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";
import { CourseCode } from "@/components/course-code";
import { Signal } from "@/components/signal";
import { Checkbox } from "@/components/ui/checkbox";

export type PickStatus = { tone: "good" | "problem" | "warning"; text: string } | null;

/**
 * A course that can be ticked; the whole row is the press target. `status`: what it would do to the week. `out`: why it can't
 * be added ("Autumn only", "In your plan"), instead of the numbers.
 */
export function PickRow({ code, title, facts, status, out, numbers, checked, onChange }: { code: string; title: string; facts: string; status: PickStatus; out?: string; numbers?: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  const off = out !== undefined;
  return (
    <li className="border-b">
      <label className={`relative flex items-start gap-3.5 px-4 py-3 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring lg:px-6 lg:py-3.5 ${off ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer hover:bg-muted"}`}>
        <Checkbox checked={checked && !off} disabled={off} onChange={(e) => onChange(e.target.checked)} aria-labelledby={`${id}-name`} aria-describedby={`${id}-facts ${id}-${off ? "out" : "status"}`} className="lg:mt-0.5" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span id={`${id}-name`} className="flex min-w-0 flex-col gap-x-2 gap-y-0.5 lg:flex-row lg:items-start">
            <span className="text-detail font-semibold tabular-nums lg:hidden">{code}</span>
            <CourseCode code={code} className="max-lg:hidden" />
            <span className="min-w-0 text-body font-semibold [overflow-wrap:anywhere] lg:pt-0.5">{title}</span>
          </span>
          <span id={`${id}-facts`} className="text-detail text-muted-foreground">
            {facts}
          </span>
          <span id={`${id}-status`} className={`flex items-start gap-1.5 text-small font-semibold empty:hidden ${status?.tone === "problem" ? "text-bad-text" : status?.tone === "warning" ? "text-check-text" : "text-good-text"}`}>
            {status && !off && (
              <>
                {status.tone === "good" ? <Check aria-hidden strokeWidth={2} className="size-4 shrink-0" /> : <Signal kind={status.tone} size="sm" />}
                <span className="min-w-0">{status.text}</span>
              </>
            )}
          </span>
        </span>
        <span className="shrink-0">{off ? <span id={`${id}-out`} className="text-detail">{out}</span> : numbers}</span>
      </label>
    </li>
  );
}
