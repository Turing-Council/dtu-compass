import type { I18n } from "@/lib/i18n";
import type { AddStrings } from "./add-to-plan";

/** The words of "Add to plan" (add-to-plan.tsx) for every page that has it: client code gets them as props. */
export function addStrings({ t }: I18n): AddStrings {
  const w = t.coursePage;
  return { ...w.add, close: w.close, or: w.teachingWords.or, periods: t.periods, periodsIn: t.parts.periodsIn, days: t.days, blocked: t.savedPage.blocked, blockedText: t.savedPage.blockedText };
}
