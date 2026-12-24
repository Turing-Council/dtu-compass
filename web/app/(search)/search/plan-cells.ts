import { courseInfo } from "@/app/(site)/plan/actions";
import { isFailed } from "@/components/plan/api";
import { slotCell } from "@/lib/format";
import { addTerms, current, isMain, loadStore, period, termAt } from "@/lib/plan";
import { type Info, itemTerms, seasonSlots } from "@/lib/plan-view";

/** The codes of the plan's courses at a time of the week: "day-half" → codes. */
export type PlanCells = Record<string, string[]>;

/** The week of the active plan in this browser, in the next autumn or spring (the one of `periods`, when only one is chosen). Its own chunk: most visits have no plan. */
export async function planCells(periods: string[]): Promise<PlanCells> {
  const { store } = loadStore(localStorage);
  const active = store.plans.find((p) => p.id === store.active);
  if (!active) return {};
  const plan = current(active);
  const wanted = periods.filter((p) => p === "autumn" || p === "spring");
  const now = termAt(new Date());
  const next = [0, 1, 2, 3, 4, 5, 6].map((n) => addTerms(now, n)).filter((t) => isMain(t) && (wanted.length !== 1 || period(t) === wanted[0]));
  const items = plan.items.filter((i) => i.status !== "failed");
  let info: Info = {};
  try {
    info = JSON.parse(localStorage.getItem("plan-courses") ?? "{}") ?? {}; // what the planner knows already
  } catch {
    // a broken cache is only a cache
  }
  const missing = [...new Set(items.map((i) => i.code))].filter((c) => !info[c]);
  if (missing.length) {
    const found = await courseInfo(missing);
    if (!isFailed(found)) info = { ...info, ...Object.fromEntries(found.map((c) => [c.code, c])) };
  }
  // The first term with courses, else nothing.
  const term = next.find((t) => items.some((i) => itemTerms(i, info).includes(t)));
  const cells: PlanCells = {};
  if (!term) return cells;
  for (const item of items.filter((i) => itemTerms(i, info).includes(term)))
    for (const slot of seasonSlots(info[item.code], term)) {
      const c = slotCell(slot);
      if (!c) continue;
      const key = `${c.day}-${c.half}`;
      if (!cells[key]?.includes(item.code)) cells[key] = [...(cells[key] ?? []), item.code];
    }
  return cells;
}
