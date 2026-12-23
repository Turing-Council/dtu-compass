"use client";

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { Switch } from "@/components/motion/switch";
import { useBoardFocus, useFoldedSemesters, useNewCards } from "@/components/plan/use-board";
import { useCardDrag } from "@/components/plan/use-card-drag";
import { type LocalPlan, type Plan } from "@/lib/plan";
import { itemCategories } from "@/lib/programme";
import type { CourseInfo } from "./actions";
import { DRAG_CSS } from "@/components/plan/drag";
import { type Check, issuesFor as issuesOf, problemsOf, semesterProblems } from "@/lib/plan-checks";
import { ectsText, fill, type S } from "@/lib/plan-text";
import { type Info, laterTerms, nextSemesterEnd, semesterEcts, semesterGroups, summary } from "@/lib/plan-view";
import { BTN } from "./shared";
import { Ctx, Edit, moveItem } from "./board-context";
import { Checks } from "./checks";
import { Semester } from "./semester";
import { Sheet } from "./sheet";

/** Timeline, week grids and the checks panel for one plan. */
export function Board({
  s,
  locale,
  plan,
  local,
  info,
  addInfo,
  check,
  edit,
  say,
  setView,
  tn,
  readOnly = false,
  undo,
}: {
  s: S;
  locale: "en" | "da";
  plan: Plan;
  local: LocalPlan;
  info: Info;
  addInfo: (c: CourseInfo) => void;
  check: Check;
  edit: Edit;
  say: (msg: string) => void;
  setView: (v: Partial<LocalPlan>) => void;
  tn: (t: string) => string;
  readOnly?: boolean;
  /** The phone bar's Undo. */
  undo?: { can: boolean; run: () => void };
}) {
  const { aim, claim } = useBoardFocus();
  const { terms, ects, total, goal } = summary(plan, local, info, check.result);
  const issues = check.result?.issues ?? [];
  const issuesFor = (id: string) => issuesOf(issues, id);
  const semesters = semesterGroups(terms);
  const later = laterTerms(terms.at(-1)!, local.summer);
  const [sheet, setSheet] = useState<{ item: string; term: string } | null>(null);
  const isNew = useNewCards(local.id, plan.items);
  const problems = problemsOf(issues);
  // Phones (D6): one vertical timeline of every semester; a semester folds to one line (ECTS, issues), and the ones
  // already over start folded. Wider screens always show every semester.
  const { folded, fold, reveal } = useFoldedSemesters(semesters);
  const [checksToggled, setChecksOpen] = useState<boolean | null>(null);
  const checksOpen = checksToggled ?? problems.length > 0;
  const checksId = useId();
  const requirements = check.result?.requirements;
  const ctx: Ctx = { s, locale, plan, info, tn, edit, say, aim, claim, issuesFor, terms: [...terms, ...later], ects, readOnly, openSheet: (item, term) => setSheet({ item, term }), reveal, isNew, category: itemCategories(requirements?.programme === plan.programme ? requirements : null) };
  const drag = useCardDrag({ s, plan, tn, say, aim, move: (item, to) => moveItem(ctx, item, to) });
  /** The phone bar's "Jump to": unfold the semester, bring its heading under the bar and focus it. */
  function jump(key: string) {
    fold(key, false);
    requestAnimationFrame(() => {
      const el = document.getElementById(`sem-${key}`);
      el?.scrollIntoView({ block: "start" });
      el?.focus({ preventScroll: true });
    });
  }

  return (
    <>
      {!readOnly && (
        // Phones: what the plan adds up to and Undo stay on screen, at the bottom within thumb reach, while the timeline scrolls (I-5).
        <div data-tour="plan-bar" className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t bg-background px-4 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:px-6 md:hidden">
          <button
            type="button"
            className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"
            aria-controls={checksId}
            aria-expanded={checksOpen}
            onClick={() => {
              setChecksOpen(true);
              requestAnimationFrame(() => document.getElementById(checksId)?.scrollIntoView({ block: "start" }));
            }}
          >
            <span className="label-mono whitespace-nowrap tabular-nums">{fill(s.ectsOf, { n: ectsText(total, locale), target: goal })}</span>
            <span className="truncate text-caption font-normal tabular-nums text-muted-foreground">
              {s.checksH}: {check.state === "busy" ? s.checking : problems.length ? fill(s.issueCount, { n: problems.length }) : check.result ? s.checksClear : "–"}
            </span>
          </button>
          <label className="min-w-0 shrink">
            <span className="sr-only">{s.jumpTo}</span>
            <select className={`${BTN} w-28 appearance-none bg-glass text-center`} value="" onChange={(e) => e.target.value && jump(e.target.value)}>
              <option value="">{s.jumpTo}</option>
              {semesters.map((g) => (
                <option key={g[0]} value={g[0]}>
                  {tn(g[0])}
                </option>
              ))}
            </select>
          </label>
          {undo && (
            <button type="button" className={BTN} onClick={undo.run} disabled={!undo.can}>
              <span aria-hidden className="inline-block -translate-y-px">↶</span> {s.undo}
            </button>
          )}
        </div>
      )}
      {/* While an Add/Fill panel is open, the other terms and the checks step back; otherwise, while a card is open, the
          other cards in its term do (T6). 75 %, so muted text keeps 4.5:1; never both at once (56 % would fail it). */}
      <div className={`mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 [&:has([data-panel])_[data-checks]]:opacity-75 [&:has([data-panel])_[data-term]:not([data-panel])]:opacity-75 [&:not(:has([data-panel]))_ul:has(>[data-focus])>:not([data-focus])]:opacity-75 ${readOnly ? "" : "lg:grid-cols-[minmax(0,1fr)_20rem]"}`}>
        {/* A mouse can also drag a card to another term (PLAN-02): the same move as "Move to…", which stays the way for keys, touch and AT. */}
        <div className={`flex min-w-0 flex-col gap-10 max-md:gap-8 ${DRAG_CSS}`} onPointerDown={readOnly ? undefined : drag}>
          {semesters.map((group) => (
            <Semester
              key={group[0]}
              ctx={ctx}
              group={group}
              sum={semesterEcts(ects, group[0])}
              addInfo={addInfo}
              folded={folded.has(group[0])}
              onFold={(to) => fold(group[0], to)}
              issues={semesterProblems(issues, plan, group[0])}
            />
          ))}
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <button type="button" className={BTN} onClick={() => setView({ until: nextSemesterEnd(terms.at(-1)!) })}>
                <Plus aria-hidden className="size-3.5" /> {s.addTerm}
              </button>
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-caption font-medium select-none max-md:min-h-11 pointer-coarse:min-h-11">
                <Switch checked={!!local.summer} onCheckedChange={(on) => setView({ summer: on })} />
                {s.showSummer}
              </label>
            </div>
          )}
        </div>
        {!readOnly && <Checks ctx={ctx} check={check} id={checksId} open={checksOpen} setOpen={setChecksOpen} />}
      </div>
      {!readOnly && <Sheet ctx={ctx} at={sheet} onClose={() => setSheet(null)} />}
      {!readOnly && <div aria-hidden className="h-16 md:hidden" />}
    </>
  );
}
