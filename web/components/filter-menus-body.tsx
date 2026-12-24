"use client";

import { Popover } from "@base-ui/react/popover";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { countCourses } from "@/app/(home)/actions";
import { Chip } from "@/components/chip";
import { CheckboxRow } from "@/components/filters";
import { buttonVariants } from "@/components/ui/button-variants";
import { Window } from "@/components/ui/dialog";
import { FLOAT } from "@/components/ui/menu";
import { RangeSlider } from "@/components/ui/range-slider";
import { WeekGrid, WeekSlotButton } from "@/components/week-grid";
import { type Choice, choiceState, isTime, LEVELS, NOTHING, TERMS, toggle, workloadStops, workloadWords } from "@/lib/filter-menus";
import { countText, HALVES } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { stopOf } from "@/lib/range";
import { oneTerm, searchHref } from "@/lib/search-params";

export type MenuKind = "term" | "level" | "time" | "workload";
export type FilterMenuProps = {
  s: Dict["filterMenus"];
  days: readonly string[];
  /** Full names of the days, for the names of the times. */
  dayNames: readonly string[];
  tag: string;
  /** "/da" or "". */
  base: string;
  /** How many courses there are without a filter. */
  total: number;
  /** The words Light and Heavy; null when the server has no limits. */
  workload: { low_max: number; high_min: number } | null;
};

/** How many courses a choice leaves, asked from the server. While a new number is on its way the last one stays; null when it could not be had. */
function useCount(choice: Choice, total: number): { n: number | null; busy: boolean } {
  const state = choiceState(choice);
  const key = searchHref(state);
  const [known, setKnown] = useState<Record<string, number | null>>({ [searchHref({})]: total });
  const [last, setLast] = useState<number | null>(total);
  useEffect(() => {
    if (key in known) return;
    let live = true;
    const ask = setTimeout(() => {
      void countCourses(state)
        .catch(() => null)
        .then((n) => {
          if (!live) return;
          setKnown((k) => ({ ...k, [key]: n }));
          setLast(n);
        });
    }, 80); // a slider sends many values
    return () => {
      live = false;
      clearTimeout(ask);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- `key` is the choice
  return key in known ? { n: known[key], busy: false } : { n: last, busy: true };
}

type PartProps = FilterMenuProps & { choice: Choice; change: (next: Partial<Choice>) => void };

function Rows({ title, names, values, chosen, onToggle }: { title: string; names: Record<string, string>; values: readonly string[]; chosen: string[]; onToggle: (value: string) => void }) {
  return (
    <fieldset className="[&_label]:min-h-11 lg:[&_label]:min-h-10">
      <Title>{title}</Title>
      {values.map((v) => (
        <CheckboxRow key={v} label={names[v]} checked={chosen.includes(v)} onChange={() => onToggle(v)} />
      ))}
    </fieldset>
  );
}
const Title = ({ children }: { children: ReactNode }) => <legend className="text-detail font-semibold text-muted-foreground max-lg:text-foreground">{children}</legend>;

function Part({ kind, s, days, dayNames, tag, workload, choice, change }: PartProps & { kind: MenuKind }) {
  const term = oneTerm(choice.terms);
  if (kind === "term") return <Rows title={s.term} names={s.terms} values={Object.keys(TERMS)} chosen={choice.terms} onToggle={(v) => change({ terms: toggle(choice.terms, v) })} />;
  if (kind === "level") return <Rows title={s.level} names={s.levels} values={LEVELS} chosen={choice.levels} onToggle={(v) => change({ levels: toggle(choice.levels, v) })} />;
  if (kind === "time")
    return (
      <fieldset>
        <Title>{s.time}</Title>
        <WeekGrid
          days={days}
          evening
          className="-mx-1 w-[calc(100%+0.5rem)]"
          slot={(day, half) => {
            const id = `${day}-${half}`;
            const on = choice.times.includes(id);
            return (
              <WeekSlotButton
                kind={on ? "chosen" : "free"}
                aria-pressed={on}
                aria-label={`${dayNames[day]} ${half === 2 ? "18–22" : HALVES[half]}${on ? `, ${s.on}` : ""}`}
                // DTU has no teaching then, so there is nothing to find.
                disabled={!isTime(day, half)}
                onClick={() => change({ times: toggle(choice.times, id) })}
                className="disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:outline-none"
              >
                {on && s.on}
              </WeekSlotButton>
            );
          }}
        />
        <p className="mt-1.5 text-small text-muted-foreground">{term ? s.timeHintIn[term] : s.timeHint}</p>
      </fieldset>
    );
  // The handle goes from stop to stop, so its scale is their places.
  const stops = workloadStops(workload, s, tag);
  const last = stops.length - 1;
  return (
    <div className="flex flex-col gap-1.5">
      <RangeSlider
        label={s.workload}
        lowEnd={s.light}
        highEnd={s.heavy}
        handles="at-most"
        min={0}
        max={last}
        value={{ min: null, max: choice.workload === null ? null : stopOf(stops, choice.workload) }}
        onValueChange={(v) => change({ workload: v.max === null ? null : stops[v.max] })}
        valueText={workloadWords(choice.workload, workload, s, tag)}
        stepText={(n) => workloadWords(n === last ? null : stops[n], workload, s, tag)}
      />
      <p className="text-small text-muted-foreground">{s.workloadHint}</p>
    </div>
  );
}

function Foot({ props, choice, clear, className = "" }: { props: FilterMenuProps; choice: Choice; clear: () => void; className?: string }) {
  const { s, tag, base, total } = props;
  const { n, busy } = useCount(choice, total);
  return (
    <div className={`flex items-center justify-between gap-3 border-t px-4 py-3 ${className}`}>
      <button type="button" onClick={clear} className={buttonVariants({ variant: "ghost", size: "sm" })}>
        {s.clear}
      </button>
      <a href={base + searchHref(choiceState(choice))} aria-busy={busy} className={`${buttonVariants({ size: "sm" })} tabular-nums`}>
        <span aria-live="polite">{n === null ? s.showSome : countText(n, s.show, tag)}</span>
      </a>
    </div>
  );
}

/** One filter button with its menu, open from the start: the button without a menu was pressed (filter-menus.tsx). */
export function FilterMenu({ kind, ...props }: FilterMenuProps & { kind: MenuKind }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <Popover.Root defaultOpen>
      <Popover.Trigger render={<Chip kind="choose">{props.s[kind]}</Chip>} />
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={6} collisionPadding={8} className="z-50">
          <Popover.Popup ref={box} aria-label={props.s[kind]} initialFocus={() => box.current?.querySelector<HTMLElement>("input[type=checkbox], table button:not(:disabled), input[type=range]") ?? true} className={`${FLOAT} w-80 max-w-[calc(100vw-1rem)]`}>
            <MenuInside kind={kind} {...props} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Mounted with the open menu: closing it without "Show" forgets the choice, like Cancel. */
function MenuInside({ kind, ...props }: FilterMenuProps & { kind: MenuKind }) {
  const [choice, setChoice] = useState(NOTHING);
  return (
    <>
      <div className={`px-4 pt-4 ${kind === "term" || kind === "level" ? "pb-2.5" : "pb-3"}`}>
        <Part kind={kind} {...props} choice={choice} change={(next) => setChoice({ ...choice, ...next })} />
      </div>
      <Foot props={props} choice={choice} clear={() => setChoice(NOTHING)} />
    </>
  );
}

/** All four filters in one sheet, for phones. */
export function FilterSheet({ open, onOpenChange, ...props }: FilterMenuProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [choice, setChoice] = useState(NOTHING);
  const { s } = props;
  return (
    <Window
      kind="sheet"
      open={open}
      onOpenChange={onOpenChange}
      title={s.allShort}
      closeLabel={s.close}
      contentClassName="gap-5"
      footer={<Foot props={props} choice={choice} clear={() => setChoice(NOTHING)} className="shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]" />}
    >
      {(["term", "level", "time", "workload"] as const).map((kind) => (
        <div key={kind} className="not-last:border-b not-last:pb-4">
          <Part kind={kind} {...props} choice={choice} change={(next) => setChoice({ ...choice, ...next })} />
        </div>
      ))}
    </Window>
  );
}
