import type { Dict, I18n } from "@/lib/i18n";
import type { ReportStrings } from "./course/report-window";
import { addStrings } from "./plan/add-strings";
import type { AddStrings } from "./plan/add-to-plan";

export type CourseMenuStrings = Dict["courseMenu"] & Pick<Dict["compareBar"], "tooMany" | "notKept"> & { close: string; add: AddStrings; reportWindow: ReportStrings };

/** The words of a card's "…" menu and of the two windows it opens. Make them once per page: every card gets the same ones. */
export const courseMenuStrings = (i18n: I18n): CourseMenuStrings => ({ ...i18n.t.courseMenu, tooMany: i18n.t.compareBar.tooMany, notKept: i18n.t.compareBar.notKept, close: i18n.t.coursePage.close, add: addStrings(i18n), reportWindow: i18n.t.coursePage.report });
