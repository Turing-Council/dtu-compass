"use client";

import { Search } from "lucide-react";
import { type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { type Found, type FoundCourse, savedToAdd, searchToAdd, suggestedToAdd } from "@/app/(site)/plan/add-actions";
import type { Failed } from "@/app/(site)/plan/actions";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/skeleton";
import { Button } from "@/components/ui/button";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/input";
import { RadioRow } from "@/components/ui/radio-row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSaved } from "@/components/use-saved";
import { type Plan, stripGrades, THESIS_ECTS, type Thesis } from "@/lib/plan";
import { canAddThesis, rowState, type RowState, sortPicks, weekSoFar } from "@/lib/plan-add";
import { fillFits } from "@/lib/plan-checks";
import { capital, ectsText, fill, type Locale, plural, type S, termIn } from "@/lib/plan-text";
import type { Info } from "@/lib/plan-view";
import { cellTime, freeText, listText, onlyIn } from "@/lib/plan-words";
import type { CategoryKind } from "@/lib/programme";
import { isFailed } from "./api";
import type { WindowProps } from "./panel-window";
import { type PickStatus, PickRow } from "./pick-row";
import { useAnswer } from "./use-answer";
import { WeekSoFar } from "./week-so-far";
import type { AddTab } from "./windows";

export type AddCoursesProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  locale: Locale;
  plan: Plan;
  /** Facts of the plan's courses, by code. */
  info: Info;
  /** Where the courses go: a semester's main term, or a 3-week period. */
  term: string;
  tab?: AddTab;
  /** One part of the degree to choose from: its courses. It shows as a filter that can be taken away. */
  part?: { kind: CategoryKind; codes: string[] };
  /** The part of the degree of the plan's courses, by code, for the colours of the week. */
  categories?: Record<string, CategoryKind>;
  /** The plan is a master's (its programme has rules here): then it can have a thesis. */
  msc: boolean;
  /** False: nothing can be searched. */
  online: boolean;
  onAdd: (courses: FoundCourse[]) => void;
  onAddThesis: (thesis: Thesis) => void;
};

/**
 * "Add courses" (PLAN-02, PLAN-04, PLAN-07, PLAN-13): search, saved and suggested courses with what each would do to the
 * week, and the thesis. Ticks stay when the search or the tab changes; the plan changes when the button at the end is pressed.
 */
export function AddCourses({ s, locale, plan, info, term, tab: firstTab, part, categories, msc, online, onAdd, onAddThesis, ...props }: AddCoursesProps) {
  const saved = useSaved();
  const thesis = canAddThesis(plan, term, msc);
  const [tab, setTab] = useState<AddTab>(firstTab === "thesis" && !thesis ? "search" : (firstTab ?? "search"));
  const [picked, setPicked] = useState<FoundCourse[]>([]);
  const [size, setSize] = useState<Thesis["ects"]>(30);
  const [q, setQ] = useState("");
  const [narrow, setNarrow] = useState(true); // the part of the degree is on
  const [fits, setFits] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroll.current?.parentElement?.scrollTo({ top: 0 });
  }, [tab]);

  const week = weekSoFar(plan, info, picked, term);
  const here = termIn(term, locale);
  const codes = picked.map((c) => c.code);
  const says = !online
    ? s.offlineAdd
    : !picked.length
      ? s.tickHint
      : `${fill(picked.length === 1 ? s.pickFits1 : s.pickFitsN, { codes: listText(codes, locale) })}${week.free.length ? ` ${capital(freeText(s, week.free, locale))}.` : ""}`;

  const within = narrow && part?.codes.length ? part.codes : [];
  const asked = { q: q.trim(), within, fits };
  const sent = stripGrades(plan);
  const planKey = JSON.stringify(sent.items);
  const searched = useAnswer<Found>(online ? JSON.stringify(["search", term, planKey, asked]) : null, () => searchToAdd(sent, term, asked), q ? 200 : 0);
  const kept = useAnswer<Found>(online && tab === "saved" && saved.length ? JSON.stringify(["saved", term, planKey, saved]) : null, () => savedToAdd(sent, term, saved));
  const suggested = useAnswer<Found>(online && tab === "suggested" && plan.items.length ? JSON.stringify(["suggested", term, planKey]) : null, () => suggestedToAdd(sent, term));

  const stateOf = (c: FoundCourse) => rowState(plan, info, picked, c, term);
  const row = (c: FoundCourse) => {
    const state = stateOf(c);
    return (
      <PickRow
        key={c.code}
        code={c.code}
        title={c.title ?? c.code}
        facts={[c.when, c.ects != null && fill(s.sum, { n: ectsText(c.ects, locale) })].filter(Boolean).join(" · ")}
        status={statusOf(s, locale, state)}
        out={outOf(s, locale, state, term)}
        numbers={<Suspense>{c.numbers}</Suspense>} // drawn by the server: while its code loads, only the numbers wait, not the page
        checked={codes.includes(c.code)}
        onChange={(on) => setPicked((old) => (on ? [...old.filter((x) => x.code !== c.code), c] : old.filter((x) => x.code !== c.code)))}
      />
    );
  };
  const list = (rows: FoundCourse[], label: string) => (
    <ul aria-label={label} className="border-t">
      {rows.map(row)}
    </ul>
  );
  const offline = (again: () => void) => (
    <Empty title={s.needsNet} text={s.needsNetText}>
      <Button variant="secondary" onClick={again}>
        {s.tryAgain}
      </Button>
    </Empty>
  );
  /** What a tab shows for an answer: waiting, failed, or its rows. */
  const shown = ({ answer, again }: { answer: Found | Failed | null; again: () => void }, draw: (found: Found) => ReactNode) =>
    !online ? (
      offline(again)
    ) : answer === null ? (
      <div aria-busy className="border-t">
        <p role="status" className="sr-only">
          {s.searching}
        </p>
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} of="row" />
        ))}
      </div>
    ) : isFailed(answer) ? (
      <Empty title={s.searchFailed} text={s.searchFailedText}>
        <Button variant="secondary" onClick={again}>
          {s.tryAgain}
        </Button>
      </Empty>
    ) : (
      draw(answer)
    );

  const toSearch = () => {
    setTab("search");
    requestAnimationFrame(() => search.current?.focus());
  };
  const widen = () => {
    setNarrow(false);
    setFits(false);
    search.current?.focus();
  };

  const without = weekSoFar(plan, info, [], term).ects; // the semester as it is: the thesis goes in without the ticked courses
  const ects = picked.reduce((a, c) => a + (c.ects ?? 0), 0);
  const label = picked.length ? fill(s.addEcts, { add: plural(s, "add", picked.length), ects: ectsText(ects, locale) }) : s.add0;
  const note = !picked.length ? s.selected0 : [fill(s.selected, { n: picked.length }), week.clashes > 0 && plural(s, "clashes", week.clashes)].filter(Boolean).join(", ");
  const onThesis = tab === "thesis";

  return (
    <Window
      kind="drawer"
      {...props}
      title={fill(s.addTitle, { term: here })}
      closeLabel={s.close}
      contentClassName="gap-0 px-0 pb-0 lg:px-0 lg:pb-0 lg:min-h-0"
      footer={
        onThesis ? (
          <WindowFooter cancel={s.cancel} note={fill(s.thesisSum, { n: ectsText(without + size, locale), target: ectsText(plan.ects_target, locale) })}>
            <Button onClick={() => onAddThesis({ start_term: term, ects: size })}>{s.thesisAdd}</Button>
          </WindowFooter>
        ) : (
          <WindowFooter cancel={s.cancel} note={<span role="status">{note}</span>}>
            <Button disabled={!picked.length} onClick={() => onAdd(picked)}>
              {label}
            </Button>
          </WindowFooter>
        )
      }
    >
      <div ref={scroll} className="flex min-h-0 flex-col">
        {!onThesis && <WeekSoFar s={s} locale={locale} week={week} target={plan.ects_target} categories={categories} title={fill(s.weekOf, { term: here })} says={says} />}
        <Tabs value={tab} onValueChange={(v) => setTab(v as AddTab)} className="gap-0 pt-2">
          <TabsList className="px-4 lg:px-6">
            <TabsTrigger value="search">{s.tabSearch}</TabsTrigger>
            <TabsTrigger value="saved" count={saved.length || undefined}>
              {s.tabSaved}
            </TabsTrigger>
            <TabsTrigger value="suggested">{s.tabSuggested}</TabsTrigger>
            {thesis && <TabsTrigger value="thesis">{s.tabThesis}</TabsTrigger>}
          </TabsList>

          <TabsContent value="search">
            <div className="flex flex-col gap-3 px-4 pb-4 lg:px-6">
              <Field
                ref={search}
                type="search"
                label={within.length ? s.searchIn : s.searchAll}
                hideLabel
                placeholder={within.length ? s.searchIn : s.searchAll}
                icon={<Search strokeWidth={1.75} />}
                autoComplete="off"
                enterKeyHint="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                {within.length > 0 && part && (
                  <Chip
                    kind="on"
                    aria-label={fill(s.removeFilter, { name: s[`part_${part.kind}`] })}
                    onClick={() => {
                      setNarrow(false);
                      search.current?.focus(); // the chip goes away
                    }}
                  >
                    {s[`part_${part.kind}`]}
                  </Chip>
                )}
                <Chip kind="toggle" pressed={fits} onClick={() => setFits(!fits)}>
                  {s.fitsWeek}
                </Chip>
              </div>
            </div>
            {shown(searched, ({ rows, total }) =>
              rows.length ? (
                <>
                  <p role="status" className={total > rows.length ? "px-4 pb-3 text-small text-muted-foreground lg:px-6" : "sr-only"}>
                    {total > rows.length ? fill(s.foundFirst, { n: rows.length, total }) : plural(s, "found", total)}
                  </p>
                  {list(rows, s.tabSearch)}
                </>
              ) : (
                <Empty title={asked.q ? fill(s.noMatch, { q: asked.q }) : s.noMatchAny} text={within.length || fits ? s.noMatchText : s.noMatchPlain}>
                  {within.length || fits ? (
                    <Button variant="secondary" onClick={widen}>
                      {s.searchAll}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setQ("");
                        search.current?.focus();
                      }}
                    >
                      {s.clearSearch}
                    </Button>
                  )}
                </Empty>
              ),
            )}
          </TabsContent>

          <TabsContent value="saved">
            {!saved.length ? <p className="px-4 pb-6 text-body text-muted-foreground lg:px-6">{s.savedNone}</p> : shown(kept, ({ rows }) => list(sortPicks(rows, (c) => rowState(plan, info, [], c, term)), s.tabSaved))}
          </TabsContent>

          <TabsContent value="suggested">
            {!plan.items.length ? (
              <Empty title={s.suggestedEmpty} text={s.suggestedEmptyText}>
                <Button variant="secondary" onClick={toSearch}>
                  {s.goSearch}
                </Button>
              </Empty>
            ) : (
              shown(suggested, ({ rows }) => {
                // Not one that takes the semester more than 5 ECTS over the target (PLAN-05's own margin).
                const good = fillFits(rows, without, plan.ects_target) as FoundCourse[];
                return good.length ? (
                  <>
                    <p className="px-4 pb-4 text-detail text-muted-foreground lg:px-6">{s.suggestedTextPlain}</p>
                    {list(good, s.tabSuggested)}
                  </>
                ) : (
                  <Empty title={s.suggestedNone} text={s.suggestedNoneText}>
                    <Button variant="secondary" onClick={toSearch}>
                      {s.goSearch}
                    </Button>
                  </Empty>
                );
              })
            )}
          </TabsContent>

          {thesis && (
            <TabsContent value="thesis">
              <fieldset className="flex flex-col gap-3 px-4 pb-6 lg:px-6">
                <legend className="pb-1 text-section">{s.thesisHow}</legend>
                <p className="text-body text-muted-foreground">{s.thesisText}</p>
                {THESIS_ECTS.map((n) => (
                  <RadioRow key={n} name="thesis-size" value={n} checked={size === n} onChange={() => setSize(n)} label={fill(s.sum, { n: ectsText(n, locale) })} detail={s[`thesis${Math.floor(n)}`]} />
                ))}
              </fieldset>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </Window>
  );
}

const Empty = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div role="status" className="border-t px-4 py-6 lg:px-6">
    <EmptyState title={title} heading="h3" actions={children}>
      {text}
    </EmptyState>
  </div>
);

function statusOf(s: S, locale: Locale, state: RowState): PickStatus {
  switch (state.kind) {
    case "clash":
      return { tone: "problem", text: state.cell ? fill(s.sameTime, { code: state.other, time: cellTime(state.cell, locale) }) : fill(s.samePeriod, { code: state.other }) };
    case "builds":
      return { tone: "warning", text: fill(s.buildsOn, { codes: listText(state.on, locale, true) }) };
    case "fits":
      return { tone: "good", text: state.cells.length ? fill(s.fitsFree, { free: capital(freeText(s, state.cells, locale)) }) : s.fits };
    default:
      return null;
  }
}

/** Why a row can't be ticked, or undefined. */
function outOf(s: S, locale: Locale, state: RowState, term: string): string | undefined {
  if (state.kind !== "out") return undefined;
  if (state.why === "period") return onlyIn(s, state.periods, locale);
  return state.term === term ? s.inPlan : fill(s.inTerm, { term: termIn(state.term, locale) });
}
