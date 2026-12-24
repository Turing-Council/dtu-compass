// The plans in a student's account as /plans lists them (PLAN-01). Pure: no framework, callers pass `now`. tests/my-plans.test.mjs
import type { components } from "./api/schema";
import { type AccountPlan, fromAccount } from "./plan.ts";
import { programmeName } from "./plan-form.ts";
import { capital, fill, type Locale, programmeText, type S, termIn } from "./plan-text.ts";
import { degreeTotal, termStarted } from "./plan-view.ts";
import type { Programme, Requirements } from "./programme.ts";
import { dayIn, type WhenWords } from "./when.ts";

type GetPlanOut = components["schemas"]["GetPlanOut"];

/** One row: what `get_me` says about a plan. `changed`: a time, or "now" for one that this page has just saved. */
export type PlanRow = { id: string; name: string; changed: string };
/** What `get_plan` adds: the plan itself, and how much of the degree it holds. `total` null: the length of the degree is not known. */
export type Facts = { account: AccountPlan; rules: Requirements | null; planned: number; passed: number; total: number | null };

export const rowsOf = (plans: components["schemas"]["PlanSummaryOut"][]): PlanRow[] => plans.map((p) => ({ id: p.plan_id, name: p.title_untrusted, changed: p.updated_at }));

export function factsOf(raw: GetPlanOut, now: Date): Facts | null {
  const account = fromAccount(raw, now);
  if (!account) return null;
  const rules = (raw.requirements as Requirements | null | undefined) ?? null;
  const sum = (key: "ects" | "passed_ects") => Math.round((raw.ects_by_term ?? []).reduce((n, t) => n + t[key], 0) * 10) / 10;
  return { account, rules, planned: sum("ects"), passed: sum("passed_ects"), total: degreeTotal(account.plan, rules) };
}

/** "MSc in Business Analytics, started autumn 2026"; a plan without a programme says only when it starts. */
export function aboutText(s: S, w: S, { account: { plan } }: Facts, programmes: readonly Programme[], now: Date, locale: Locale): string {
  const known = programmes.find((p) => p.code === plan.programme);
  const what = known ? programmeName(w, known) : plan.programme ? programmeText(plan.programme) : null;
  const start = fill(termStarted(plan.start_term, now) ? s.started : s.starts, { term: termIn(plan.start_term, locale) });
  return what ? `${what}, ${start}` : capital(start);
}

/** The end of the line under a name: "changed today", "changed 18 December", "saved now". */
export const changedText = (s: S, changed: string, now: Date, locale: Locale, w: Pick<WhenWords, "today" | "yesterday" | "on">) => (changed === "now" ? s.savedNow : fill(s.changed, { when: dayIn(changed, now, locale, w) }));

/** A row the page has just saved or changed goes first, once. */
export const onTop = (rows: readonly PlanRow[], row: PlanRow): PlanRow[] => [row, ...rows.filter((r) => r.id !== row.id)];

/** Where the focus goes when a row is gone: the next plan, else the one before it, else null. */
export function afterRow(rows: readonly PlanRow[], id: string): string | null {
  const at = rows.findIndex((r) => r.id === id);
  return (rows[at + 1] ?? rows[at - 1])?.id ?? null;
}

// --- which plan /plan opens --------------------------------------------------------------------

/** Behind `/plan#`, so the server never sees it: a plan of the account (`acct:<id>`) or of this browser, as in `planChoices`. */
export const openHash = (key: string) => `#plan=${key}`;
export const askedPlan = (hash: string): string | null => /^#plan=((?:acct:)?[\w-]{1,40})$/.exec(hash)?.[1] ?? null;

/** The account plan that opens by itself: the one asked for, else the last changed one. Null: the one of this browser that was asked for. */
export function firstPlan(asked: string | null, plans: readonly { plan_id: string }[], local: readonly { id: string }[]): string | null {
  if (asked && local.some((p) => p.id === asked)) return null;
  return (plans.find((p) => `acct:${p.plan_id}` === asked) ?? plans[0])?.plan_id ?? null;
}
