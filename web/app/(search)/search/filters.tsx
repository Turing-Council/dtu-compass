"use client";

import { ChevronDown, ChevronUp, SearchIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { CheckboxRow } from "@/components/filters";
import { activePlan, useMyPlans } from "@/components/plan/use-my-plan";
import { FIELD_BOX } from "@/components/ui/field-box";
import { RangeSlider } from "@/components/ui/range-slider";
import { WeekGrid, WeekSlot, WeekSlotButton } from "@/components/week-grid";
import { fill, HALVES } from "@/lib/format";
import { type RangeValue, stopOf } from "@/lib/range";
import { changed, chipsOf, chosen, type Group, moreInUse, type Slider, sliderChange, SLIDERS, sliderScale, sliderStops, sliderText, sliderValue, stepText, toggled, WEEK } from "@/lib/search-filters";
import { useLive } from "./live";
import type { PlanCells } from "./plan-cells";

const SHORT = 4; // rows of a long list before "Show all"
const SLIDER_MS = 350; // a slider is dragged over many values: ask for the last one

/** `without scripts everything is open`: page.tsx shows [data-nojs] in a <noscript> style. */
const only = (shown: boolean) => (shown ? {} : { hidden: true, "data-nojs": "" });

function Section({ title, children, shown = true, tight, live }: { title?: string; children: ReactNode; shown?: boolean; tight?: boolean; live?: boolean }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={title && id} {...only(shown)} data-js={live ? "" : undefined} className="border-t px-4 py-4 lg:px-5">
      {title && (
        <h3 id={id} className={`text-detail font-semibold ${tight ? "" : "mb-0.5 lg:mb-1"}`}>
          {title}
        </h3>
      )}
      {children}
    </div>
  );
}

/** The filters (SRCH-02, SRCH-03): in the column on a computer and in the sheet on a phone. `inForm`: the choices are fields of the search form. */
export function FilterSections({ inForm }: { inForm?: boolean }) {
  const { s, view, groups } = useLive();
  const used = moreInUse(view, groups);
  const [asked, setAsked] = useState<boolean | null>(null);
  const more = asked ?? used;
  const group = (g: Group) => <Choices key={g.key} group={g} shown={more || !g.more} inForm={inForm} />;
  const early = groups.filter((g) => g.key === "period" || g.key === "level");
  return (
    <>
      {early.map(group)}
      {/* A slider needs scripts. */}
      <Section live>
        <div className="flex flex-col gap-5">
          {SLIDERS.map((x) => (
            <div key={x.id} hidden={x.more && !more}>
              <NumberFilter slider={x} />
            </div>
          ))}
        </div>
      </Section>
      <Times />
      {groups.filter((g) => !early.includes(g)).map(group)}
      <div className="border-t" data-js="">
        <button type="button" aria-expanded={more} onClick={() => setAsked(!more)} className="flex min-h-12 w-full items-center gap-1.5 px-4 py-3.5 text-left text-detail font-semibold text-link hover:underline focus-visible:-outline-offset-2 lg:px-5">
          {more ? s.fewer : s.more}
          {more ? <ChevronUp aria-hidden strokeWidth={1.75} className="size-4" /> : <ChevronDown aria-hidden strokeWidth={1.75} className="size-4" />}
        </button>
      </div>
    </>
  );
}

function Choices({ group, shown, inForm }: { group: Group; shown: boolean; inForm?: boolean }) {
  const { s, view, change } = useLive();
  const [words, setWords] = useState("");
  const [all, setAll] = useState(false);
  const { find, options, key } = group;
  const long = find && options.length > SHORT;
  const wanted = words.trim().toLowerCase();
  const fits = (label: string) => wanted.split(/\s+/).every((w) => label.toLowerCase().includes(w));
  // The chosen ones are always there, whatever is typed.
  const on = options.map((o) => chosen(view, key, o) !== "none");
  let room = SHORT - on.filter(Boolean).length;
  const seen = options.map((o, i) => on[i] || (wanted ? fits(o.label) : !long || all || room-- > 0));
  return (
    <Section title={group.title} shown={shown}>
      {long && (
        <div className="relative my-1" data-js="">
          <SearchIcon aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-0 left-3 h-full w-4 text-muted-foreground" />
          <input type="search" value={words} onChange={(e) => setWords(e.target.value)} aria-label={find.label} placeholder={find.label} autoComplete="off" className={`${FIELD_BOX} h-(--control-md) pl-9 text-detail! max-lg:text-control! [&::-webkit-search-cancel-button]:hidden`} />
        </div>
      )}
      <ul className={`flex flex-col gap-0.5 lg:gap-1 ${long && (all || wanted) ? "-mx-1.5 max-h-80 overflow-y-auto px-1.5" : ""}`}>
        {options.map((o, i) => {
          const part = chosen(view, key, o);
          return (
            <li key={o.values.join()} {...only(seen[i])}>
              <CheckboxRow
                name={inForm ? key : undefined}
                form={inForm ? "search-form" : undefined}
                value={o.values.join()}
                checked={part === "all"}
                mixed={part === "some"}
                disabled={o.count === 0 && part === "none"}
                onChange={() => change((now) => toggled(now, key, o))}
                label={o.label}
                count={o.count}
              />
              {/* Half of a joined choice, from an old link: the box is not ticked, so the form sends it here. */}
              {inForm && part === "some" && o.values.filter((v) => view[key]?.includes(v)).map((v) => <input key={v} type="hidden" form="search-form" name={key} value={v} />)}
            </li>
          );
        })}
      </ul>
      {long && (
        <p role="status" className="text-detail text-muted-foreground empty:hidden">
          {seen.includes(true) ? null : s.nothingFound}
        </p>
      )}
      {long && !all && !wanted && (
        <button type="button" data-js="" onClick={() => setAll(true)} className="hit-pad mt-1 rounded-xs text-detail font-semibold text-link hover:underline">
          {fill(find.all, { n: options.length })}
        </button>
      )}
    </Section>
  );
}

function NumberFilter({ slider }: { slider: Slider }) {
  const { s, view, change, speech, parts } = useLive();
  const [draft, setDraft] = useState<RangeValue | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const value = draft ?? sliderValue(slider, view);
  // Where steps share their words the handle goes from stop to stop, so its scale is their places.
  const stops = slider.handles === "at-most" ? sliderStops(slider, speech) : null;
  const { min, max } = stops ? { min: 0, max: stops.length - 1 } : sliderScale(slider);
  const { any, light, heavy } = s.speech;
  const [low, high] = slider.id === "workload" ? [light, heavy] : slider.id === "pass" ? [min, max].map((n) => stepText(slider, n, speech)) : [min, max].map((n) => n.toLocaleString(parts.tag).replace("-", "−"));
  return (
    <RangeSlider
      label={s.sliders[slider.id]}
      lowEnd={low}
      highEnd={high}
      handles={slider.handles}
      min={min}
      max={max}
      step={stops ? 1 : slider.step}
      value={stops ? { min: null, max: value.max === null ? null : stopOf(stops, value.max) } : value}
      onValueChange={(to) => {
        const next = stops ? { min: null, max: to.max === null ? null : stops[to.max] } : to;
        setDraft(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          setDraft(null);
          change((now) => changed(now, sliderChange(slider, next)));
        }, SLIDER_MS);
      }}
      valueText={sliderText(slider, value, speech)}
      stepText={(n) => (n === (slider.handles === "at-least" ? min : max) && slider.handles !== "two" ? any : stepText(slider, stops ? stops[n] : n, speech))}
      handleLabels={s.handles[slider.id]}
    />
  );
}

/** The week: press a time to see only courses then. The courses of the plan in this browser stand in it. */
function Times() {
  const { s, view, change, times, parts } = useLive();
  const [cells, setCells] = useState<PlanCells | null>(null);
  const mine = activePlan(useMyPlans()); // follows what is added on this page and in other tabs
  const periods = view.period?.join() ?? "";
  useEffect(() => {
    if (!mine) return;
    let here = true;
    import("./plan-cells").then((m) => m.planCells(mine, periods ? periods.split(",") : [])).then(
      (found) => here && setCells(found),
      () => {}, // the filter works without the plan
    );
    return () => {
      here = false;
    };
  }, [mine, periods]);
  const plan = mine ? cells : null;
  return (
    <div className="border-t px-4 py-4 lg:px-5" data-js="">
      <h3 className="text-detail font-semibold">{s.groups.time}</h3>
      <WeekGrid
        days={parts.days}
        evening
        className="-mx-1 w-[calc(100%+0.5rem)]"
        slot={(day, half) => {
          const cell = WEEK[half][day];
          const code = plan?.[`${day}-${half}`];
          const text = code && (code.length > 1 ? code.length : code[0]);
          if (!cell || !times[half][day]) return <WeekSlot kind={code ? "planned" : "free"} className="max-lg:min-h-11">{text}</WeekSlot>;
          const on = chosen(view, "slot", cell);
          const name = `${parts.days[day]} ${half === 2 ? "18–22" : HALVES[half]}`;
          return (
            <WeekSlotButton
              kind={on !== "none" ? "chosen" : code ? "planned" : "free"}
              aria-pressed={on !== "none"}
              aria-label={[name, ...(code ?? []).map((c) => fill(s.inPlan, { code: c }))].join(", ")}
              onClick={() => change((now) => (on === "some" ? changed(now, { slot: (now.slot ?? []).filter((v) => !cell.values.includes(v)) }) : toggled(now, "slot", cell)))}
              className="max-lg:min-h-11"
            >
              {text}
            </WeekSlotButton>
          );
        }}
      />
      <p className="text-small text-muted-foreground lg:text-tiny">{plan && Object.keys(plan).length > 0 ? s.planHint : s.timeHint}</p>
    </div>
  );
}

/** The filter column of a computer. Taller than the window it scrolls with the page until its lower edge is in sight, and stays there. */
export function FilterColumn() {
  const { s, view, groups, speech } = useLive();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(() => el.style.setProperty("--column", `${el.offsetHeight}px`));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const on = chipsOf(view, groups, speech).length;
  return (
    <aside ref={box} aria-labelledby="filters-title" data-nojs="" className="sticky top-[min(1.25rem,calc(100dvh-var(--column,100dvh)-1.25rem))] w-76 shrink-0 self-start rounded-xl border bg-card max-lg:hidden">
      <div className="flex h-15 items-center justify-between px-5">
        <h2 id="filters-title" className="text-card-title">
          {s.filters}
        </h2>
        {on > 0 && <span className="rounded-sm bg-muted px-2 py-1 text-small font-semibold tabular-nums">{fill(s.on, { n: on })}</span>}
      </div>

      <FilterSections inForm />

    </aside>
  );
}
