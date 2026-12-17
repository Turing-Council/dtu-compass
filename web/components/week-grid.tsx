import type { CSSProperties } from "react";
import { RevealOnce } from "@/components/reveal-once";
import { alternatives, HALVES, slotCell } from "@/lib/format";
import { EN, type I18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Mini week grid of DTU schedule slots (CRS-02): Mon–Fri × morning/afternoon, plus the evening row
 * when a course uses it. One grid per season. Filled cells carry the slot code as text, so colour is
 * never the only signal (UX-01). Codes outside the weekly grid (3-week periods) are not drawn here. A course with
 * alternative schedules (`groups`, attend one) gets one grid per alternative, captioned "Option 1 of 2" (#96).
 */
export function WeekGrid({
  slots,
  groups,
  className,
  i18n = EN,
  revealKey,
}: {
  slots: string[];
  groups?: string[][];
  className?: string;
  i18n?: I18n;
  /** T5: below the fold, the booked cells wipe in from the left once when the grid scrolls in (keyed, never again). */
  revealKey?: string;
}) {
  const { days, periods } = i18n.t;
  const SEASONS = { E: periods.autumn, F: periods.spring } as const;
  const seasons = (["E", "F"] as const)
    .filter((s) => slots.some((c) => slotCell(c)?.season === s))
    .flatMap((season) => {
      const alts = alternatives(slots, groups, season, false);
      return alts.map((alt, n) => ({ season, alt, caption: alts.length > 1 ? `${SEASONS[season]} · ${i18n.t.course.option(n + 1, alts.length)}` : SEASONS[season] }));
    });
  if (seasons.length === 0) return null;
  let booked = 0; // stagger order of the booked cells
  const grids = (
    <>
      {seasons.map(({ season, alt, caption }) => {
        const mine = alt.map(slotCell).filter((c) => c !== null);
        const rows = mine.some((c) => c.half === 2) ? [0, 1, 2] : [0, 1];
        return (
          <table key={`${season}-${alt.join()}`} className="border-separate border-spacing-1 text-center">
            <caption className="label-mono mb-1 text-left text-muted-foreground">{caption}</caption>
            <thead>
              <tr>
                <td />
                {days.map((d) => (
                  <th key={d} scope="col" className="label-mono w-11 pb-1 font-normal text-muted-foreground sm:w-14">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((half) => (
                <tr key={half}>
                  <th scope="row" className="pr-1 text-right font-mono text-label font-normal whitespace-nowrap text-muted-foreground tabular-nums">
                    {half === 2 ? "18–22" : HALVES[half]}
                  </th>
                  {days.map((d, day) => {
                    const hit = mine.find((c) => c.day === day && c.half === half);
                    return (
                      <td
                        key={d}
                        style={hit ? ({ "--i": Math.min(booked++, 8) } as CSSProperties) : undefined}
                        className={cn(
                          "h-9 rounded-md font-mono text-label",
                          // Booked: an indigo fill with white text (the code says it, not the colour); free: a dashed glass cell.
                          hit
                            ? "bg-accent-cse text-white in-data-[wipe=in]:animate-[week-wipe_220ms_var(--ease-out)_both] in-data-[wipe=in]:[animation-delay:calc(var(--i)*25ms)] in-data-[wipe=pending]:[clip-path:inset(0_100%_0_0)]"
                            : "border border-dashed bg-glass",
                        )}
                      >
                        {hit ? `${season}${hit.block}` : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </>
  );
  const cls = cn("flex flex-wrap gap-6", className);
  return revealKey ? (
    <RevealOnce k={revealKey} attr="data-wipe" className={cls}>
      {grids}
    </RevealOnce>
  ) : (
    <div className={cls}>{grids}</div>
  );
}
