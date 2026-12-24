"use client";

import { Check } from "lucide-react";
import { createContext, use } from "react";
import { CourseMenu } from "@/components/course-menu";
import type { CourseMenuStrings } from "@/components/course-menu-strings";
import { activePlan, itemIn, useMyPlans } from "@/components/plan/use-my-plan";
import { SaveButton } from "@/components/save-button";
import type { Dict, PartLabels } from "@/lib/i18n";

// The parts of a card on /saved that only the browser knows: what the list knows reaches them through this context,
// because the card itself is drawn on the server (actions.tsx).

export type CardContext = {
  s: Dict["savedPage"];
  /** The words of a course's "…" menu, the same as on Home. */
  menu: CourseMenuStrings;
  labels: Pick<PartLabels, "save" | "saveProblem" | "chosen">;
  prefix: string;
  tag: PartLabels["tag"];
  tray: readonly string[];
  onRemoved: (code: string) => void;
  onNotSaved: () => void;
  onCompare: (code: string) => void;
};

export const Cards = createContext<CardContext | null>(null);
export const useCards = () => use(Cards)!;

export type CardCourse = { code: string; title: string; periods: string[]; gone: boolean; official?: string | null };

/** "✓ Chosen" (to compare) or "✓ In plan" in the head of a card. */
export function CardState({ code }: { code: string }) {
  const { s, labels, tray } = useCards();
  const inPlan = itemIn(activePlan(useMyPlans()), code);
  const text = tray.includes(code) ? labels.chosen : inPlan ? s.inPlan : null;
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
  const { menu, labels, tag, prefix, onRemoved, onNotSaved, onCompare } = useCards();
  return (
    <>
      <CourseMenu code={code} {...course} s={menu} tag={tag} base={prefix} saved={{ compare: () => onCompare(code), remove: () => onRemoved(code) }} />
      <span data-bookmark={code} className="contents">
        <SaveButton code={code} labels={labels} onProblem={onNotSaved} onChange={(saved) => !saved && onRemoved(code)} />
      </span>
    </>
  );
}
