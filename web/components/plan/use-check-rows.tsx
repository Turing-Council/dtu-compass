"use client";

import { ArrowUpRight } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Issue } from "@/app/(site)/plan/actions";
import { notNow } from "@/lib/plan-checks";
import { type CheckRow, groupKey, planRows, type RowAction } from "@/lib/plan-rows";
import { checkedWhen } from "@/lib/plan-words";
import { aimFocus, menuOf } from "./focus";
import { MoveCourse, MoveThesis } from "./item-menu";
import { semesterId } from "./plan-semesters";
import { useOpenPlan, usePlannerState } from "./planner-context";
import { usePlanTerms } from "./use-plan-terms";
import { useTaken } from "./use-taken";

/** What an action is among the others of its finding. Not its words: they change with a new answer ("to January 2029"), and the button would lose the focus. */
export const actionKey = (action: RowAction, n: number) => `${n} ${action.kind} ${action.kind === "change" ? action.icon : ""}`;

/** The first button of the first finding that is left, on the screen. */
const nextCheck = () => [...document.querySelectorAll<HTMLElement>("[data-check] button, [data-check] a")].find((x) => x.checkVisibility());

/**
 * The findings of the open plan as rows, with their buttons (PLAN-05). `mine`: the plan can be changed. A fix takes its row
 * away at once; the next check of the server says whether it helped. `issues` leaves out what is about a course that is gone.
 * `from`: the server can't check the plan now, and these are from the check of then ("today 14:05"); whoever shows them says so.
 */
export function useCheckRows(mine: boolean) {
  const { s, w, locale, info, check, sharedKey, apply, openWindow, place } = usePlannerState();
  const { plan, active } = useOpenPlan();
  const { terms, now, term } = usePlanTerms();
  const { taken, just, mark, unmark } = useTaken();
  const [solved, setSolved] = useState<{ row: string; of?: string } | null>(null);

  const ids = new Set(plan.items.map((i) => i.item_id));
  const issues: Issue[] = (check.result?.issues ?? []).filter((i) => (!i.item_id || ids.has(i.item_id)) && i.related.every((id) => ids.has(id)));
  const hidden = solved && check.key === solved.of && sharedKey !== solved.of ? solved.row : null;
  const rows = planRows(issues, taken, { s, locale, plan, info, terms, now, versions: active.versions.slice(0, active.cursor + 1) }).filter((r) => r.key !== hidden);

  const from = notNow(check) && check.result && check.at ? checkedWhen(w, check.at, new Date().getTime(), locale) : null;

  // The next finding has the focus after a fix, and may be gone with the new answer: on to the one that is next then.
  const waiting = useRef(false);
  const answered = useEffectEvent(() => {
    if (!waiting.current || check.key !== sharedKey) return;
    waiting.current = false;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost) aimFocus(() => nextCheck() ?? document.getElementById(semesterId(term)) ?? document.getElementById("plan-week"));
  });
  useEffect(() => answered(), [check.key]);

  /** Does it, and puts the focus on the next finding, or on the semester when none is left. */
  function run(row: CheckRow, action: RowAction) {
    if (action.kind === "add") return openWindow({ kind: "add", term: action.term });
    if (action.kind === "taken") {
      mark(action.code, action.groups);
      return aimFocus(() => document.querySelector<HTMLElement>(`[data-check="taken ${action.code}"] button`));
    }
    if (action.kind !== "change") return;
    waiting.current = true;
    setSolved({ row: row.key, of: check.key });
    apply(action.change);
    const at = row.term ?? term;
    if (row.term) place.setTerm(at);
    aimFocus(() => nextCheck() ?? document.getElementById(semesterId(at)) ?? document.getElementById("plan-week"));
  }

  /** The button of an action, the `n`th of its finding. `primary`: as wide as the sheet it stands in. */
  function button(row: CheckRow, action: RowAction, { n = 0, primary, onDone }: { n?: number; primary?: boolean; onDone?: () => void } = {}): ReactNode {
    const look = primary ? ({ className: "w-full" } as const) : ({ variant: "secondary", size: "sm" } as const);
    if (action.kind === "link")
      return (
        <Button key={actionKey(action, n)} {...look} nativeButton={false} render={<a href={action.href} target="_blank" rel="noopener noreferrer" />}>
          {action.label}
          <ArrowUpRight aria-hidden strokeWidth={1.75} />
          <span className="sr-only"> {s.newTab}</span>
        </Button>
      );
    if (action.kind === "moveThesis") return <MoveThesis key={actionKey(action, n)} trigger={<Button {...look}>{action.label}</Button>} />;
    if (action.kind === "moveCourse") return <MoveCourse key={actionKey(action, n)} term={action.term} trigger={<Button {...look}>{action.label}</Button>} />;
    return (
      <Button
        key={actionKey(action, n)}
        {...look}
        onClick={() => {
          onDone?.();
          run(row, action);
        }}
      >
        {action.label}
      </Button>
    );
  }

  return {
    rows,
    issues,
    from,
    just,
    run,
    button,
    /** "I haven't taken what it builds on", for the menu of a course that has something to take back. */
    notTaken(itemId: string) {
      const groups = issues.filter((i) => i.code === "recommended_prereq_missing" && i.item_id === itemId).map((i) => groupKey(i.missing_any_of)).filter((g) => taken.has(g));
      if (!mine || !groups.length) return undefined;
      return () => {
        unmark(groups);
        aimFocus(() => menuOf(itemId));
      };
    },
    undoTaken(groups: string[]) {
      unmark(groups);
      aimFocus(nextCheck);
    },
  };
}
export type CheckRows = ReturnType<typeof useCheckRows>;
