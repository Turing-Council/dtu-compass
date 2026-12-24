import type { ReactNode } from "react";
import { Key } from "@/components/key";
import { ects } from "@/lib/format";
import { type CategoryProgress, partState, say } from "@/lib/programme";
import { PART_INK } from "./part-colours";

/** One part of the degree with its bar: passed solid, planned striped. `action`: "Find courses", at the end of its last line; `children`: what is under it. */
export function PartRow({ part, status = true, action, children, s, locale }: { part: CategoryProgress; status?: boolean; action?: ReactNode; children?: ReactNode; s: Record<string, string>; locale: string }) {
  const share = (v: number) => `${part.required_ects > 0 ? Math.min(100, (v / part.required_ects) * 100) : 0}%`;
  return (
    <div className="flex flex-col gap-2 border-b py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <Key mark={part.kind} className="gap-2 text-body font-semibold text-foreground">
          {s[`part_${part.kind}`]}
        </Key>
        <span className="shrink-0 text-detail text-muted-foreground tabular-nums">
          <strong className="font-semibold text-foreground">{ects(part.planned_ects, locale)}</strong> {say(s, "ofEcts", { n: ects(part.required_ects, locale) })}
        </span>
      </div>
      <div aria-hidden className={`relative h-2 overflow-hidden rounded-xs bg-chart-track ${PART_INK[part.kind]}`}>
        <span className="absolute inset-y-0 left-0 bg-[repeating-linear-gradient(135deg,currentColor_0_3.5px,var(--card)_3.5px_5.5px)]" style={{ width: share(part.planned_ects) }} />
        <span className="absolute inset-y-0 left-0 bg-current" style={{ width: share(status ? part.passed_ects : part.planned_ects) }} />
      </div>
      <div className="flex items-baseline justify-between gap-3 text-detail text-muted-foreground">
        <span>{partState(s, part, locale, status)}</span>
        {action}
      </div>
      {children}
    </div>
  );
}
