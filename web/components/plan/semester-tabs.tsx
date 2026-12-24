"use client";

import { type KeyboardEvent, useEffect, useRef } from "react";
import { Signal } from "@/components/signal";
import { ectsText, type Locale } from "@/lib/plan-text";

export type SemesterTab = { term: string; title: string; short: string; ects: number; target: number; mark?: "problem" | "warning" | null };

/**
 * Picks one semester. `look="tab"`: the row under the head on a phone, short names with a red line. `look="chip"`: the
 * buttons over the timetable, with the ECTS. The row scrolls sideways inside its box when there are many. Arrow keys move
 * and pick. `panel`: the id of what it switches.
 */
export function SemesterTabs({ semesters, value, onChange, look = "tab", label, panel, s, locale }: { semesters: SemesterTab[]; value: string; onChange: (term: string) => void; look?: "tab" | "chip"; label: string; panel?: string; s: Record<string, string>; locale: Locale }) {
  const row = useRef<HTMLDivElement>(null);
  // The picked one is always in sight. Only the row scrolls, never the page.
  useEffect(() => {
    const box = row.current;
    const on = box?.querySelector<HTMLElement>("[aria-selected=true]");
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [value]);
  function onKeyDown(e: KeyboardEvent) {
    const at = semesters.findIndex((x) => x.term === value);
    const to = { ArrowRight: (at + 1) % semesters.length, ArrowLeft: (at - 1 + semesters.length) % semesters.length, Home: 0, End: semesters.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onChange(semesters[to].term);
    row.current?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus({ preventScroll: true });
  }
  const tab = look === "tab";
  return (
    <div ref={row} role="tablist" aria-label={label} onKeyDown={onKeyDown} className={`relative flex overflow-x-auto [scrollbar-width:none] ${tab ? `-mx-1 gap-5 px-1 ${semesters.length > 2 ? "justify-between" : ""}` : "-m-1 gap-2 p-1"}`}>
      {semesters.map((x) => {
        const on = x.term === value;
        const mark = x.mark && <Signal kind={x.mark} size="sm" label={x.mark === "problem" ? s.problemMark : s.warningMark} />;
        return (
          <button
            key={x.term}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={panel}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(x.term)}
            className={
              tab
                ? `inline-flex h-11 shrink-0 items-center gap-1 border-b-3 px-0.5 pt-0.75 text-detail whitespace-nowrap focus-visible:rounded-md focus-visible:-outline-offset-2 ${on ? "border-primary font-semibold text-link" : "border-transparent font-medium text-muted-foreground hover:text-foreground"}`
                : `inline-flex h-(--control-md) shrink-0 items-center gap-2 rounded-md border bg-card px-3.5 text-detail whitespace-nowrap tactile ${on ? "border-primary font-semibold text-link" : "border-input font-medium hover:bg-muted"}`
            }
          >
            {tab ? (
              <>
                <span aria-hidden>{x.short}</span>
                <span className="sr-only">{x.title}</span>
              </>
            ) : (
              <>
                {x.title}
                <span className="font-normal text-muted-foreground tabular-nums">
                  {ectsText(x.ects, locale)}/{ectsText(x.target, locale)}
                </span>
              </>
            )}
            {mark}
          </button>
        );
      })}
    </div>
  );
}
