// "Version history" and the detail of Undo (PLAN-10): a history label as a sentence. Labels are kept with the plan in the
// language they were made in (lib/plan-changes.ts, "+ 02561 · Autumn 2027"), so they are read back here. Pure.
import { fill, type Locale, type S, termIn, termName } from "./plan-text.ts";
import { listText } from "./plan-words.ts";
import { type LocalPlan, PERIODS } from "./plan.ts";

const NAMES = new Map((["en", "da"] as const).flatMap((l) => PERIODS.map((p) => [termName(`2000-${p}`, l).slice(0, -5), p] as const)));

/** "Autumn 2027" or "Efterår 2027" → "2027-autumn"; null for anything else. */
function termOf(name: string): string | null {
  const m = /^(\p{L}+) (\d{4})$/u.exec(name);
  const p = m && NAMES.get(m[1]);
  return p ? `${m[2]}-${p}` : null;
}

/** What a step did, in the reader's language: "Added 02561 to autumn 2027". A label that is not one of ours stays. */
export function stepText(s: S, label: string, locale: Locale): string {
  const list = (codes: string) => listText(codes.split(", "), locale);
  const added = /^\+ (.+) · (.+)$/.exec(label);
  const addedTo = added && termOf(added[2]);
  if (added && addedTo) return fill(s.didAdd, { codes: list(added[1]), term: termIn(addedTo, locale) });
  const moved = /^(\S+) → (.+)$/.exec(label);
  const movedTo = moved && termOf(moved[2]);
  if (moved && movedTo) return fill(s.didMove, { code: moved[1], term: termIn(movedTo, locale) });
  const removed = /^− (.+)$/.exec(label);
  if (removed) return fill(s.didRemove, { code: removed[1] });
  const renamed = /^“(.+)”$/.exec(label);
  if (renamed) return fill(s.didRename, { name: renamed[1] });
  const target = /^ECTS ([\d.]+)$/.exec(label);
  if (target) return fill(s.didTarget, { n: Number(target[1]).toLocaleString(locale === "da" ? "da-DK" : "en") });
  return label;
}

/** One row of the version history, newest first. `id`: what "Go back to this" gets. */
export type VersionRow = { id: string; text: string; at: number; by: "you" | "assistant" | "agent"; current: boolean };

/** The versions of a plan kept in this browser, by time: going back puts what was undone before what was open (`restore`). */
export const localVersions = (s: S, p: LocalPlan, locale: Locale): VersionRow[] =>
  p.versions
    .map((v, i) => ({ id: String(i), text: stepText(s, v.label, locale), at: v.at, by: "you" as const, current: i === p.cursor }))
    .reverse()
    .sort((a, b) => b.at - a.at);

/** get_plan(history=true)'s versions of an account plan; what is not one is left out. */
export function accountVersions(s: S, history: unknown, version: number, locale: Locale): VersionRow[] {
  return (Array.isArray(history) ? history : []).flatMap((v: Record<string, unknown> | null) => {
    if (!v || !Number.isInteger(v.version)) return [];
    const n = v.version as number;
    const message = typeof v.message_untrusted === "string" ? v.message_untrusted.trim() : "";
    return [{ id: String(n), text: message ? stepText(s, message, locale) : fill(s.versionN, { n }), at: Date.parse(String(v.created_at)) || 0, by: v.actor_kind === "assistant" ? "assistant" : v.actor_kind === "mcp" ? "agent" : "you", current: n === version }];
  });
}
