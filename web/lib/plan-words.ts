// Words the planner's windows make up from a plan's facts (UX-04): times inside a sentence, dates, sums.
// Pure: no framework, no clock (callers pass `now`).
import { HALVES } from "./format.ts";
import { capital, dayNames, fill, type Locale, type S, termName } from "./plan-text.ts";
import { itemShares, type Info } from "./plan-view.ts";
import { current, type LocalPlan, type Plan } from "./plan.ts";
import { dayText } from "./when.ts";

/** "Autumn only" for a course that runs in none of the periods asked for. */
export function onlyIn(s: S, periods: string[], locale: Locale): string {
  const names = periods.map((p) => (locale === "da" || p === "autumn" || p === "spring" ? periodName(p, locale).toLowerCase() : periodName(p, locale)));
  return capital(fill(s.onlyIn, { periods: listText(names, locale, true) }));
}

/** "02561, 02562 and 02807"; `or`: "02105 or 02326". */
export const listText = (words: readonly string[], locale: Locale, or = false) => new Intl.ListFormat(locale === "da" ? "da" : "en-GB", { type: or ? "disjunction" : "conjunction" }).format(words);

const periodName = (p: string, locale: Locale) => termName(`2000-${p}`, locale).slice(0, -5);

export type Cell = { day: number; half: number };
const order = (a: Cell, b: Cell) => a.day - b.day || a.half - b.half;

/** "Wed 8–12", in a Danish sentence "ons 8–12". */
export const cellTime = (c: Cell, locale: Locale) => `${dayNames(locale, false, true)[c.day]} ${c.half === 2 ? "18–22" : HALVES[c.half]}`;

/** What is free where these cells are: "Tuesday evening is free", "Wednesday is free" for a whole day. Starts small. */
export function freeText(s: S, cells: Cell[], locale: Locale): string {
  const days = dayNames(locale, true, true);
  const halves = s.halves.split("|");
  const parts: string[] = [];
  const rest = [...cells].sort(order).filter((c, i, all) => all.findIndex((x) => order(x, c) === 0) === i);
  for (const day of [...new Set(rest.map((c) => c.day))]) {
    const mine = rest.filter((c) => c.day === day).map((c) => c.half);
    if (mine.includes(0) && mine.includes(1)) {
      parts.push(days[day]);
      if (mine.includes(2)) parts.push(fill(s.dayHalf, { day: days[day], half: halves[2] }));
    } else for (const h of mine) parts.push(fill(s.dayHalf, { day: days[day], half: halves[h] }));
  }
  return fill(parts.length === 1 ? s.isFree : s.areFree, { what: listText(parts, locale) });
}

/** "Today 14:05", "Yesterday 16:40", "12 Dec 14:05"; "" when the time is not known. */
export function whenText(s: S, at: number, now: number, locale: Locale): string {
  if (!at) return "";
  const tag = locale === "da" ? "da-DK" : "en-GB";
  const d = new Date(at);
  const time = new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", hour12: false }).format(d).replace(".", ":");
  const midnight = (n: number) => new Date(n).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (days === 0) return fill(s.today, { time });
  if (days === 1) return fill(s.yesterday, { time });
  const year = d.getFullYear() !== new Date(now).getFullYear();
  return `${new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) }).format(d)} ${time}`;
}

/** The same inside a sentence, for a check that can be old: "today 14:05", "yesterday 16:40", "12 December". `w`: t.plan.windows. */
export function checkedWhen(w: S, at: number, now: number, locale: Locale): string {
  const exact = whenText(w, at, now, locale);
  const recent = exact.charAt(0).toLowerCase() + exact.slice(1);
  return dayText(new Date(at).toISOString(), new Date(now), locale, { today: recent, yesterday: recent });
}

/** The ECTS of a whole plan, thesis included; null while a course's ECTS are not known here. Failed courses count nothing. */
export function planEcts(plan: Plan, info: Info): number | null {
  let sum: number = plan.thesis?.ects ?? 0;
  for (const i of plan.items) {
    if (i.status === "failed") continue;
    if (info[i.code]?.ects == null) return null;
    for (const n of itemShares(i, info).values()) sum += n;
  }
  return Math.round(sum * 10) / 10;
}

/** "52.5 of 120 ECTS" for a master's plan, "52.5 ECTS" for another one; null while it is not known. */
export function planSumText(s: S, plan: Plan, info: Info, msc: boolean, locale: Locale): string | null {
  const n = planEcts(plan, info);
  return n === null ? null : fill(msc ? s.sumOf120 : s.sum, { n: n.toLocaleString(locale === "da" ? "da-DK" : "en") });
}
export const localSumText = (s: S, p: LocalPlan, info: Info, programmes: readonly { code: string }[], locale: Locale) =>
  planSumText(s, current(p), info, programmes.some((x) => x.code === current(p).programme), locale);
