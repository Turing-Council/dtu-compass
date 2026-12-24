"use client";

import { useId } from "react";
import { Signal } from "@/components/signal";
import { Window } from "@/components/ui/dialog";
import { type CategoryKind, type CategoryProgress, groupRule, type Requirements, ringCategories } from "@/lib/programme";
import { PartRow } from "./part-row";

/**
 * "Parts of your degree": every part with its bar and its rules (PLAN-13), and "Find courses" for one that is not full:
 * `onFind` gets the part and the id of the rule (not on a plan to look at). Last come the rules we cannot check: a list to
 * read, never met or not met (CAT-16). The names of the rules and that list are in English.
 */
export function PartsWindow({ open, onClose, rules, onFind, s, locale }: { open: boolean; onClose: () => void; rules: Requirements; onFind?: (part: CategoryKind, rule?: string) => void; s: Record<string, string>; locale: string }) {
  const check = useId();
  const parts = ringCategories(rules);
  const groups = parts.flatMap((part) => part.groups.map((g) => ({ part, g })));
  const find = (part: CategoryProgress, name: string, rule?: string) =>
    onFind && (
      <button type="button" onClick={() => onFind(part.kind, rule)} className="hit-pad min-h-6 shrink-0 rounded-xs text-detail font-semibold text-link underline-offset-4 hover:underline">
        {part.kind === "thesis" ? s.addThesis : s.findCourses}
        <span className="sr-only">, {name}</span>
      </button>
    );
  return (
    <Window open={open} onOpenChange={(next) => !next && onClose()} title={s.partsTitle} closeLabel={s.close} contentClassName="gap-0">
      {parts.map((part) => (
        <PartRow
          key={part.kind}
          part={part}
          s={s}
          locale={locale}
          action={part.planned_ects < part.required_ects ? find(part, s[`part_${part.kind}`]) : undefined}
        />
      ))}
      {groups.length > 0 && (
        <>
          <h3 className="pt-6 pb-1 text-card-title">{s.partsRules}</h3>
          <ul>
            {groups.map(({ part, g }) => {
              const { rule, progress } = groupRule(part, g, s, locale);
              const asks = !!(g.min_courses || g.min_ects);
              const optional = !asks && g.max_ects !== null; // "Up to 5 ECTS": nothing is missing without it
              const done = asks ? g.met : part.planned_ects >= part.required_ects; // "Fill the remaining 12.5 ECTS": with the part
              return (
                <li key={`${part.kind} ${g.id}`} className="flex items-start gap-3 border-b py-3">
                  <Signal kind={done ? "good" : "tip"} label={done ? s.prog_met : optional ? undefined : s.prog_notMet} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p lang="en" className="text-detail font-semibold">
                      {g.label}
                    </p>
                    <p className="text-small text-muted-foreground">
                      {rule}. {progress}
                      {g.courses.length > 0 && `: ${g.courses.join(", ")}`}
                    </p>
                  </div>
                  {!done && !optional && find(part, g.label, g.id)}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <section aria-labelledby={check} className="flex flex-col gap-2 pt-6">
        <h3 id={check} className="text-card-title">
          {s.partsCheck}
        </h3>
        <p className="text-detail text-muted-foreground">
          {s.partsRest}{" "}
          {rules.spec_url.startsWith("https://") && (
            <a href={rules.spec_url} target="_blank" rel="noreferrer" className="hit-pad font-semibold text-link underline-offset-4 hover:underline">
              {s.partsSpec}
            </a>
          )}
        </p>
        {rules.notes_untrusted.length > 0 && (
          <ul lang="en" className="flex list-disc flex-col gap-2 pl-5 text-small text-muted-foreground">
            {rules.notes_untrusted.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </section>
    </Window>
  );
}
