"use client";

import { ChevronDown, Plus, Search } from "lucide-react";
import { Drawer } from "@base-ui/react/drawer";
import { type KeyboardEvent, type MouseEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { IconSwap } from "@/components/motion/icon-swap";
import { startMove } from "@/components/motion/move";
import { Switch } from "@/components/motion/switch";
import { useInViewOnce } from "@/components/motion/use-in-view-once";
import { MoveTransition } from "@/components/motion/view-transition";
import { alternatives, assignAlternatives, HALVES, slotCell, slotTimes } from "@/lib/format";
import { addTerms, applyOps, type FixOp, GRADES, isMain, type Item, type LocalPlan, newItemId, ordinal, period, type Plan, semesterOf, type Status, STATUSES, stripGrades, termAt } from "@/lib/plan";
import { type CategoryKind, itemCategories } from "@/lib/programme";
import { type CourseInfo, type Failed, fillTerm, findCourses, type Issue } from "./actions";
import { DRAG_CSS, dragCard } from "./board-drag";
import type { Check } from "./planner";
import { BTN, ectsText, fill, HATCH, type Info, issueText, itemShares, itemTerms, PHONE, type S, SELECT, summary } from "./shared";

type Edit = (fn: (p: Plan) => Plan, label: string) => void;
/** Where keyboard focus goes after the next render: a moved card (`glide`: it moved in a view transition), or the term a card was removed from. */
type Target = { item?: string; term?: string; glide?: boolean };
type Ctx = {
  s: S;
  locale: "en" | "da";
  plan: Plan;
  info: Info;
  tn: (t: string) => string;
  edit: Edit;
  say: (msg: string) => void;
  aim: (t: Target) => void;
  claim: (t: Target) => Target | null;
  issuesFor: (id: string) => Issue[];
  terms: string[];
  ects: Map<string, number>;
  /** The empty state's example: no editing controls (I-5). */
  readOnly: boolean;
  /** Phones: a card's actions open in a bottom sheet instead of inline. */
  openSheet: (item: string, term: string) => void;
  /** Unfolds the semester that holds `term`, so what is focused next is on screen (UX-01). */
  reveal: (term: string) => void;
  /** The card was not on this plan's board last render: it was just added (or brought back by undo). */
  isNew: (id: string) => boolean;
  /** Each item's programme category from the check (PLAN-13); empty without an MSc programme. */
  category: Record<string, CategoryKind>;
};

// Motion (DESIGN.md § Motion): WAAPI, not classes, because the plan check re-renders the board right after every edit
// and would strip an entry class mid-animation. Reduced motion keeps only the fade. `animate?.`: jsdom has no WAAPI.
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A card that just arrived: fade and rise 8 px. */
const enter = (el: HTMLElement | null) => el?.animate?.(still() ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ["translateY(8px) scale(0.98)", "none"] }, { duration: 200, easing: EASE });
/** A moved card: its lilac ring flashes once where it landed, so a mouse user sees where it went (focus shows only for keys). */
const pulse = (el: Element | null | undefined) => el?.querySelector<HTMLElement>("[data-ring]")?.animate?.(still() ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ["scale(1)", "scale(1.03)"] }, { duration: 300, easing: EASE });
const DOT: Record<Status, string> = { planned: "border border-foreground", enrolled: "bg-ring", passed: "bg-success", failed: "bg-destructive" };
const DAYS = { en: ["Mon", "Tue", "Wed", "Thu", "Fri"], da: ["Man", "Tir", "Ons", "Tor", "Fre"] };

/** Severity as a shape and a word, never colour alone (UX-01): a filled diamond, a triangle, a ring. */
function Marker({ severity }: { severity: Issue["severity"] }) {
  if (severity === "error") return <span aria-hidden className="mt-1 size-2.5 shrink-0 rotate-45 bg-destructive" />;
  if (severity === "warning") return <span aria-hidden className="mt-0.5 size-3 shrink-0 -translate-y-px bg-warning [clip-path:polygon(50%_0,100%_100%,0_100%)]" />;
  return <span aria-hidden className="mt-1 size-2.5 shrink-0 rounded-full border border-foreground" />;
}

/** Moves keyboard focus to an item's card (its first part) and scrolls it into view. */
export function focusItem(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);
  el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  el?.focus({ preventScroll: true });
}

/** Timeline, week grids and the checks panel for one plan. */
export function Board({
  s,
  locale,
  plan,
  local,
  info,
  setInfo,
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
  setInfo: (fn: (i: Info) => Info) => void;
  check: Check;
  edit: Edit;
  say: (msg: string) => void;
  setView: (v: Partial<LocalPlan>) => void;
  tn: (t: string) => string;
  readOnly?: boolean;
  /** The phone bar's Undo. */
  undo?: { can: boolean; run: () => void };
}) {
  const focus = useRef<Target | null>(null);
  const aim = (t: Target) => {
    focus.current = t;
  };
  const claim = (t: Target) => {
    const hit = focus.current;
    if (!hit || hit.item !== t.item || hit.term !== t.term) return null;
    focus.current = null;
    return hit;
  };
  const { terms, ects, total, goal } = summary(plan, local, info, check.result);
  const issues = check.result?.issues ?? [];
  const issuesFor = (id: string) => issues.filter((x) => x.item_id === id || x.related.includes(id));
  const semesters = [...new Set(terms.map(semesterOf))].map((sem) => terms.filter((t) => semesterOf(t) === sem));
  const later = [1, 2, 3, 4, 5, 6].map((n) => addTerms(terms.at(-1)!, n)).filter((t) => !/(jul|aug)$/.test(t) || local.summer);
  const [sheet, setSheet] = useState<{ item: string; term: string } | null>(null);
  // The card ids on the board at the last render, per plan: a card not among them was just added. Children's layout
  // effects read it before this effect updates it; none on first render or after switching plans.
  const seen = useRef<{ plan: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    seen.current = { plan: local.id, ids: new Set(plan.items.map((i) => i.item_id)) };
  });
  const isNew = (id: string) => seen.current?.plan === local.id && !seen.current.ids.has(id);
  const addInfo = (c: CourseInfo) => setInfo((old) => (old[c.code] ? old : { ...old, [c.code]: c }));
  const semesterEcts = (term: string) => [...ects].filter(([t]) => semesterOf(t) === semesterOf(term)).reduce((a, [, n]) => a + n, 0);
  const problems = issues.filter((i) => i.severity !== "info");
  const issueSemester = (i: Issue) => {
    const t = i.term ?? plan.items.find((x) => x.item_id === i.item_id)?.start_term;
    return t ? semesterOf(t) : null;
  };
  // Phones (D6): one vertical timeline of every semester; a semester folds to one line (ECTS, issues), and the ones
  // already over start folded. Wider screens always show every semester.
  const [folded, setFolded] = useState(() => {
    const now = ordinal(termAt(new Date()));
    return new Set(semesters.filter((g) => ordinal(g.at(-1)!) < now).map((g) => g[0]));
  });
  const [checksToggled, setChecksOpen] = useState<boolean | null>(null);
  const checksOpen = checksToggled ?? problems.length > 0;
  const checksId = useId();
  const fold = (key: string, to: boolean) =>
    setFolded((f) => {
      const next = new Set(f);
      if (to) next.add(key);
      else next.delete(key);
      return next;
    });
  const reveal = (term: string) => {
    const g = semesters.find((x) => x.includes(term));
    if (g) fold(g[0], false);
  };
  const requirements = check.result?.requirements;
  const ctx: Ctx = { s, locale, plan, info, tn, edit, say, aim, claim, issuesFor, terms: [...terms, ...later], ects, readOnly, openSheet: (item, term) => setSheet({ item, term }), reveal, isNew, category: itemCategories(requirements?.programme === plan.programme ? requirements : null) };
  // A card gone from the plan mid-drag (undo) does nothing: no announcement, and no empty edit that would clear redo.
  const byId = (id: string) => plan.items.find((i) => i.item_id === id);
  const drag = {
    lift: (id: string) => {
      const i = byId(id);
      if (i) say(fill(s.dragLifted, { code: i.code }));
    },
    drop: (id: string, term: string) => {
      const i = byId(id);
      if (!i) return;
      aim({ item: id, glide: true });
      startMove(() => moveItem(ctx, i, term));
    },
    cancel: (id: string) => {
      const i = byId(id);
      if (i) say(fill(s.dragCancelled, { code: i.code, term: tn(i.start_term) }));
    },
  };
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
        <div className={`flex min-w-0 flex-col gap-10 max-md:gap-8 ${DRAG_CSS}`} onPointerDown={readOnly ? undefined : (e) => dragCard(e, drag)}>
          {semesters.map((group) => (
            <Semester
              key={group[0]}
              ctx={ctx}
              group={group}
              sum={semesterEcts(group[0])}
              addInfo={addInfo}
              folded={folded.has(group[0])}
              onFold={(to) => fold(group[0], to)}
              issues={problems.filter((i) => issueSemester(i) === semesterOf(group[0])).length}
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

/** The 3-week period after the next main term: adding a semester shows its main term and its January or June. */
function nextSemesterEnd(last: string): string {
  let t = addTerms(last, 1);
  while (!isMain(t)) t = addTerms(t, 1);
  return addTerms(t, 1);
}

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
function Semester({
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
  const { s, tn, plan, edit, say, locale } = ctx;
  const bodyId = useId();
  // `wipe`: opened by a click, so the grid wipes in once (keyboard-opened UI doesn't animate, DESIGN.md § Motion).
  const [week, setWeek] = useState<{ wipe: boolean } | null>(null);
  // `at`: a pointer opened it from the trigger at this x (px from the body's left), so it grows from there; null from the
  // keyboard, so it just appears. `from`: the trigger's box (viewport x and width), which the add field unrolls from.
  const [panel, setPanel] = useState<{ kind: "add" | "fill"; term: string; at: number | null; from: { left: number; w: number } } | null>(null);
  // null while the suggestions load.
  const [suggest, setSuggest] = useState<{ list: CourseInfo[]; over: number } | string | null>(null);
  const main = group.find(isMain);
  const headId = useId();
  const body = useRef<HTMLDivElement>(null);
  // The rail draws itself once, the first time a semester below the fold scrolls in (never again for that term).
  const [rail, railState] = useInViewOnce<HTMLDivElement>(`rail:${group[0]}`);
  const toggleWeek = (e: MouseEvent) => setWeek(week ? null : { wipe: e.detail > 0 });

  function add(c: CourseInfo, term: string) {
    addInfo(c);
    edit((p) => ({ ...p, items: [...p.items, { item_id: newItemId(p), code: c.code, start_term: term, status: "planned" }] }), `+ ${c.code} · ${tn(term)}`);
    say(fill(s.added, { code: c.code, term: tn(term) }));
  }

  async function open(kind: "add" | "fill", term: string, e: MouseEvent<HTMLButtonElement>) {
    if (panel?.kind === kind && panel.term === term) return setPanel(null);
    const r = e.currentTarget.getBoundingClientRect();
    const left = body.current?.getBoundingClientRect().left ?? r.left;
    // e.detail is 0 for a click synthesised from Enter or Space.
    setPanel({ kind, term, at: e.detail > 0 ? r.left + r.width / 2 - left : null, from: { left: r.left, w: r.width } });
    if (kind !== "fill") return;
    if (!plan.items.length) return setSuggest(s.fillNeedCourses);
    setSuggest(null);
    const res = await fillTerm(stripGrades(plan), term).catch((): Failed => ({ error: "unavailable" }));
    if ("error" in res) return setSuggest(res.error === "limited" ? s.limited : s.paused);
    // Don't suggest a course that takes the semester more than 5 ECTS over the target (PLAN-05's own margin).
    const fits = res.filter((c) => c.ects == null || sum + c.ects <= plan.ects_target + 5);
    setSuggest(fits.length ? { list: fits, over: res.length - fits.length } : res.length ? fill(s.fillOver, { n: res.length }) : s.fillNone);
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
  const heading = useRef<HTMLHeadingElement>(null);
  const here = plan.items.filter((i) => itemTerms(i, info).includes(term));
  const sum = ects.get(term);
  useEffect(() => {
    if (claim({ term })) heading.current?.focus();
  });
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
 * One course in a term: status, ECTS share, issues. Opens to "Move to…" (pick a term, then Move: no dragging
 * needed, WCAG 2.5.7), status, grade and remove. Focus follows the card after a move (UX-01).
 */
function ItemCard({ ctx, item, term }: { ctx: Ctx; item: Item; term: string }) {
  const { s, locale, info, tn, aim, claim, issuesFor, terms, readOnly } = ctx;
  const [open, setOpen] = useState(false);
  // Opened by a pointer: the actions fade in. From the keyboard they just appear (DESIGN.md § Motion).
  const [fade, setFade] = useState(false);
  const [to, setTo] = useState(item.start_term);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const self = useRef<HTMLLIElement>(null);
  const c = info[item.code];
  const spanned = itemTerms(item, info);
  const k = spanned.indexOf(term);
  const shares = itemShares(item, info);
  const share = shares.get(term);
  const whole = [...shares.values()].reduce((a, b) => a + b, 0);
  const problems = issuesFor(item.item_id).filter((x) => x.severity !== "info");
  const clashIssue = problems.find((x) => CLASHES.has(x.code));
  const clash = !!clashIssue;
  const clashSlot = clashIssue?.slot ?? clashIssue?.exam_slot;
  // The slots this course is taught in, in this term's season (autumn E…, spring F…); none in the 3-week periods.
  const season = period(term) === "autumn" ? "E" : period(term) === "spring" ? "F" : null;
  const slots = season ? [...new Set(c?.slots.filter((x) => x[0] === season))] : [];
  const worst = problems.some((x) => x.severity === "error") ? "error" : problems.length ? "warning" : null;
  const offered = (t: string) => offeredIn(c, t);
  useEffect(() => {
    const hit = k === 0 && claim({ item: item.item_id });
    if (!hit) return;
    // A Move glides the card in a view transition, but only on screen (React names only boundaries in the viewport).
    // Off screen, bring it in gently instead of letting focus() jump the page, and pulse the ring where it landed; the
    // pulse is also the fallback without View Transitions, under reduced motion, and for moves that don't glide (Apply fix).
    const r = self.current?.getBoundingClientRect();
    const seen = !!r && r.top >= 0 && r.bottom <= innerHeight;
    button.current?.focus({ preventScroll: true });
    if (!seen) self.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
    if (!hit.glide || !seen || still() || typeof document.startViewTransition !== "function") pulse(self.current);
  });
  // Decided once, at mount, before the board records this render's ids.
  useLayoutEffect(() => {
    if (ctx.isNew(item.item_id)) enter(self.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function move() {
    if (to === item.start_term) return;
    aim({ item: item.item_id, glide: true });
    // The card glides to its new term (T2): a synchronous update inside a `move` view transition.
    startMove(() => moveItem(ctx, item, to));
  }

  const card = (
    <li
      ref={self}
      data-card={item.item_id}
      data-focus={open ? "" : undefined}
      className={`relative rounded-lg border bg-glass p-3 transition-[color,background-color,border-color,opacity,box-shadow] duration-150 data-dragged:z-20 data-dragged:bg-popover data-dragged:shadow-float ${readOnly ? "" : "hover:bg-glass-hover"} ${clash ? "border-warning" : worst === "error" ? "border-destructive" : ""} ${item.suggested ? "border-dashed border-foreground/50" : ""}`}
    >
      <span data-ring aria-hidden className="pointer-events-none absolute -inset-px rounded-lg opacity-0 ring-2 ring-chart-bar" />
      {/* A clash: an orange edge plus "Clash · slot" in words, never colour alone (UX-01). The example is read-only: a div. */}
      <Wrap
        ref={button}
        {...(readOnly
          ? {}
          : {
              type: "button" as const,
              "aria-expanded": open,
              "aria-controls": id,
              onClick: (e: MouseEvent) => {
                // Phones: the actions open in a bottom sheet; wider screens expand the card (no layout change there).
                if (matchMedia(PHONE).matches) return ctx.openSheet(item.item_id, term);
                setTo(item.start_term);
                setFade(e.detail > 0);
                setOpen(!open);
              },
            })}
        data-item={k === 0 ? item.item_id : undefined}
        className={`flex w-full min-w-0 items-start gap-2 rounded-sm text-left ${readOnly ? "" : "tactile-card"}`}
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2">
            {/* The name is the visible text, led by the verb (WCAG 2.5.3: a voice user says what they see). */}
            {!readOnly && <span className="sr-only">{s.edit} </span>}
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[item.status]}`} />
            <span className="label-mono">{item.code}</span>
            {/* The programme category (PLAN-13) as a mono tag, never a colour: the dot is the status. */}
            {s[`prog_tag_${ctx.category[item.item_id]}`] && (
              <span className="label-mono rounded-sm border px-1.5 text-muted-foreground" title={s[`prog_${ctx.category[item.item_id]}`]}>
                <span aria-hidden>{s[`prog_tag_${ctx.category[item.item_id]}`]}</span>
                <span className="sr-only">{s[`prog_${ctx.category[item.item_id]}`]}</span>
              </span>
            )}
          </span>
          {c?.title && <span className="mt-1.5 line-clamp-2 block font-medium leading-snug [overflow-wrap:anywhere]">{c.title}</span>}
          {(share != null || slots.length > 0) && (
            <span className="mt-2 flex flex-wrap items-center gap-1.5">
              {share != null && (
                <span className="label-mono rounded-sm bg-secondary px-2 py-0.5 tabular-nums text-secondary-foreground">
                  {spanned.length > 1 ? fill(s.shareOf, { n: ectsText(share, locale), total: ectsText(whole, locale) }) : fill(s.ects, { n: ectsText(share, locale) })}
                </span>
              )}
              {slots.length > 0 && <span className="label-mono ml-auto rounded-sm border px-2 py-0.5">{slots.slice(0, 3).join(" ")}</span>}
            </span>
          )}
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-normal text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              {s[item.status]}
              {item.status === "passed" && item.grade != null && ` · ${item.grade}`}
            </span>
            {item.suggested && <span>{s.suggested}</span>}
            {spanned.length > 1 && k > 0 && <span>{fill(s.continuesFrom, { term: tn(spanned[0]) })}</span>}
            {spanned.length > 1 && k < spanned.length - 1 && <span>{fill(s.continuesIn, { term: tn(spanned[k + 1]) })}</span>}
            {worst && (
              <span className={`inline-flex items-start gap-1.5 font-medium text-foreground ${clash ? "w-full border-t pt-2" : "basis-full"}`}>
                <Marker severity={clash ? "warning" : worst} />
                {clash ? `${s.clash}${clashSlot ? ` · ${clashSlot}` : ""}` : <span className="line-clamp-2">{issueText(s, locale, tn, problems[0])}<span className="tabular-nums">{problems.length > 1 && ` (+${problems.length - 1})`}</span></span>}
              </span>
            )}
          </span>
        </span>
        {/* One plus that turns 45° into a close mark (T3). */}
        {!readOnly && <Plus aria-hidden className={`mt-0.5 size-4 shrink-0 text-muted-foreground transition-[rotate] duration-200 ${open ? "rotate-45" : ""}`} />}
      </Wrap>
      {open && (
        // A content fade only: the card's height snaps (the planner motion doc rejected animating it).
        <div id={id} className={`mt-2 flex flex-col gap-2 border-t pt-2 ${fade ? "animate-in duration-150 ease-out fade-in-0 slide-in-from-top-1" : ""}`}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center justify-between gap-2 text-caption">
              {s.moveTo}
              <select className={`${SELECT} min-w-0 flex-1`} value={to} onChange={(e) => setTo(e.target.value)}>
                {[...new Set([item.start_term, ...terms])]
                  .sort((a, b) => ordinal(a) - ordinal(b))
                  .map((t) => (
                    <option key={t} value={t}>
                      {tn(t)}
                      {offered(t) ? "" : ` (${s.notOffered})`}
                    </option>
                  ))}
              </select>
            </label>
            <button type="button" className={`${BTN} h-9 pointer-coarse:min-h-11`} onClick={move} disabled={to === item.start_term}>
              {s.move}
            </button>
          </div>
          <ItemActions ctx={ctx} item={item} onRemove={() => aim({ term })} />
        </div>
      )}
    </li>
  );
  // Only the card's first part glides: a multi-term course's later parts just follow.
  return k === 0 ? <MoveTransition id={item.item_id}>{card}</MoveTransition> : card;
}

/** A card is a button that opens its actions, or (the read-only example) a plain div. */
const Wrap = ({ ref, ...props }: React.ComponentProps<"button"> & { ref?: React.Ref<HTMLButtonElement> }) =>
  props.type ? <button ref={ref} {...props} /> : <div {...(props as React.ComponentProps<"div">)} />;

const offeredIn = (c: CourseInfo | undefined, t: string) => !c?.periods.length || c.periods.includes(period(t));

function moveItem(ctx: Ctx, item: Item, to: string) {
  const { s, tn, edit, say } = ctx;
  edit((p) => applyOps(p, [{ type: "update", item_id: item.item_id, start_term: to }]), `${item.code} → ${tn(to)}`);
  say(fill(s.moved, { code: item.code, term: tn(to) }));
}

/** Status, the private grade, Keep and Remove: inline on wide screens, in the bottom sheet on phones. */
function ItemActions({ ctx, item, onRemove }: { ctx: Ctx; item: Item; onRemove: () => void }) {
  const { s, edit, say } = ctx;
  const row = "flex items-center justify-between gap-2 text-caption max-md:min-h-11 max-md:text-body";
  return (
    <>
      <label className={row}>
        {s.status}
        <select className={SELECT} value={item.status} onChange={(e) => edit((p) => patch(p, item.item_id, { status: e.target.value as Status }), `${item.code}: ${s[e.target.value]}`)}>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {s[st]}
            </option>
          ))}
        </select>
      </label>
      {item.status === "passed" && (
        <label className={row}>
          {s.grade}
          <select
            className={SELECT}
            value={item.grade ?? ""}
            onChange={(e) => edit((p) => patch(p, item.item_id, { grade: e.target.value === "" ? null : Number(e.target.value) }), `${item.code}: ${s.grade}`)}
          >
            <option value="">{s.noGrade}</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g === 0 ? "00" : g === 2 ? "02" : g}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {item.suggested && (
          <button type="button" className={`${BTN} h-8 pointer-coarse:min-h-11`} onClick={() => edit((p) => patch(p, item.item_id, { suggested: false }), `${item.code}: ${s.keep}`)}>
            {s.keep}
          </button>
        )}
        <button
          type="button"
          className={`${BTN} h-8 pointer-coarse:min-h-11`}
          onClick={() => {
            onRemove();
            edit((p) => applyOps(p, [{ type: "remove", item_id: item.item_id }]), `− ${item.code}`);
            say(fill(s.removed, { code: item.code }));
          }}
        >
          {fill(s.remove, { code: item.code })}
        </button>
      </div>
    </>
  );
}

/**
 * Phones: a card's actions in a bottom sheet (Base UI Drawer, a Dialog: focus stays inside, Escape and the backdrop close it,
 * focus goes back to the card). "Move to…" is one step: tap a term (WCAG 2.5.7, no dragging). After a move or a
 * removal the sheet closes and focus goes to the moved card or the term it left (UX-01).
 */
function Sheet({ ctx, at, onClose }: { ctx: Ctx; at: { item: string; term: string } | null; onClose: () => void }) {
  const { s, plan, info, tn, terms } = ctx;
  const after = useRef<Target | null>(null);
  const live = at ? plan.items.find((i) => i.item_id === at.item) : undefined;
  // The last card shown stays in the sheet until its exit has finished, so the content doesn't vanish as it slides away.
  const [kept, setKept] = useState<{ at: { item: string; term: string }; item: Item } | null>(null);
  const [showMore, setShowMore] = useState(false);
  if (at && live && (kept?.at !== at || kept.item !== live)) {
    if (kept?.at !== at) setShowMore(false);
    setKept({ at, item: live });
  }
  const item = kept?.item;
  const c = item && info[item.code];
  function finalFocus() {
    const t = after.current;
    after.current = null;
    if (!t) return true;
    if (t.item) {
      const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(t.item)}"]`);
      // The sheet's scroll lock restores the old scroll position as it closes: bring the moved card into view after it.
      if (el)
        setTimeout(() => {
          el.scrollIntoView({ block: "center" });
          pulse(el.closest("li"));
        }, 200);
      return el ?? true;
    }
    const term = document.querySelector<HTMLElement>(`[data-term="${CSS.escape(t.term ?? "")}"]`);
    return (isMain(t.term ?? "") ? term?.closest("section")?.querySelector<HTMLElement>("h2 > button") : term?.querySelector<HTMLElement>("h3")) ?? true;
  }
  const all = item ? [...new Set([item.start_term, ...terms])].sort((x, y) => ordinal(x) - ordinal(y)) : [];
  // The term before, its own and the next two in reach; the rest behind "More terms", in time order around them (T9).
  const here = item ? Math.max(all.indexOf(item.start_term), 0) : 0;
  const lo = Math.max(0, here - 1);
  const earlier = all.slice(0, lo);
  const near = all.slice(lo, here + 3);
  const later = all.slice(here + 3);
  const row = (t: string) =>
    item && (
      <li key={t}>
        <button
          type="button"
          disabled={t === item.start_term}
          aria-current={t === item.start_term ? "true" : undefined}
          onClick={() => {
            after.current = { item: item.item_id };
            ctx.reveal(t);
            moveItem(ctx, item, t);
            onClose();
          }}
          className="tactile-card flex min-h-11 w-full items-center justify-between gap-3 border-b px-1 text-left select-none disabled:font-semibold"
        >
          {tn(t)}
          <span className="text-caption font-normal text-muted-foreground">{t === item.start_term ? s.current : offeredIn(c, t) ? "" : s.notOffered}</span>
        </button>
      </li>
    );
  // Base UI Drawer: a Dialog that also closes on a downward swipe; dragged up, it resists (rubber band), and on release
  // it settles or leaves at the swipe's speed. Reduced motion: it fades instead of sliding; the finger still moves it.
  return (
    <Drawer.Root open={!!(at && live)} onOpenChange={(o) => !o && onClose()} onOpenChangeComplete={(o) => !o && setKept(null)}>
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-background/70 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:opacity-0 data-swiping:duration-0" />
        <Drawer.Viewport className="fixed inset-0 z-50">
          <Drawer.Popup
            finalFocus={finalFocus}
            className="fixed inset-x-0 bottom-0 flex max-h-[85dvh] translate-y-[var(--drawer-swipe-movement-y,0px)] flex-col rounded-t-lg border-t border-border-strong bg-popover text-popover-foreground shadow-[0_-1px_2px_var(--shadow-ink-1),0_-8px_24px_var(--shadow-ink-2)] transition-[translate,opacity] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:translate-y-full data-ending-style:duration-150 data-starting-style:translate-y-full data-swiping:duration-0 data-swiping:select-none motion-reduce:data-ending-style:translate-y-0 motion-reduce:data-ending-style:opacity-0 motion-reduce:data-starting-style:translate-y-0 motion-reduce:data-starting-style:opacity-0"
          >
            {/* The grab handle: says the sheet can be swiped away. */}
            <span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong" />
            {item && kept && (
              <div className="edge-fade-y flex flex-col gap-4 overflow-y-auto px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                <div className="flex items-start gap-3">
                  <Drawer.Title className="min-w-0 flex-1">
                    <span className="label-mono block">{item.code}</span>
                    <span className="mt-1 block font-semibold [overflow-wrap:anywhere]">{c?.title ?? item.code}</span>
                  </Drawer.Title>
                  <Drawer.Close className={BTN}>{s.close}</Drawer.Close>
                </div>
                <section aria-label={s.moveTo}>
                  <h3 className="label-mono text-muted-foreground">{s.moveTo}</h3>
                  <p className="mt-1 text-caption font-normal text-muted-foreground">{s.moveHint}</p>
                  {/* A button, not <details>: the drawer's touch handling kept a summary tap from toggling it. */}
                  <ul className="mt-2 flex flex-col">{(showMore ? [...earlier, ...near, ...later] : near).map(row)}</ul>
                  {earlier.length + later.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={showMore}
                      onClick={() => setShowMore(!showMore)}
                      className="tactile-card flex min-h-11 w-full items-center justify-between gap-3 border-b px-1 text-left text-caption text-link select-none"
                    >
                      <span className="tabular-nums">{fill(s.moreTerms, { n: earlier.length + later.length })}</span>
                      <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-[rotate,translate] duration-150 ${showMore ? "-translate-y-px rotate-180" : "translate-y-px"}`} />
                    </button>
                  )}
                </section>
                <div className="flex flex-col gap-2">
                  <ItemActions
                    ctx={ctx}
                    item={item}
                    onRemove={() => {
                      after.current = { term: kept.at.term };
                      onClose();
                    }}
                  />
                </div>
              </div>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function patch(p: Plan, id: string, change: Partial<Item>): Plan {
  return {
    ...p,
    items: p.items.map((i) => {
      if (i.item_id !== id) return i;
      const next = { ...i, ...change };
      if (next.grade == null || next.status !== "passed") delete next.grade;
      if (!next.suggested) delete next.suggested;
      return next;
    }),
  };
}

const CLASHES = new Set(["schedule_clash", "exam_clash"]);

/**
 * Progressive enhancement: a dashed orange curve on the right of a term between two of its courses that clash. The
 * cards' "Clash · slot" line carries the meaning; this is decoration (aria-hidden), measured from the DOM after each
 * render and on resize, and left out on phones.
 */
function ClashLinks({ ctx, ids }: { ctx: Ctx; ids: string[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  // One curve per pair, however many clash issues (weekly, exam; one per side) name it.
  const pairs = ids.flatMap((id) =>
    ctx
      .issuesFor(id)
      .filter((x) => CLASHES.has(x.code) && x.item_id === id)
      .flatMap((x) => x.related.filter((r) => ids.includes(r)).map((r) => [id, r].sort().join(">"))),
  );
  const key = [...new Set(pairs)].join(" ");
  useLayoutEffect(() => {
    const list = svg.current?.parentElement;
    if (!list || !key) return setPaths([]);
    const draw = () => {
      const box = list.getBoundingClientRect();
      const mid = (id: string) => {
        const r = list.querySelector(`[data-card="${CSS.escape(id)}"]`)?.getBoundingClientRect();
        return r ? r.top + r.height / 2 - box.top : null;
      };
      const x = box.width;
      const next = key.split(" ").flatMap((p) => {
        const [a, b] = p.split(">").map(mid);
        return a == null || b == null ? [] : [`M ${x} ${a} C ${x + 14} ${a}, ${x + 14} ${b}, ${x} ${b}`];
      });
      setPaths((old) => (old.join() === next.join() ? old : next));
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(list);
    return () => ro.disconnect();
  }, [key]);
  return (
    <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 hidden size-full overflow-visible md:block">
      {paths.map((d) => (
        <path key={d} d={d} fill="none" stroke="var(--warning)" strokeWidth="1.5" strokeDasharray="4 4" />
      ))}
    </svg>
  );
}

/** Search-to-add (search_courses `auto`), as a combobox. `unroll`: the box of the button that opened it by a pointer. */
function AddCourse({ s, label, unroll, onPick, onClose }: { s: S; label: string; unroll: { left: number; w: number } | null; onPick: (c: CourseInfo) => void; onClose: () => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<CourseInfo[] | null>(null);
  const [active, setActive] = useState(0);
  const latest = useRef("");
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => input.current?.focus(), []);
  // The field unrolls from where the Add course button is, at its width, to its own (T18), once, when a pointer opened
  // it. WAAPI: the check re-renders the board after every edit. Reduced motion: it is just there.
  useLayoutEffect(() => {
    const f = field.current?.getBoundingClientRect();
    if (!unroll || !f || still()) return;
    const l = Math.min(Math.max(unroll.left - f.left, 0), f.width);
    const r = Math.max(f.width - l - unroll.w, 0);
    field.current?.animate?.({ clipPath: [`inset(0 ${r}px 0 ${l}px round 4px)`, "inset(0 0 0 0 round 4px)"] }, { duration: 200, easing: EASE });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const query = q.trim();
    latest.current = query;
    if (!query) return;
    const timer = setTimeout(async () => {
      const found = await findCourses(query).catch(() => []);
      if (latest.current === query) {
        setOptions(found);
        setActive(0);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [q]);
  const open = q.trim() !== "" && options !== null;
  function pick(c: CourseInfo) {
    onPick(c);
    setQ("");
    setOptions(null);
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = q.trim().toUpperCase();
      const exact = options?.find((c) => c.code === code);
      if (exact) pick(exact);
      else if (open && options[active]) pick(options[active]);
    } else if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (open) setOptions(null);
      else onClose();
    }
  }
  return (
    <div className="relative flex w-full items-center gap-2">
      <div ref={field} className="relative min-w-0 flex-1">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="done"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOptions(null);
        }}
        onKeyDown={onKey}
        onBlur={() => setOptions(null)}
        placeholder={s.addPlaceholder}
        className="h-9 w-full min-w-0 rounded-sm border border-input bg-card pr-2.5 pl-8 text-caption text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring max-md:min-h-11 max-md:text-base pointer-coarse:min-h-11 [&::-webkit-search-cancel-button]:hidden"
      />
      </div>
      <button type="button" className={`${BTN} h-9 pointer-coarse:min-h-11`} onClick={onClose}>
        {s.close}
      </button>
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="edge-fade-y absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border bg-popover py-1 text-popover-foreground shadow-float">
          {options.length === 0 ? (
            <li role="option" aria-selected={false} aria-disabled className="px-3 py-2 text-caption font-normal text-muted-foreground">
              {s.noMatch}
            </li>
          ) : (
            options.map((c, i) => (
              <li
                key={c.code}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                onMouseMove={() => setActive(i)}
                className="flex min-h-11 cursor-pointer items-baseline gap-3 px-3 py-2 aria-selected:bg-accent"
              >
                <span className="label-mono shrink-0">{c.code}</span>
                <span className="min-w-0 text-caption font-normal [overflow-wrap:anywhere]">{c.title}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * PLAN-04: the week of a semester's main term (DTU slots, Mon–Fri × 8–12 / 13–17, plus 18–22 when used) and its
 * 3-week periods as their own lane. A clash is hatched and says "Clash" (UX-01). Phones get a per-day list (UX-02).
 * A course with alternative schedules takes the alternative of the assignment that leaves nothing overlapping (the
 * plan checker's search; when none exists, courses with one schedule first, then the first free one) as solid cells;
 * its other alternatives are dashed cells saying "or" (#96).
 */
function Week({ ctx, group, wipe }: { ctx: Ctx; group: string[]; wipe: boolean }) {
  const { s, plan, info, tn, locale } = ctx;
  const weekId = useId();
  const main = group.find(isMain)!;
  const inMain = plan.items.filter((i) => i.status !== "failed" && itemTerms(i, info).includes(main));
  const cells = new Map<string, string[]>();
  const maybe = new Map<string, string[]>(); // cells of the alternatives not taken
  const unknown: string[] = [];
  const season = main.endsWith("spring") ? "F" : "E";
  const add = (to: Map<string, string[]>, key: string, code: string) => {
    const list = to.get(key) ?? [];
    if (!list.includes(code)) to.set(key, [...list, code]);
  };
  const courses: { code: string; alts: string[][] }[] = [];
  for (const i of inMain) {
    const c = info[i.code];
    const alts = alternatives(c?.slots ?? [], c?.schedule_groups, season).map((g) =>
      g.map((s) => slotCell(s)!).map((x) => `${x.day}-${x.half}`),
    );
    if (!alts.length) unknown.push(i.code);
    else if (!courses.some((x) => x.code === i.code)) courses.push({ code: i.code, alts });
  }
  const pick = assignAlternatives(courses.map((x) => x.alts));
  const used = new Set<string>();
  const chosen = courses.map(() => 0);
  if (pick) pick.forEach((n, k) => (chosen[k] = n));
  else {
    // No overlap-free assignment: it is a clash. Courses with one schedule first, then the first free alternative.
    const order = courses.map((_, k) => k).sort((a, b) => courses[a].alts.length - courses[b].alts.length || a - b);
    for (const k of order) {
      const free = courses[k].alts.findIndex((g) => g.every((key) => !used.has(key)));
      chosen[k] = Math.max(free, 0);
      courses[k].alts[chosen[k]].forEach((key) => used.add(key));
    }
  }
  courses.forEach(({ code, alts }, k) => {
    for (const key of alts[chosen[k]]) add(cells, key, code);
    if (alts.length > 1) for (const key of alts.flat()) if (!alts[chosen[k]].includes(key)) add(maybe, key, code);
  });
  const evening = [...cells.keys(), ...maybe.keys()].some((k) => k.endsWith("-2"));
  const halves = evening ? [0, 1, 2] : [0, 1];
  const days = locale === "da" ? ["Man", "Tir", "Ons", "Tor", "Fre"] : ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const time = (h: number) => (h === 2 ? s.evening : HALVES[h]);
  const short = group.filter((t) => !isMain(t));
  // Opened by a click: the grid wipes in from the left once (globals.css week-wipe). The class stays put, so the check's
  // re-renders never replay it.
  const grow = wipe ? "animate-[week-wipe_220ms_var(--ease-out)_both]" : "";
  const lane = short.map((t) => [t, plan.items.filter((i) => i.status !== "failed" && itemTerms(i, info).includes(t)).map((i) => i.code)] as const);
  const Cell = ({ codes, or = [] }: { codes: string[]; or?: string[] }) => (
    <>
      {codes.join(", ")}
      {codes.length > 1 && <span className="block font-semibold">{s.clash}</span>}
      {or.length > 0 && (
        <span className="block text-muted-foreground">
          {s.orSlot} {or.join(", ")}
        </span>
      )}
    </>
  );
  return (
    <div className="mt-3 rounded-lg border p-3">
      <p id={weekId} className="label-mono text-muted-foreground">{fill(s.weekH, { term: tn(main) })}</p>
      {cells.size === 0 ? (
        <p className="mt-2 text-caption font-normal">{s.weekNone}</p>
      ) : (
        <>
          <table aria-labelledby={weekId} className={`mt-2 hidden w-full table-fixed border-separate border-spacing-1 text-center sm:table ${grow}`}>
            <thead>
              <tr>
                <td className="w-16" />
                {days.map((d) => (
                  <th key={d} scope="col" className="text-caption font-normal text-muted-foreground">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {halves.map((h) => (
                <tr key={h}>
                  <th scope="row" className="pr-1 text-right font-mono text-label font-normal tabular-nums text-muted-foreground">
                    {time(h)}
                  </th>
                  {days.map((d, day) => {
                    const codes = cells.get(`${day}-${h}`) ?? [];
                    const or = maybe.get(`${day}-${h}`) ?? [];
                    return (
                      <td
                        key={d}
                        className={`h-12 rounded-sm px-1 font-mono text-label ${codes.length ? (codes.length > 1 ? "border-2 border-destructive" : "bg-primary text-primary-foreground") : "border border-dashed"}`}
                        style={codes.length > 1 ? HATCH : undefined}
                      >
                        <Cell codes={codes} or={codes.length ? [] : or} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className={`mt-2 flex flex-col sm:hidden ${grow}`}>
            {days.map((d, day) => {
              const rows = halves
                .map((h) => [h, cells.get(`${day}-${h}`) ?? [], maybe.get(`${day}-${h}`) ?? []] as const)
                .filter(([, c, o]) => c.length || o.length);
              return (
                <li key={d} className="flex gap-3 border-b py-2 last:border-b-0">
                  <span className="label-mono w-10 shrink-0 text-muted-foreground">{d}</span>
                  <span className="flex min-w-0 flex-col gap-1 text-caption">
                    {rows.length === 0 && <span className="font-normal text-muted-foreground">{s.dayEmpty}</span>}
                    {rows.map(([h, codes, or]) => (
                      <span key={h} className={`rounded-sm px-1.5 py-0.5 ${codes.length > 1 ? "border-2 border-destructive" : ""} ${codes.length ? "" : "border border-dashed"}`} style={codes.length > 1 ? HATCH : undefined}>
                        <span className="font-mono tabular-nums">{time(h)}</span> · <span className="font-mono">{codes.join(", ")}</span>
                        {codes.length > 1 && <span className="font-semibold"> · {s.clash}</span>}
                        {or.length > 0 && <span className="text-muted-foreground"> · {s.orSlot} <span className="font-mono">{or.join(", ")}</span></span>}
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {unknown.length > 0 && <p className="mt-2 text-caption font-normal">{fill(s.noSchedule, { codes: unknown.join(", ") })}</p>}
      {short.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <p className="label-mono text-muted-foreground">{s.shortLane}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {lane.map(([t, codes]) => (
              <li key={t} className={`flex flex-wrap gap-x-3 rounded-sm px-1.5 py-1 text-caption ${codes.length > 1 ? "border-2 border-destructive" : ""}`} style={codes.length > 1 ? HATCH : undefined}>
                <span className="label-mono w-28 text-muted-foreground">{tn(t)}</span>
                <span className="font-mono">{codes.join(", ") || "—"}</span>
                {codes.length > 1 && <span className="font-semibold">{s.clash}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}


/**
 * PLAN-05: the issues grouped by term with counts (a long group starts folded), in plain language. Each names its
 * course with a link to the card and offers "Apply fix" (the issue's fix_ops, one undo step), only on fresh results.
 */
function Checks({ ctx, check, id, open, setOpen }: { ctx: Ctx; check: Check; id: string; open: boolean; setOpen: (o: boolean) => void }) {
  const { s, plan, info, tn, edit, say, locale } = ctx;
  const code = (id: string | null) => plan.items.find((i) => i.item_id === id)?.code ?? "";
  const issues = (check.result?.issues ?? []).filter((i) => i.severity !== "info" || i.item_id);
  const groups = new Map<string, Issue[]>();
  for (const i of issues) {
    const key = i.term ?? plan.items.find((x) => x.item_id === i.item_id)?.start_term ?? "";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const order = [...groups.keys()].sort((a, b) => (a ? ordinal(a) : Infinity) - (b ? ordinal(b) : Infinity));
  const fresh = check.state === "idle";
  const stale = !!check.result && (check.state === "paused" || check.state === "offline" || check.state === "limited");
  const status = check.state === "paused" ? s.paused : check.state === "offline" ? s.offline : check.state === "limited" ? s.limited : check.state === "busy" && !check.result ? s.checking : null;
  const problems = issues.filter((i) => i.severity !== "info").length;

  function fixLabel(ops: FixOp[]): string {
    return ops
      .map((o) =>
        o.type === "update"
          ? fill(s.fixMove, { code: code(o.item_id ?? null), term: tn(o.start_term ?? "") })
          : o.type === "remove"
            ? fill(s.fixRemove, { code: code(o.item_id ?? null) })
            : fill(s.fixAdd, { code: o.code ?? "", term: tn(o.start_term ?? "") }),
      )
      .join(" · ");
  }
  function apply(i: Issue) {
    const moved = i.fix_ops.find((o) => o.type === "update")?.item_id;
    if (moved) ctx.aim({ item: moved });
    edit((p) => applyOps(p, i.fix_ops, Object.fromEntries(Object.values(info).map((c) => [c.code, c.span]))), fixLabel(i.fix_ops));
    say(fill(s.fixed, { what: fixLabel(i.fix_ops) }));
  }

  return (
    <aside id={id} data-tour="plan-checks" data-checks aria-labelledby="checks-h" className="edge-fade-y min-w-0 scroll-mt-16 transition-opacity duration-150 md:order-first lg:sticky lg:top-4 lg:order-none lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
      {/* Below lg the checks sit above the board: one line with the count, the list on demand (I-5). */}
      <h2 className="lg:hidden">
        <button type="button" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen(!open)} className="tactile-card flex min-h-11 w-full items-center gap-2 border-b text-left select-none">
          <span className="mr-auto font-semibold">{s.checksH}</span>
          <span className="label-mono tabular-nums text-muted-foreground">
            {check.state === "busy" ? s.checking : problems ? fill(s.issueCount, { n: problems }) : check.result ? s.checksClear : ""}
          </span>
          <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-[rotate,translate] duration-150 ${open ? "-translate-y-px rotate-180" : "translate-y-px"}`} />
        </button>
      </h2>
      <div className="flex items-baseline justify-between gap-2 border-b pb-2 max-lg:hidden">
        <h2 id="checks-h" className="font-semibold">
          {s.checksH}
        </h2>
        <span className="label-mono tabular-nums text-muted-foreground" aria-live="polite">
          {check.state === "busy" ? s.checking : problems ? fill(s.issueCount, { n: problems }) : ""}
        </span>
      </div>
      {check.state === "busy" && !check.result ? (
        // The first check: rows of an issue's height while it runs (T15). The header line says "Checking…".
        <div aria-hidden className="mt-3 flex flex-col gap-3">
          {[0, 1].map((n) => (
            <div key={n} className="flex h-20 flex-col gap-2 rounded-lg border px-3 py-2">
              <span className="skeleton h-4 w-4/5" />
              <span className="skeleton mt-auto ml-4 h-7 w-28 rounded-full" />
            </div>
          ))}
        </div>
      ) : (
        status && <p className="mt-3 rounded-md border border-dashed px-3 py-2 text-caption font-normal">{status}</p>
      )}
      {stale && <p className="mt-2 text-caption font-normal">{s.stale}</p>}
      <div id={`${id}-list`} className={open ? "" : "max-lg:hidden"}>
      {check.result && problems === 0 && !stale && <p className="mt-3 text-caption font-normal">{s.allClear}</p>}
      {check.result?.truncated && <p className="mt-3 text-caption font-normal">{s.truncated}</p>}
      <div className={`mt-3 flex flex-col gap-3 transition-opacity duration-150 ${fresh ? "" : "opacity-80"}`}>
        {order.map((term) => (
          <Group key={term || "plan"} title={term ? tn(term) : s.wholePlan} count={groups.get(term)!.length}>
            {groups.get(term)!.map((i, n) => (
              <li key={`${i.code}-${i.item_id}-${n}`} className="rounded-lg border bg-glass px-3 py-2">
                <p className="flex items-start gap-2 text-caption">
                  <Marker severity={i.severity} />
                  <span className="min-w-0">
                    <span className="font-semibold">{s[i.severity]}: </span>
                    <span className="font-normal [overflow-wrap:anywhere]">{issueText(s, locale, tn, i)}</span>
                  </span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2 pl-4">
                  {i.item_id && code(i.item_id) && (
                    <button type="button" className="inline-flex min-h-9 items-center text-caption text-link underline max-md:min-h-11 pointer-coarse:min-h-11" onClick={() => {
                        const at = plan.items.find((x) => x.item_id === i.item_id)?.start_term;
                        if (at) ctx.reveal(at);
                        requestAnimationFrame(() => focusItem(i.item_id!));
                      }}>
                      {fill(s.showItem, { code: code(i.item_id) })}
                    </button>
                  )}
                  {i.fix_ops.length > 0 && (
                    <button type="button" className={`${BTN} h-auto min-h-9 py-1 text-left pointer-coarse:min-h-11`} disabled={!fresh} onClick={() => apply(i)}>
                      {fill(s.applyFix, { what: fixLabel(i.fix_ops) })}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </Group>
        ))}
      </div>
      </div>
    </aside>
  );
}

/** A term's issues: open when there are a few, folded when there are many. */
function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(count <= 4);
  const id = useId();
  return (
    <section aria-label={title}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="tactile-card flex min-h-9 w-full items-center justify-between gap-2 text-left max-md:min-h-11 pointer-coarse:min-h-11">
          <span className="label-mono text-muted-foreground">{title}</span>
          <span className="label-mono inline-flex items-center gap-1.5 tabular-nums">
            {count} <Plus aria-hidden className={`size-3.5 transition-[rotate] duration-200 ${open ? "rotate-45" : ""}`} />
          </span>
        </button>
      </h3>
      {open && (
        <ul id={id} className="mt-1 flex flex-col gap-2">
          {children}
        </ul>
      )}
    </section>
  );
}
