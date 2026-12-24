// When something happened, in the reader's own time, for a line under a request, a token or a plan. No React: tests/when.test.mjs runs it.

/** `Dict["when"]`: the words around the numbers. `on` wraps a date inside a sentence ("den 3. december"). */
export type WhenWords = { now: string; minute: string; minutes: string; today: string; yesterday: string; on: string };
type Locale = "en" | "da";

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Whole days between two moments on the calendar; rounded, because a day can have 23 or 25 hours. */
const daysAgo = (at: Date, now: Date) => Math.round((midnight(now) - midnight(at)) / 86_400_000);
const date = (at: Date, now: Date, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "long", ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(at);

/** Only the day: "today", "yesterday", "3 December", with the year when it is another one. */
export function dayText(iso: string, now: Date, locale: Locale, w: Pick<WhenWords, "today" | "yesterday">): string {
  const at = new Date(iso);
  const days = daysAgo(at, now);
  return days <= 0 ? w.today : days === 1 ? w.yesterday : date(at, now, locale);
}

/** The same as a part of a sentence: "changed 18 December", "ændret den 18. december". */
export const dayIn = (iso: string, now: Date, locale: Locale, w: Pick<WhenWords, "today" | "yesterday" | "on">): string => {
  const day = dayText(iso, now, locale, w);
  return day === w.today || day === w.yesterday ? day : w.on.replace("{date}", day);
};

/** As exact as it helps: "5 minutes ago", "today 14:05", "yesterday 11:20", "3 December". A clock that is behind says "just now". */
export function whenText(iso: string, now: Date, locale: Locale, w: WhenWords): string {
  const at = new Date(iso);
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return w.now;
  if (minutes < 60) return minutes === 1 ? w.minute : w.minutes.replace("{n}", String(minutes));
  const days = daysAgo(at, now);
  if (days > 1) return w.on.replace("{date}", date(at, now, locale));
  const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  return `${days <= 0 ? w.today : w.yesterday} ${time}`;
}
