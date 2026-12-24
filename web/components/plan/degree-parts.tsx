import { Info } from "lucide-react";
import { Key } from "@/components/key";
import { ects } from "@/lib/format";
import { type Requirements, ringCategories } from "@/lib/programme";

/**
 * The parts of the degree beside the ring: four columns, on a phone four short rows. `status={false}`: a shared plan that
 * does not say what is passed; then the line about solid and striped is left out. Without rules (null) it says why there
 * are none (`programme`: the plan names one); while nobody knows yet (undefined) it says nothing. `onSeeAll`: "See all" opens
 * the window with every part.
 */
export function DegreeParts({ rules, programme = true, status = true, onSeeAll, s, locale }: { rules: Requirements | null | undefined; programme?: boolean; status?: boolean; onSeeAll?: () => void; s: Record<string, string>; locale: string }) {
  const n = (v: number) => ects(v, locale);
  const key = status && <span className="text-small text-muted-foreground">{s.ringKey}</span>;
  if (!rules)
    return (
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
        {(rules === null || !programme) && (
          <p className="flex items-start gap-1.5 text-detail text-muted-foreground">
            <Info aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-good-text max-lg:size-4 max-lg:translate-y-0.5" />
            {programme ? (
              <>
                <span className="lg:hidden">{s.noRulesShort}</span>
                <span className="max-lg:hidden">{s.noRules}</span>
              </>
            ) : (
              s.noProgrammeYet
            )}
          </p>
        )}
        {key}
      </div>
    );
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:gap-4">
      <ul className="grid gap-x-4 gap-y-0.5 lg:grid-cols-4">
        {ringCategories(rules).map((c) => (
          <li key={c.kind} className="flex min-w-0 items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-0.5 lg:border-l lg:pl-4">
            <Key mark={c.kind} className="min-w-0 max-lg:text-foreground">
              <span className="lg:hidden">{s[`short_${c.kind}`]}</span>
              <span className="max-lg:hidden">{s[`part_${c.kind}`]}</span>
            </Key>
            <span className="text-detail font-semibold tabular-nums lg:text-number-sm">
              {n(c.planned_ects)}/{n(c.required_ects)}
            </span>
          </li>
        ))}
      </ul>
      {(key || onSeeAll) && (
        <div className="flex items-center justify-between gap-3 lg:pl-4">
          {key}
          {onSeeAll && (
            <button type="button" onClick={onSeeAll} className="hit-pad min-h-6 ml-auto shrink-0 rounded-xs text-detail font-semibold text-link underline-offset-4 hover:underline">
              {s.seeAll}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
