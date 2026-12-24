// Every change the student can make to a plan (PLAN-02, PLAN-10): the edit itself, the label its version gets in the
// history and what the live region says. One change is one undo step. Pure: no framework.
import type { CourseInfo, Issue } from "../app/(site)/plan/actions.ts";
import { fill, fixText, type S } from "./plan-text.ts";
import type { Info } from "./plan-view.ts";
import { applyOps, type Item, newItemId, type Plan, type Status } from "./plan.ts";
import { intakeName, type Programme } from "./programme.ts";

/** `said`: the announcement, when the change makes one. */
export type Change = { edit: (p: Plan) => Plan; label: string; said?: string };
type Tn = (term: string) => string;

/** Makes a change: one undo step under its history label, and its sentence for the screen reader. */
export function applyChange(change: Change, edit: (fn: Change["edit"], label: string) => void, say: (text: string) => void): void {
  edit(change.edit, change.label);
  if (change.said) say(change.said);
}

/** One item changed; a grade lives only on a passed course, and `suggested` only while it is true. */
export function patch(p: Plan, id: string, change: Partial<Item>): Plan {
  return {
    ...p,
    items: p.items.map((i) => {
      if (i.item_id !== id) return i;
      const next = { ...i, ...change };
      if (next.grade == null || next.status !== "passed") delete next.grade;
      if (!next.suggested) delete next.suggested;
      return next;
    }),
  };
}

export const addCourseChange = (s: S, tn: Tn, code: string, term: string): Change => ({
  edit: (p) => ({ ...p, items: [...p.items, { item_id: newItemId(p), code, start_term: term, status: "planned" }] }),
  label: `+ ${code} · ${tn(term)}`,
  said: fill(s.added, { code, term: tn(term) }),
});

/** "Move to…", a drop on a term and a tap in the phone sheet. */
export const moveChange = (s: S, tn: Tn, item: Item, to: string): Change => ({
  edit: (p) => applyOps(p, [{ type: "update", item_id: item.item_id, start_term: to }]),
  label: `${item.code} → ${tn(to)}`,
  said: fill(s.moved, { code: item.code, term: tn(to) }),
});

export const removeChange = (s: S, item: Item): Change => ({
  edit: (p) => applyOps(p, [{ type: "remove", item_id: item.item_id }]),
  label: `− ${item.code}`,
  said: fill(s.removed, { code: item.code }),
});

export const statusChange = (s: S, item: Item, status: Status): Change => ({ edit: (p) => patch(p, item.item_id, { status }), label: `${item.code}: ${s[status]}` });

export const gradeChange = (s: S, item: Item, grade: number | null): Change => ({ edit: (p) => patch(p, item.item_id, { grade }), label: `${item.code}: ${s.grade}` });

/** "Keep": a suggested course becomes the student's own. */
export const keepChange = (s: S, item: Item): Change => ({ edit: (p) => patch(p, item.item_id, { suggested: false }), label: `${item.code}: ${s.keep}` });

/** An issue's "Apply fix". `plan` is the plan on screen (it names the items); `moved`: the item focus follows. */
export function fixChange(s: S, tn: Tn, plan: Plan, info: Info, issue: Issue): Change & { what: string; moved?: string } {
  const what = fixText(s, tn, (id) => plan.items.find((i) => i.item_id === id)?.code ?? "", issue.fix_ops);
  return {
    edit: (p) => applyOps(p, issue.fix_ops, Object.fromEntries(Object.values(info).map((c: CourseInfo) => [c.code, c.span]))),
    label: what,
    said: fill(s.fixed, { what }),
    what,
    moved: issue.fix_ops.find((o) => o.type === "update")?.item_id ?? undefined,
  };
}

/** A new name, at most 120 characters; null when the field holds nothing new. */
export function renameChange(plan: Plan, title: string): Change | null {
  const next = title.trim().slice(0, 120);
  return next && next !== plan.title ? { edit: (p) => ({ ...p, title: next }), label: `“${next}”` } : null;
}

export const targetChange = (target: number): Change => ({ edit: (p) => ({ ...p, ects_target: target }), label: `ECTS ${target}` });

/** The targets to choose from; an account plan's target is whole ECTS (edit_plan). */
export const targetOptions = (current: number, account: boolean) =>
  [...new Set([20, 22.5, 25, 27.5, 30, 32.5, 35, current])].filter((n) => !account || Number.isInteger(n)).sort((a, b) => a - b);

/** The MSc programme or its intake picked (PLAN-13). `plan`: the plan on screen. */
export function programmeChange(s: S, programmes: Programme[], plan: Plan, v: { programme: string | null; start_term: string }): Change {
  return {
    edit: (p) => ({ ...p, programme: v.programme, start_term: v.start_term }),
    label: v.programme === (plan.programme ?? null) ? intakeName(s, v.start_term) : v.programme ? (programmes.find((x) => x.code === v.programme)?.name ?? v.programme) : s.prog_noProgramme,
  };
}
