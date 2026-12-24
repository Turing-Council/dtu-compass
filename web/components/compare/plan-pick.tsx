"use client";

import { fill, termName } from "@/app/(site)/plan/shared";
import { RowWords, ROW, rowLook } from "@/components/ui/menu";
import { Window } from "@/components/ui/dialog";
import { toast } from "@/components/toast";
import { plansChanged } from "@/components/compare/use-plan";
import type { Dict, Locale } from "@/lib/i18n";
import { addCourse, addTerms, current, defaultStart, loadStore, period, saveStore, undo } from "@/lib/plan";

// "Add to plan" from a list or a comparison: the next terms the course runs in, one press adds it to the open plan, and
// the message offers Undo. The course page's own part will take this place (components/plan/add-to-plan.tsx).

export type PickStrings = Dict["planPick"];
export type PlanCourse = { code: string; periods: string[] };

const TERMS = 6;

/** The terms offered to choose from: those the course runs in; every autumn and spring when DTU does not say. */
export function pickTerms(periods: string[], now: Date): string[] {
  const all = Array.from({ length: 24 }, (_, n) => addTerms(defaultStart(now), n));
  const fits = all.filter((t) => (periods.length ? periods.includes(period(t)) : /(autumn|spring)$/.test(t)));
  return fits.slice(0, TERMS);
}

/** Adds the course to the open plan (a new one without a plan) and says so, with Undo. */
function addToPlan(code: string, term: string, s: PickStrings, locale: Locale) {
  const { store, newer } = loadStore(localStorage);
  if (newer) return toast({ kind: "problem", text: s.newer });
  const open = store.plans.find((p) => p.id === store.active);
  if (open && current(open).items.some((i) => i.code === code && i.status !== "failed")) return toast({ kind: "problem", text: fill(s.already, { code }) });
  const label = fill(s.version, { code, term: termName(term, locale) });
  const res = addCourse(store, store.active, code, term, label, { id: crypto.randomUUID(), title: s.newPlan, label: s.created }, Date.now());
  if (!res) return toast({ kind: "problem", text: s.full });
  if (!saveStore(localStorage, res.store)) return toast({ kind: "problem", text: s.failed });
  plansChanged();
  toast({
    kind: "done",
    text: fill(s.added, { code, term: termName(term, locale) }),
    action: {
      label: s.undo,
      onClick: () => {
        // What is stored now, not what was stored then: the planner may have changed it since.
        const now = loadStore(localStorage).store;
        const plans = res.created ? now.plans.filter((p) => p.id !== res.planId) : now.plans.map((p) => (p.id === res.planId ? undo(p) : p));
        if (!saveStore(localStorage, { ...now, plans, active: res.created ? (plans[0]?.id ?? null) : now.active })) return toast({ kind: "problem", text: s.failed });
        plansChanged();
      },
    },
  });
}

export function PlanPick({ course, onClose, s, locale }: { course: PlanCourse | null; onClose: () => void; s: PickStrings; locale: Locale }) {
  return (
    <Window kind="modal" open={course !== null} onOpenChange={(open) => !open && onClose()} title={course ? fill(s.title, { code: course.code }) : ""} text={s.text} closeLabel={s.close} contentClassName="gap-0 px-2 lg:px-3">
      {course && (
        <ul>
          {pickTerms(course.periods, new Date()).map((t) => (
            <li key={t}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  addToPlan(course.code, t, s, locale);
                }}
                className={`${ROW} ${rowLook({})} max-lg:min-h-12`}
              >
                <RowWords label={termName(t, locale)} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Window>
  );
}
