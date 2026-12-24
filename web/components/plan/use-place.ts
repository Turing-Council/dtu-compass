"use client";

import { useSearchParams } from "next/navigation";
import { TERM } from "@/lib/plan";
import { semesterId } from "./plan-semesters";

export type PlanView = "semesters" | "timetable";

/** `?term=autumn-2026` ↔ "2026-autumn" */
export function termOfAddress(value: string | null): string | null {
  const term = value?.replace(/^([a-z]+)-(\d{4})$/, "$2-$1") ?? "";
  return TERM.test(term) ? term : null;
}
export const termForAddress = (term: string) => `${term.slice(5)}-${term.slice(0, 4)}`;

/** The focus goes to a semester's title once it is drawn. */
export const focusTerm = (term: string) =>
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const title = document.getElementById(semesterId(term));
      title?.focus({ preventScroll: true });
      title?.scrollIntoView({ block: "nearest" });
    }),
  );

/**
 * What of the plan is on the screen: the semesters or the timetable, and which semester. It lives in the address
 * (`?view=timetable&term=autumn-2026`), so a reload and a link come back to it. Another view is a step to go back from,
 * another semester is not. `show` picks a semester and puts the focus on its title.
 */
export function usePlace() {
  const params = useSearchParams();
  const view: PlanView = params.get("view") === "timetable" ? "timetable" : "semesters";
  const term = termOfAddress(params.get("term"));
  function go(next: { view?: PlanView; term?: string }) {
    // From the address and not from the last drawing: "Undo" in a message may be pressed after the view was changed.
    const query = new URLSearchParams(location.search);
    const was = query.get("view") === "timetable" ? "timetable" : "semesters";
    const [v, t] = [next.view ?? was, next.term];
    if (v === "timetable") query.set("view", v);
    else query.delete("view");
    if (t) query.set("term", termForAddress(t));
    const search = query.size ? `?${query}` : "";
    if (search === location.search) return;
    history[v === was ? "replaceState" : "pushState"](null, "", location.pathname + search + location.hash);
  }
  return {
    view,
    term,
    setView: (next: PlanView, at?: string) => go({ view: next, term: at }),
    setTerm: (next: string) => go({ term: next }),
    show: (next: string) => {
      go({ term: next });
      focusTerm(next);
    },
  };
}
