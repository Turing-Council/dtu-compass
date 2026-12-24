import type { I18n } from "@/lib/i18n";
import type { ActionStrings } from "./course-actions";

/** The words of everything you can do with a course: client code gets them as props, never the dictionary. */
export function actionStrings({ t }: I18n): ActionStrings {
  const w = t.coursePage;
  return {
    save: w.save,
    saved: w.saved,
    saveCode: t.parts.save,
    saveProblem: t.parts.saveProblem,
    compare: w.compare,
    compared: w.compared,
    compareCode: w.compareCode,
    compareAdded: w.compareAdded,
    compareFull: w.compareFull,
    compareProblem: w.compareProblem,
    add: { ...w.add, close: w.close, or: w.teachingWords.or, periods: t.periods, periodsIn: t.parts.periodsIn, days: t.days },
    more: { button: w.moreTitle, close: w.close, add: w.add.buttonMenu, in: w.add.in, compare: w.compare, compared: w.compared, save: w.save, saved: w.saved, like: w.moreLike, official: w.openOfficial, newTab: w.newTab, report: w.report.open },
    report: w.report,
    tray: { label: w.compare, room: [w.compareRoom, w.compareRoom], go: w.compareNow, goShort: w.compareShort, remove: w.compareTakeOut, clear: w.compareClear },
  };
}
