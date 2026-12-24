import { cn } from "@/lib/utils";

type Cell = { day: number; half: number };

/** A tiny week: which mornings and afternoons are taken, and an evening row only when it is used. Decorative: the time stands beside it. */
export function WeekMini({ cells, fullDays, className }: { cells: readonly Cell[]; /** A three-week course: every day. */ fullDays?: boolean; className?: string }) {
  const halves = cells.some((c) => c.half === 2) ? [0, 1, 2] : [0, 1];
  return (
    <span aria-hidden className={cn("inline-grid shrink-0 grid-cols-5 gap-0.5", className)}>
      {halves.flatMap((half) =>
        [0, 1, 2, 3, 4].map((day) => (
          <span key={`${day}-${half}`} className={cn("size-1.5 rounded-[2px]", (fullDays && half < 2) || cells.some((c) => c.day === day && c.half === half) ? "bg-secondary-foreground" : "bg-border-strong")} />
        )),
      )}
    </span>
  );
}
