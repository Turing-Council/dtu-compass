// CRS-12: the words on a course's share image. No framework imports, so node:test can load this file directly. English
// only: the image has one URL for both languages.
import type { Course } from "./api/client";
import { ects, fixed, periodLabel, slotTimes } from "./format.ts";
import { GRADE_STEPS, plural } from "./grades.ts";

export type ShareCourse = Pick<Course, "ects" | "offered_periods" | "slots" | "stats">;

/**
 * "5 ECTS · Spring · Tue 13–17". What is missing is left out (CAT-11). The time only for one weekly time in autumn or
 * spring; more than two periods don't fit beside the logo, so then the periods are left out too.
 */
export function shareFacts(c: ShareCourse): string {
  const periods = c.offered_periods.length <= 2 ? c.offered_periods : [];
  const weekly = periods.length === 1 && (periods[0] === "autumn" || periods[0] === "spring");
  const times = weekly ? slotTimes(c.slots) : [];
  return [
    c.ects != null && `${ects(c.ects)} ECTS`,
    periods.map((p) => periodLabel(p)).join(", "),
    times.length === 1 && times[0],
  ].filter(Boolean).join(" · ");
}

/**
 * The numbers at the bottom, each with what it is based on (UX-05), or one line in words when there are none. The average
 * counts grades −3 to 12 only, the pass rate everyone signed up. Below `minShareN` students a share is noise.
 */
export function shareNumbers(c: ShareCourse, minShareN: number): { value: string; label: string }[] | string {
  const g = c.stats?.grade;
  if (g?.state === "hidden") return "Grades are hidden: 3 or fewer students";
  if (g?.state !== "ok" || g.students == null) return "No grades yet";
  if (g.students < minShareN) return "Too few grades to show";
  const numbers: { value: string; label: string }[] = [];
  const graded = (c.stats?.history ?? []).reduce((sum, h) => sum + GRADE_STEPS.reduce((n, step) => n + (h.grade_counts?.[step] ?? 0), 0), 0);
  const average = fixed(g.avg_grade, 1);
  if (average !== null && graded > 0) numbers.push({ value: average, label: `average of ${plural(graded, "grade", "grades")}` });
  const pass = fixed(g.pass_pct, 0);
  if (pass !== null) numbers.push({ value: `${pass}%`, label: numbers.length ? "passed" : `of ${plural(g.students, "student", "students")} passed` });
  return numbers.length ? numbers : "No grades yet";
}
