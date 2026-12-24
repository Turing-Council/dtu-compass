// The one line under a course in a semester (PLAN-02, PLAN-05, PLAN-06): a problem first, then how it went, then where it
// goes on. The facts come from the plan and validate_plan's answer; nothing is checked here (OPS-02). Pure: no framework.
import type { Issue } from "../app/(site)/plan/actions.ts";
import { slotTime } from "./format.ts";
import { dayNames, fill, gradeText, type Locale, type S, termIn } from "./plan-text.ts";
import { type Info, itemTerms, seasonSlots } from "./plan-view.ts";
import { isMain, type Item, period } from "./plan.ts";

export type NoteKind = "problem" | "warning" | "tip" | "passed" | "failed" | "now" | "on" | "noTime";
export type ItemNote = { kind: NoteKind; text: string };

/** What a finding says in a few words; null when its row in the plan checks is enough (tips). */
function issueNote(i: Issue, item: Item, term: string, s: S, locale: Locale): string | null {
  const others = i.codes.filter((c) => c !== item.code);
  const other = others[0] ?? "";
  switch (i.code) {
    case "schedule_clash": {
      const time = i.slot && slotTime(i.slot, dayNames(locale));
      return time ? fill(s.note_taken, { time }) : fill(s.note_sameTime, { code: other });
    }
    case "exam_clash":
      return fill(s.note_exam, { code: other });
    case "mandatory_prereq_missing":
      return fill(s.note_needs, { code: i.missing_any_of.join(` ${s.or} `) });
    case "point_lock_overlap":
      return fill(s.note_overlap, { code: other });
    case "unknown_course":
      return s.note_unknown;
    case "not_offered":
      return fill(s.note_notOffered, { season: s[`in_${period(term)}`] });
    case "duplicate_course":
      return s.note_twice;
    case "beng_not_allowed":
    case "bsc_elective_cap":
      return s.note_notCounted;
    default:
      return null;
  }
}

/** The notes of `item` in `term`, the most important first; a card shows the first one or two. `issues`: the plan's. */
export function itemNotes(item: Item, term: string, info: Info, issues: Issue[], s: S, locale: Locale): ItemNote[] {
  const terms = itemTerms(item, info);
  const part = terms.indexOf(term);
  const notes: ItemNote[] = [];
  const mine = issues.filter((i) => (i.item_id === item.item_id || i.related.includes(item.item_id)) && (!i.term || i.term === term || (part === 0 && !terms.includes(i.term))));
  const found = mine.flatMap((i) => {
    const text = issueNote(i, item, term, s, locale);
    return text && i.severity !== "info" ? [{ kind: i.severity === "error" ? ("problem" as const) : ("warning" as const), text }] : [];
  });
  const worst = found.find((n) => n.kind === "problem") ?? found[0];
  if (worst) notes.push(worst);
  if (item.status === "passed") notes.push({ kind: "passed", text: item.grade != null ? `${s.passed}, ${gradeText(item.grade)}` : s.passed });
  if (item.status === "failed") notes.push({ kind: "failed", text: item.grade != null ? `${s.failed}, ${gradeText(item.grade)}` : s.failed });
  if (item.status === "enrolled") notes.push({ kind: "now", text: s.takingNow });
  if (part > 0) notes.push({ kind: "on", text: fill(s.note_started, { term: termIn(terms[0], locale) }) });
  else if (terms.length > 1) notes.push({ kind: "on", text: fill(s.note_goesOn, { term: termIn(terms[1], locale) }) });
  if (isMain(term) && info[item.code] && !seasonSlots(info[item.code], term).length && item.status === "planned" && !worst) notes.push({ kind: "noTime", text: s.note_noTime });
  return notes;
}
