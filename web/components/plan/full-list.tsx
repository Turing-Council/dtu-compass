"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Window } from "@/components/ui/dialog";
import { fill, type S } from "@/lib/plan-text";
import { DeletePlan } from "./delete-plan";
import type { WindowProps } from "./panel-window";

/** A plan in a list of plans. `detail`: "52.5 of 120 ECTS"; null when it is not known here. */
export type PlanEntry = { key: string; name: string; detail: string | null; open: boolean };

export type FullListProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  /** The plans that count, all in the same place. */
  plans: PlanEntry[];
  max: number;
  where: "browser" | "account";
  /** After the student said yes to deleting this one. What was started goes on then. */
  onDelete: (key: string) => void;
};

/** "You already have 5 plans": one has to go before another can come. Pressing one asks first. */
export function FullList({ s, plans, max, where, onDelete, open, ...props }: FullListProps) {
  const [asked, setAsked] = useState<PlanEntry | null>(null);
  return (
      <Window {...props} open={open} title={fill(s.fullTitle, { n: plans.length })} text={fill(where === "browser" ? s.fullBrowser : s.fullAccount, { n: max })} closeLabel={s.close} contentClassName="gap-0">
        <ul>
          {plans.map((p) => (
            <li key={p.key} className="not-last:border-b">
              <button type="button" onClick={() => setAsked(p)} className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-md px-2 py-2.5 text-left hover:bg-muted">
                <Trash2 aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
                <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                  <span className="text-body font-medium">
                    <span className="sr-only">{s.deletePlan}: </span>
                    {p.name}
                  </span>
                  <span className="text-detail text-muted-foreground empty:hidden">{[p.detail, p.open && s.openNow].filter(Boolean).join(", ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      {asked && (
        <DeletePlan
          s={s}
          open={open}
          onOpenChange={(next) => !next && setAsked(null)}
          name={asked.name}
          where={where}
          onDelete={() => onDelete(asked.key)}
        />
      )}
    </Window>
  );
}
