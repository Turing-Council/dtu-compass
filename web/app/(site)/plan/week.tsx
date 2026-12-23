"use client";

import { useId } from "react";
import { HALVES } from "@/lib/format";
import { fill } from "@/lib/plan-text";
import { weekGrid } from "@/lib/plan-week";
import { HATCH } from "./shared";
import { Ctx } from "./board-context";

/**
 * PLAN-04: the week of a semester's main term (DTU slots, Mon–Fri × 8–12 / 13–17, plus 18–22 when used) and its
 * 3-week periods as their own lane. A clash is hatched and says "Clash" (UX-01). Phones get a per-day list (UX-02).
 * A course with alternative schedules takes the alternative of the assignment that leaves nothing overlapping (the
 * plan checker's search; when none exists, courses with one schedule first, then the first free one) as solid cells;
 * its other alternatives are dashed cells saying "or" (#96).
 */
export function Week({ ctx, group, wipe }: { ctx: Ctx; group: string[]; wipe: boolean }) {
  const { s, plan, info, tn, locale } = ctx;
  const weekId = useId();
  const { main, cells, maybe, unknown, halves, short } = weekGrid(plan, info, group);
  const days = locale === "da" ? ["Man", "Tir", "Ons", "Tor", "Fre"] : ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const time = (h: number) => (h === 2 ? s.evening : HALVES[h]);
  // Opened by a click: the grid wipes in from the left once (globals.css week-wipe). The class stays put, so the check's
  // re-renders never replay it.
  const grow = wipe ? "animate-[week-wipe_220ms_var(--ease-out)_both]" : "";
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
            {short.map(({ term: t, codes }) => (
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
