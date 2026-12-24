"use client";

import { ChevronDown, Plus } from "lucide-react";
import { type MouseEvent, useId, useRef, useState } from "react";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { IconSwap } from "@/components/motion/icon-swap";
import { useInViewOnce } from "@/components/motion/use-in-view-once";
import { slotTimes } from "@/lib/format";
import { useTermFocus } from "@/components/plan/card-motion";
import { useClashPaths } from "@/components/plan/use-clash-paths";
import { useSuggestions } from "@/components/plan/use-suggestions";
import { isMain } from "@/lib/plan";
import type { CourseInfo } from "./actions";
import { addCourseChange } from "@/lib/plan-changes";
import { clashPairs } from "@/lib/plan-checks";
import { ectsText, fill, type S } from "@/lib/plan-text";
import { itemTerms } from "@/lib/plan-view";
import { BTN, HATCH } from "./shared";
import { AddCourse } from "./add-course";
import { Ctx, DAYS, apply } from "./board-context";
import { ItemCard } from "./item-card";
import { Week } from "./week";

/** Semester ECTS against the target; past it, the bar runs on, hatched, and says by how much (PLAN-05, PLAN-06). */
function EctsBar({ ctx, sum }: { ctx: Ctx; sum: number }) {
  const { s, plan, locale } = ctx;
  const target = plan.ects_target;
  const scale = Math.max(sum, target) || 1;
  const off = sum > 0 && Math.abs(sum - target) > 5;
  const over = sum - target;
  return (
    // Phones show the semester's ECTS in its one-line summary instead.
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 max-md:hidden">
      <span aria-hidden className="relative h-2 w-28 overflow-hidden rounded-full bg-border">
        {/* scaleX, not width, so the fill eases to a new total (transform only); the over-target part and tick just move. */}
        <span className={`absolute inset-0 origin-left transition-transform duration-300 ease-out ${off && over < 0 ? "bg-warning" : "bg-success"}`} style={{ transform: `scaleX(${Math.min(sum, target) / scale})` }} />
        {over > 0 && <span className="absolute inset-y-0 bg-warning" style={{ left: `${(target / scale) * 100}%`, width: `${(over / scale) * 100}%`, ...HATCH }} />}
        {over > 0 && <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${(target / scale) * 100}%` }} />}
      </span>
      <span className="label-mono tabular-nums">{fill(s.ectsOf, { n: ectsText(sum, locale), target })}</span>
      {over > 0 && <span className="label-mono font-semibold tabular-nums">{fill(s.overBy, { n: ectsText(over, locale) })}</span>}
    </span>
  );
}

/** One semester: its main term and its 3-week periods side by side, then the add, fill and week panels at full width. */
export function Semester({
  ctx,
  group,
  sum,
  addInfo,
  folded,
  onFold,
  issues,
}: {
  ctx: Ctx;
  group: string[];
  sum: number;
  addInfo: (c: CourseInfo) => void;
  folded: boolean;
  onFold: (to: boolean) => void;
  issues: number;
}) {
  const { s, tn, plan, locale } = ctx;
  const bodyId = useId();
  // `wipe`: opened by a click, so the grid wipes in once (keyboard-opened UI doesn't animate, DESIGN.md § Motion).
  const [week, setWeek] = useState<{ wipe: boolean } | null>(null);
  // `at`: a pointer opened it from the trigger at this x (px from the body's left), so it grows from there; null from the
  // keyboard, so it just appears. `from`: the trigger's box (viewport x and width), which the add field unrolls from.
  const [panel, setPanel] = useState<{ kind: "add" | "fill"; term: string; at: number | null; from: { left: number; w: number } } | null>(null);
  const { suggest, ask } = useSuggestions(s, plan);
  const main = group.find(isMain);
  const headId = useId();
  const body = useRef<HTMLDivElement>(null);
  // The rail draws itself once, the first time a semester below the fold scrolls in (never again for that term).
  const [rail, railState] = useInViewOnce<HTMLDivElement>(`rail:${group[0]}`);
  const toggleWeek = (e: MouseEvent) => setWeek(week ? null : { wipe: e.detail > 0 });

  function add(c: CourseInfo, term: string) {
    addInfo(c);
    apply(ctx, addCourseChange(s, tn, c.code, term));
  }

  async function open(kind: "add" | "fill", term: string, e: MouseEvent<HTMLButtonElement>) {
    if (panel?.kind === kind && panel.term === term) return setPanel(null);
    const r = e.currentTarget.getBoundingClientRect();
    const left = body.current?.getBoundingClientRect().left ?? r.left;
    // e.detail is 0 for a click synthesised from Enter or Space.
    setPanel({ kind, term, at: e.detail > 0 ? r.left + r.width / 2 - left : null, from: { left: r.left, w: r.width } });
    if (kind === "fill") await ask(term, sum);
  }

  return (
    <section aria-labelledby={headId} className="min-w-0">
      {/* Phones: the semester as one line that folds and unfolds it (D6). */}
      <h2 className="md:hidden">
        <button
          id={`sem-${group[0]}`}
          type="button"
          aria-expanded={!folded}
          aria-controls={bodyId}
          onClick={() => onFold(!folded)}
          className="tactile-card flex min-h-12 w-full scroll-mt-4 items-center gap-3 rounded-lg border bg-glass px-3 py-1 text-left select-none"
        >
          <span className="shrink-0 text-[1.125rem] leading-7 font-semibold tracking-[-0.01em]">{tn(group[0])}</span>
          <span className="ml-auto min-w-0 truncate label-mono tabular-nums text-muted-foreground">
            {fill(s.ectsOf, { n: ectsText(sum, locale), target: plan.ects_target })}
            {issues > 0 && ` · ${fill(s.issueCount, { n: issues })}`}
          </span>
          <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-[rotate,translate] duration-150 ${folded ? "translate-y-px" : "-translate-y-px rotate-180"}`} />
        </button>
      </h2>
      <div ref={body} id={bodyId} className={folded ? "max-md:hidden" : "max-md:pt-3"}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={headId} className="text-[1.25rem] leading-7 font-semibold tracking-[-0.01em] max-md:hidden">
          {fill(s.semester, { term: tn(group[0]) })}
        </h2>
        <EctsBar ctx={ctx} sum={sum} />
        {main && (
          <button type="button" className={`${BTN} ml-auto h-8 pointer-coarse:min-h-11 max-md:hidden`} aria-expanded={!!week} onClick={toggleWeek}>
            {week ? s.hideWeek : s.showWeek}
          </button>
        )}
      </div>
      {/* The rail: a plain 1px line through the terms' nodes (wide screens; on phones the terms stack). */}
      <div
        ref={rail}
        className={`relative mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-6 before:absolute before:inset-x-0 before:top-[1.125rem] before:hidden before:h-px before:origin-left before:bg-border before:transition-[scale] before:duration-400 md:before:block md:[grid-template-columns:var(--cols)] ${railState === "pending" ? "before:scale-x-0" : "before:scale-x-100"}`}
        style={{ "--cols": group.map((t) => (isMain(t) ? "minmax(0,2.4fr)" : "minmax(0,1fr)")).join(" ") } as React.CSSProperties}>
        {group.map((t) => (
          <Term
            key={t}
            ctx={ctx}
            term={t}
            panel={panel?.term === t ? panel.kind : null}
            onOpen={(kind, e) => open(kind, t, e)}
            week={
              t === main && (
                <button type="button" className={`${BTN} h-8 pointer-coarse:min-h-11 md:hidden`} aria-expanded={!!week} onClick={toggleWeek}>
                  {week ? s.hideWeek : s.showWeek}
                </button>
              )
            }
          />
        ))}
      </div>
      {panel && (
        <div
          key={panel.kind + panel.term}
          className={`mt-4 rounded-lg border bg-popover p-3 text-popover-foreground shadow-sm ${panel.at == null ? "" : "animate-in duration-200 ease-out fade-in-0 zoom-in-[0.98] slide-in-from-top-1"}`}
          style={panel.at == null ? undefined : { transformOrigin: `${panel.at}px top` }}
        >
          {panel.kind === "add" ? (
            <AddCourse s={s} label={fill(s.addLabel, { term: tn(panel.term) })} unroll={panel.at == null ? null : panel.from} onPick={(c) => add(c, panel.term)} onClose={() => setPanel(null)} />
          ) : (
            <div aria-live="polite">
              <div className="flex items-baseline justify-between gap-3">
                <p className="label-mono text-muted-foreground">{fill(s.fillH, { term: tn(panel.term) })}</p>
                <button type="button" className={`${BTN} h-8 pointer-coarse:min-h-11`} onClick={() => setPanel(null)}>
                  {s.close}
                </button>
              </div>
              {suggest === null ? (
                // Loading: three rows of the final rows' height, so nothing jumps when they arrive (T15).
                <>
                  <p className="sr-only">{s.checking}</p>
                  <ul aria-hidden className="mt-2 flex flex-col">
                    {[0, 1, 2].map((n) => (
                      <li key={n} className="flex min-h-14 items-center gap-3 border-b py-2 last:border-b-0">
                        <span className="flex flex-1 flex-col gap-1.5">
                          <span className="skeleton h-4 w-3/5" />
                          <span className="skeleton h-3.5 w-2/5" />
                        </span>
                        <span className="skeleton h-9 w-16 rounded-full" />
                      </li>
                    ))}
                  </ul>
                </>
              ) : typeof suggest === "string" ? (
                <p className="mt-2 text-caption font-normal">{suggest}</p>
              ) : (
                <>
                  <p className="mt-1 text-caption font-normal text-muted-foreground">{s.fillHint}</p>
                  <ul className="mt-2 flex flex-col">
                    {suggest.list.map((c, i) => (
                      <li key={c.code} className="reveal-fast flex min-h-14 items-center gap-3 border-b py-2 last:border-b-0" style={{ "--i": i } as React.CSSProperties}>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="label-mono">{c.code}</span>
                            <span className="text-caption font-medium [overflow-wrap:anywhere]">{c.title}</span>
                          </span>
                          <span className="mt-0.5 flex flex-wrap gap-x-3 text-caption font-normal text-muted-foreground">
                            {c.ects != null && <span className="tabular-nums">{fill(s.ects, { n: ectsText(c.ects, locale) })}</span>}
                            {slotTimes(c.slots, DAYS[locale]).length > 0 && <span>{slotTimes(c.slots, DAYS[locale]).join(" · ")}</span>}
                            <span>{c.rating != null && c.votes ? fill(s.ratingOf, { r: c.rating.toFixed(1), n: c.votes }) : s.noRating}</span>
                          </span>
                        </span>
                        <FillAdd s={s} code={c.code} inPlan={plan.items.some((x) => x.code === c.code)} onAdd={() => add(c, panel.term)} />
                      </li>
                    ))}
                  </ul>
                  {suggest.over > 0 && <p className="mt-2 text-caption font-normal text-muted-foreground">{fill(s.fillOver, { n: suggest.over })}</p>}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {week && main && <Week ctx={ctx} group={group} wipe={week.wipe} />}
      </div>
    </section>
  );
}

/** A suggestion's Add: once the course is in the plan it reads "Added" with a check, and pulses if it was this click (T1). */
function FillAdd({ s, code, inPlan, onAdd }: { s: S; code: string; inPlan: boolean; onAdd: () => void }) {
  const [clicked, setClicked] = useState(false);
  return (
    <button
      type="button"
      // aria-disabled, not disabled: focus stays on the button and it reads "Added".
      className={`${BTN} confirm-host h-9 pointer-coarse:min-h-11 aria-disabled:cursor-default aria-disabled:hover:bg-glass`}
      aria-disabled={inPlan || undefined}
      data-done={inPlan ? (clicked ? "" : "still") : undefined}
      onClick={() => {
        if (inPlan) return;
        setClicked(true);
        onAdd();
      }}
      aria-label={`${inPlan ? s.fillAdded : s.add} ${code}`}
    >
      <IconSwap from={<Plus className="size-3.5" />} to={<ConfirmCheck className="size-3.5" />} on={inPlan} />
      {inPlan ? s.fillAdded : s.add}
    </button>
  );
}

/** A term's card: its courses (including the parts of multi-period courses), "Add course" and "Fill this term". */
function Term({ ctx, term, panel, onOpen, week }: { ctx: Ctx; term: string; panel: "add" | "fill" | null; onOpen: (kind: "add" | "fill", e: MouseEvent<HTMLButtonElement>) => void; week?: React.ReactNode }) {
  const { s, plan, info, tn, claim, locale, ects, readOnly } = ctx;
  const heading = useTermFocus(term, claim);
  const here = plan.items.filter((i) => itemTerms(i, info).includes(term));
  const sum = ects.get(term);
  return (
    <div className={`relative flex min-w-0 flex-col transition-opacity duration-150 ${isMain(term) ? "" : "max-md:border-t max-md:border-dashed max-md:pt-4"}`} data-term={term} data-panel={panel ? "" : undefined}>
      {/* The term's node on the rail: a plain dot and a pill with its name and ECTS. Phones: a small label. */}
      <div className={`flex items-center gap-3 ${isMain(term) ? "max-md:sr-only" : ""}`}>
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-lilac max-md:hidden" />
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 rounded-[1.25rem] border border-border-strong bg-background px-4 py-1.5 max-md:border-0 max-md:bg-transparent max-md:p-0">
          <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none focus-visible:outline-2 focus-visible:outline-ring max-md:text-caption max-md:text-muted-foreground">
            {tn(term)}
          </h3>
          {sum != null && sum > 0 && <span className="label-mono tabular-nums text-muted-foreground">{fill(s.ects, { n: ectsText(sum, locale) })}</span>}
        </div>
      </div>
      {here.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed px-3 py-4 text-caption font-normal text-muted-foreground max-md:mt-2 max-md:border-0 max-md:p-0">{s.emptyTerm}</p>
      ) : (
        <ul className={`relative mt-4 flex flex-col gap-3 ${isMain(term) ? "max-md:mt-0" : ""}`}>
          {here.map((i) => (
            <ItemCard key={i.item_id} ctx={ctx} item={i} term={term} />
          ))}
        </ul>
      )}
      {here.length > 1 && <ClashLinks ctx={ctx} ids={here.map((i) => i.item_id)} />}
      <div className={`mt-auto flex flex-wrap gap-2 pt-3 ${readOnly ? "hidden" : ""}`}>
        <button type="button" className={`${BTN} h-8 pointer-coarse:min-h-11`} onClick={(e) => onOpen("add", e)} aria-expanded={panel === "add"} aria-label={fill(s.addLabel, { term: tn(term) })}>
          <Plus aria-hidden className="size-3.5" /> {s.addCourse}
        </button>
        {isMain(term) && (
          <button type="button" className={`${BTN} h-8 pointer-coarse:min-h-11`} onClick={(e) => onOpen("fill", e)} aria-expanded={panel === "fill"}>
            {s.fill}
          </button>
        )}
        {week}
      </div>
    </div>
  );
}

/**
 * Progressive enhancement: a dashed orange curve on the right of a term between two of its courses that clash. The
 * cards' "Clash · slot" line carries the meaning; this is decoration (aria-hidden), measured from the DOM after each
 * render and on resize, and left out on phones.
 */
function ClashLinks({ ctx, ids }: { ctx: Ctx; ids: string[] }) {
  // One curve per pair, however many clash issues (weekly, exam; one per side) name it.
  const { svg, paths } = useClashPaths(clashPairs(ids.flatMap((id) => ctx.issuesFor(id)), ids).join(" "));
  return (
    <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 hidden size-full overflow-visible md:block">
      {paths.map((d) => (
        <path key={d} d={d} fill="none" stroke="var(--warning)" strokeWidth="1.5" strokeDasharray="4 4" />
      ))}
    </svg>
  );
}
