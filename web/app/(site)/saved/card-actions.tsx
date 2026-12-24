"use client";

import { ArrowLeftRight, Bookmark, Check, Ellipsis, ExternalLink, Flag, Plus, ThumbsUp } from "lucide-react";
import { createContext, use } from "react";
import type { PlanCourse } from "@/components/compare/plan-pick";
import { SaveButton } from "@/components/save-button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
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
const useCards = () => use(Cards)!;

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
export function CardActions({ code, title, periods, stopped, official }: { code: string; title: string; periods: string[]; stopped: boolean; official?: string | null }) {
  const { s, labels, prefix, tray, plan, onRemoved, onNotSaved, onCompare, onAddToPlan } = useCards();
  const m = s.menu;
  const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;
  const inPlan = plan.has(code);
  const chosen = tray.includes(code);
  return (
    <>
      <Menu
        title={title}
        closeLabel={s.close}
        align="end"
        trigger={
          <button type="button" aria-label={fill(s.actions, { code })} className={buttonVariants({ variant: "ghost", size: "icon-sm" })}>
            <Ellipsis {...icon} />
          </button>
        }
      >
        {inPlan ? (
          <MenuItem icon={<Check {...icon} />} label={m.inPlan} href={`${prefix}/plan`} />
        ) : (
          !stopped && <MenuItem icon={<Plus {...icon} />} label={m.addToPlan} onSelect={() => onAddToPlan({ code, periods })} />
        )}
        <MenuItem icon={<ArrowLeftRight {...icon} />} label={chosen ? m.chosen : m.compare} selected={chosen || undefined} onSelect={() => onCompare(code)} />
        <MenuItem icon={<Bookmark {...icon} />} label={m.remove} onSelect={() => onRemoved(code)} />
        <MenuItem icon={<ThumbsUp {...icon} />} label={m.more} href={`${prefix}/search?like=${code}`} />
        <MenuDivider />
        {official && <MenuItem icon={<ExternalLink {...icon} />} label={m.official} href={official} />}
        <MenuItem icon={<Flag {...icon} />} label={m.report} href={`${prefix}/course/${code}#report`} />
      </Menu>
      <span data-bookmark={code} className="contents">
        <SaveButton code={code} labels={labels} onProblem={onNotSaved} onChange={(saved) => !saved && onRemoved(code)} />
      </span>
    </>
  );
}
