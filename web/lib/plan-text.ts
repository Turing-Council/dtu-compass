// The planner's wording (PLAN-05, UX-04): fills the client strings (lib/i18n.ts `plan.client`) with a plan's facts, and
// the names the planner makes up itself (terms, ECTS, files). Pure: no framework, so any view and node:test can use it.
import type { Issue } from "../app/(site)/plan/actions.ts";
import { type FixOp, isMain, period } from "./plan.ts";

export type S = Record<string, string>;
export type Locale = "en" | "da";

/** Fills `{key}` placeholders in a client string. */
export const fill = (t: string, vars: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

/** "1 course" / "3 courses" from the `<key>1` and `<key>N` client strings. */
export const plural = (s: S, key: string, n: number) => fill(s[`${key}${n === 1 ? "1" : "N"}`], { n });

const PERIOD_NAMES = {
  en: { autumn: "Autumn", jan: "January", spring: "Spring", jun: "June", jul: "July", aug: "August" },
  da: { autumn: "Efterår", jan: "Januar", spring: "Forår", jun: "Juni", jul: "Juli", aug: "August" },
} as const;

/** "2027-autumn" → "Autumn 2027" / "Efterår 2027". */
export function termName(term: string, locale: Locale): string {
  const names: Record<string, string> = PERIOD_NAMES[locale];
  return `${names[period(term)] ?? period(term)} ${term.slice(0, 4)}`;
}

const INSIDE = { autumn: "efteråret", spring: "foråret" } as Record<string, string>;

/** A term inside a sentence: "in autumn 2027", "i efteråret 2027". */
export function termIn(term: string, locale: Locale): string {
  const name = locale === "da" ? (INSIDE[period(term)] ?? termName(term, "da").split(" ")[0].toLowerCase()) : PERIOD_NAMES.en[period(term) as "autumn"];
  return `${isMain(term) ? name.toLowerCase() : name} ${term.slice(0, 4)}`;
}

/** A semester on a narrow tab: "Aut 27", "Eft 27". */
export function termShort(term: string, locale: Locale): string {
  const name = termName(term, locale);
  return `${locale === "da" && term.endsWith("spring") ? "For" : name.slice(0, 3)} ${term.slice(2, 4)}`;
}

export const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Monday to Friday: "Wed" / "Ons", long "Wednesday" / "Onsdag"; `inside` a sentence Danish days are small. */
export function dayNames(locale: Locale, long = false, inside = false): string[] {
  const f = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { weekday: long ? "long" : "short", timeZone: "UTC" });
  return [1, 2, 3, 4, 5].map((d) => f.format(new Date(Date.UTC(2024, 0, d)))).map((d) => (long ? d : d.slice(0, 3))).map((d) => (inside ? d : capital(d)));
}

/** A programme's name at the head of a plan; codes like "bsc-software-technology" read as words. */
export const programmeText = (programme: string) => (/^(bsc|msc|beng)-/.test(programme) ? programme.replace(/^bsc-/, "BSc ").replace(/^msc-/, "MSc ").replace(/^beng-/, "BEng ").replaceAll("-", " ") : programme);

export const ectsText = (n: number, locale: Locale) => n.toLocaleString(locale === "da" ? "da-DK" : "en", { maximumFractionDigits: 1 });

/** A grade as DTU writes it: 0 is "00", 2 is "02". */
export const gradeText = (g: number) => (g === 0 ? "00" : g === 2 ? "02" : String(g));

/**
 * An issue in the visitor's language, built from the check's structured facts (`codes`, `missing_any_of`, `term`, `slot`,
 * ...), so every message names its courses whatever the language. `n` and `target` are the semester's ECTS.
 */
export function issueText(s: S, locale: Locale, tn: (t: string) => string, i: Issue): string {
  const list = (xs: string[], type: "conjunction" | "disjunction") => new Intl.ListFormat(locale, { type }).format(xs);
  const where = [i.slot ?? i.exam_slot, i.term && i.code !== "ects_off_target" ? tn(i.term) : null].filter(Boolean).join(", ");
  const periods: Record<string, string> = PERIOD_NAMES[locale];
  return fill(s[`i_${i.code}`] ?? s.i_other, {
    code: i.codes[0] ?? "",
    other: list(i.codes.slice(1), "conjunction"),
    any_of: list(i.missing_any_of, "disjunction"),
    term: i.term ? tn(i.term) : "",
    where: where ? ` (${where})` : "",
    offered: list(i.offered_periods.map((p) => (periods[p] ?? p).toLowerCase()), "disjunction"),
    n: i.ects != null ? ectsText(i.ects, locale) : "",
    target: i.target ?? "",
  });
}

/** An issue's `fix_ops` in words ("move 02561 to Autumn 2028 · remove 02456"). `codeOf`: an item id's course code. */
export function fixText(s: S, tn: (t: string) => string, codeOf: (itemId: string | null) => string, ops: FixOp[]): string {
  return ops
    .map((o) =>
      o.type === "update"
        ? fill(s.fixMove, { code: codeOf(o.item_id ?? null), term: tn(o.start_term ?? "") })
        : o.type === "remove"
          ? fill(s.fixRemove, { code: codeOf(o.item_id ?? null) })
          : fill(s.fixAdd, { code: o.code ?? "", term: tn(o.start_term ?? "") }),
    )
    .join(" · ");
}

/** The name of the plan's JSON export: the title as a slug, keeping Danish letters. */
export const planFileName = (title: string) => `${(title || "plan").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "plan"}.json`;

/** How the last save to or load from the account went, when there is something to say. */
export type SyncState = "saving" | "retry" | "signedOut" | "gone" | "refused" | "conflict" | "unavailable";
/** The note each state shows (saving: the toolbar's status line says it). */
const SYNC_NOTES: Partial<Record<SyncState, string>> = {
  retry: "acctRetry",
  signedOut: "acctSignedOut",
  gone: "acctGone",
  refused: "acctRefused",
  conflict: "acctConflict",
  unavailable: "acctUnavailable",
};

export type StoreFlags = { unreadable: boolean; saveFailed: boolean; frozen: boolean; newer: boolean; addFailed: boolean };
export type Sync = { id: string | null; state: SyncState; tries?: number; wait?: number } | null;

/**
 * What the planner has to say about saving, as client string keys in a fixed order: unreadable store, newer store or
 * another tab, save failed, plan not added, account. A slot with nothing to say is null. A sync note shows only next to
 * its plan (`openId`), or anywhere when it is about none. `signIn`: offer "Sign in again" with it.
 */
export function planNotes(flags: StoreFlags, sync: Sync, openId: string | undefined): ({ key: string; signIn?: boolean } | null)[] {
  const key = sync && SYNC_NOTES[sync.state];
  return [
    flags.unreadable ? { key: "unreadable" } : null,
    flags.newer ? { key: "newerStore" } : flags.frozen ? { key: "otherTab" } : null,
    flags.saveFailed ? { key: "saveFailed" } : null,
    flags.addFailed && !flags.frozen ? { key: "saveError" } : null,
    key && (sync.id === null || sync.id === openId) ? { key, signIn: sync.state === "signedOut" } : null,
  ];
}
