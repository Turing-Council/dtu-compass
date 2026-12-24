import { addStrings } from "@/components/plan/add-strings";
import type { I18n } from "@/lib/i18n";
import type { ActionStrings } from "./course-actions";

/** The words of everything you can do with a course: client code gets them as props, never the dictionary. */
export function actionStrings(i18n: I18n): ActionStrings {
  const { t } = i18n;
  const w = t.coursePage;
  return {
    save: w.save,
    saved: w.saved,
    saveCode: t.parts.save,
    saveProblem: t.parts.saveProblem,
    compare: w.compare,
    compared: w.compared,
    compareCode: w.compareCode,
    add: addStrings(i18n),
    more: { button: w.moreTitle, close: w.close, add: w.add.buttonMenu, in: w.add.in, compare: w.compare, compared: w.compared, save: w.save, saved: w.saved, like: w.moreLike, official: w.openOfficial, newTab: w.newTab, report: w.report.open },
    report: w.report,
    bar: t.compareBar,
  };
}
