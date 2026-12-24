"use client";

import { Window } from "@/components/ui/dialog";
import { type CategoryKind, groupRule, type Requirements, ringCategories } from "@/lib/programme";
import { PartRow } from "./part-row";

/** "Parts of your degree": every part with its bar and its rules (PLAN-13), and "Find courses" for one that is not full (`onFind`, not on a plan to look at). */
export function PartsWindow({ open, onClose, rules, onFind, s, locale }: { open: boolean; onClose: () => void; rules: Requirements; onFind?: (part: CategoryKind) => void; s: Record<string, string>; locale: string }) {
  return (
    <Window open={open} onOpenChange={(next) => !next && onClose()} title={s.partsTitle} closeLabel={s.close} contentClassName="gap-0">
      {ringCategories(rules).map((part) => (
        <PartRow
          key={part.kind}
          part={part}
          s={s}
          locale={locale}
          action={
            onFind && part.planned_ects < part.required_ects ? (
              <button type="button" onClick={() => onFind(part.kind)} className="hit-pad shrink-0 rounded-xs font-semibold text-link underline-offset-4 hover:underline">
                {part.kind === "thesis" ? s.addThesis : s.findCourses}
                <span className="sr-only">, {s[`part_${part.kind}`]}</span>
              </button>
            ) : undefined
          }
        >
          {part.groups.length > 0 && (
            <ul className="flex flex-col gap-1 text-detail text-muted-foreground">
              {part.groups.map((g) => {
                const { rule, progress } = groupRule(part, g, s, locale);
                return (
                  <li key={g.id} className="flex justify-between gap-3">
                    <span>
                      {g.label}: {rule.charAt(0).toLowerCase() + rule.slice(1)}
                    </span>
                    <span className="shrink-0 tabular-nums">{progress}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </PartRow>
      ))}
      {rules.spec_url.startsWith("https://") && (
        <p className="pt-4 text-detail text-muted-foreground">
          {s.partsRest}{" "}
          <a href={rules.spec_url} target="_blank" rel="noreferrer" className="hit-pad font-semibold text-link underline-offset-4 hover:underline">
            {s.partsSpec}
          </a>
        </p>
      )}
    </Window>
  );
}
