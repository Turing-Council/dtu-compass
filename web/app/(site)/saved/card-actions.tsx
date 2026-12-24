"use client";

import { Check, Ellipsis } from "lucide-react";
import { createContext, use } from "react";
import { LaterMenu } from "@/components/compare/later";
import type { PlanCourse } from "@/components/compare/plan-pick";
import { SaveButton } from "@/components/save-button";
import { buttonVariants } from "@/components/ui/button-variants";
import { fill } from "@/lib/format";
import type { Dict, PartLabels } from "@/lib/i18n";

// The parts of a card on /saved that only the browser knows: what the list knows reaches them through this context,
// because the card itself is drawn on the server (actions.tsx).

export type CardContext = {
  s: Dict["savedPage"];
  labels: Pick<PartLabels, "save" | "saveProblem" | "chosen">;
  prefix: string;
  tray: readonly string[];
  plan: ReadonlySet<string>;
  onRemoved: (code: string) => void;
  onNotSaved: () => void;
  onCompare: (code: string) => void;
  onAddToPlan: (course: PlanCourse) => void;
};

export const Cards = createContext<CardContext | null>(null);
export const useCards = () => use(Cards)!;

export type CardCourse = { code: string; title: string; periods: string[]; stopped: boolean; official?: string | null };

/** "✓ Chosen" (to compare) or "✓ In plan" in the head of a card. */
export function CardState({ code }: { code: string }) {
  const { s, labels, tray, plan } = useCards();
  const text = tray.includes(code) ? labels.chosen : plan.has(code) ? s.inPlan : null;
  if (!text) return null;
  return (
    <span className="flex min-w-0 items-center gap-1 text-small font-semibold text-good-text">
      <Check aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
      <span className="truncate max-[22.5rem]:sr-only">{text}</span>
    </span>
  );
}

/** The "…" menu and the bookmark in the corner of a card. */
export function CardActions({ code, ...course }: CardCourse) {
  const { s, labels, onRemoved, onNotSaved } = useCards();
  return (
    <>
      <LaterMenu
        load={() => import("./menus")}
        label={fill(s.actions, { code })}
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        menu={(m, trigger, defaultOpen) => <m.CardMenu code={code} {...course} trigger={trigger} defaultOpen={defaultOpen} />}
      >
        <Ellipsis aria-hidden strokeWidth={1.75} />
      </LaterMenu>
      <span data-bookmark={code} className="contents">
        <SaveButton code={code} labels={labels} onProblem={onNotSaved} onChange={(saved) => !saved && onRemoved(code)} />
      </span>
    </>
  );
}
