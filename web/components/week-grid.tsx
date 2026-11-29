import { HALVES, slotCell } from "@/lib/format";
import { EN, type I18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Mini week grid of DTU schedule slots (CRS-02): Mon–Fri × morning/afternoon, plus the evening row
 * when a course uses it. One grid per season. Filled cells carry the slot code as text, so colour is
 * never the only signal (UX-01). Codes outside the weekly grid (3-week periods) are not drawn here.
 */
export function WeekGrid({ slots, className, i18n = EN }: { slots: string[]; className?: string; i18n?: I18n }) {
  const { days, periods } = i18n.t;
  const SEASONS = { E: periods.autumn, F: periods.spring } as const;
  const cells = slots.map(slotCell).filter((c) => c !== null);
  if (cells.length === 0) return null;
  const seasons = (["E", "F"] as const).filter((s) => cells.some((c) => c.season === s));
  return (
    <div className={cn("flex flex-wrap gap-6", className)}>
      {seasons.map((season) => {
        const mine = cells.filter((c) => c.season === season);
        const rows = mine.some((c) => c.half === 2) ? [0, 1, 2] : [0, 1];
        return (
          <table key={season} className="border-separate border-spacing-0.5 text-center">
            <caption className="label-mono mb-1 text-left text-muted-foreground">{SEASONS[season]}</caption>
            <thead>
              <tr>
                <td />
                {days.map((d) => (
                  <th key={d} scope="col" className="w-9 text-caption font-normal text-muted-foreground">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((half) => (
                <tr key={half}>
                  <th scope="row" className="pr-1 text-right font-mono text-label font-normal text-muted-foreground tabular-nums">
                    {half === 2 ? "18–22" : HALVES[half]}
                  </th>
                  {days.map((d, day) => {
                    const hit = mine.find((c) => c.day === day && c.half === half);
                    return (
                      <td
                        key={d}
                        className={cn(
                          "h-7 rounded-sm font-mono text-label",
                          hit ? "bg-primary text-primary-foreground" : "border border-dashed",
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
    </div>
  );
}
