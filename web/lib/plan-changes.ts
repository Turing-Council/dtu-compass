// Every change the student can make to a plan (PLAN-02, PLAN-10): the edit itself, the label its version gets in the
// history and what the live region says. One change is one undo step. Pure: no framework.
import { fill, type S } from "./plan-text.ts";
import { teachingOver, termStarted } from "./plan-view.ts";
import { applyOps, type Item, newItemId, type Plan, type Status } from "./plan.ts";

/** `said`: the announcement, when the change makes one. */
export type Change = { edit: (p: Plan) => Plan; label: string; said?: string };
type Tn = (term: string) => string;

/** Whether a grade is one you pass with: a passed course has 02 or more, a failed one 00 or less. */
export const passes = (grade: number) => grade >= 2;

/** One item changed; a grade stays only while it fits the status, and `suggested` only while it is true. */
export function patch(p: Plan, id: string, change: Partial<Item>): Plan {
  return {
    ...p,
    items: p.items.map((i) => {
      if (i.item_id !== id) return i;
      const next = { ...i, ...change };
      if (next.grade == null || next.status !== (passes(next.grade) ? "passed" : "failed")) delete next.grade;
      if (!next.suggested) delete next.suggested;
      return next;
    }),
  };
}

// `tn` names a term in a label (the history reads it back); `inside` names it in the sentence that is shown and said.

export const addCourseChange = (s: S, tn: Tn, code: string, term: string, inside: Tn = tn, now = new Date()): Change => ({
  edit: (p) => ({ ...p, items: [...p.items, { item_id: newItemId(p), code, start_term: term, status: movedStatus("planned", term, now) }] }),
  label: `+ ${code} · ${tn(term)}`,
  said: fill(s.added, { code, term: inside(term) }),
});

/** What a course is after a move: in a term that is over it was taken, in one that has not begun it can only be planned. */
export function movedStatus(status: Status, to: string, now: Date): Status {
  if (teachingOver(to, now)) return status === "failed" ? "failed" : "passed";
  return termStarted(to, now) ? status : "planned";
}

/** "Move to", a drop on a semester. The status goes with it when it can't stay (`movedStatus`). */
export const moveChange = (s: S, tn: Tn, item: Item, to: string, { inside = tn, now = new Date() }: { inside?: Tn; now?: Date } = {}): Change => ({
  edit: (p) => {
    const at = p.items.find((i) => i.item_id === item.item_id);
    return at ? patch(applyOps(p, [{ type: "update", item_id: item.item_id, start_term: to }]), item.item_id, { status: movedStatus(at.status, to, now) }) : p;
  },
  label: `${item.code} → ${tn(to)}`,
  said: fill(s.moved, { code: item.code, term: inside(to) }),
});

export const removeChange = (s: S, item: Item, inside: Tn): Change => ({
  edit: (p) => applyOps(p, [{ type: "remove", item_id: item.item_id }]),
  label: `− ${item.code}`,
  said: fill(s.removed, { code: item.code, term: inside(item.start_term) }),
});

export const statusChange = (s: S, item: Item, status: Status): Change => ({ edit: (p) => patch(p, item.item_id, { status }), label: `${item.code}: ${s[status]}` });

/** A grade says how it went too: 02 and up passed, 00 and -3 failed. Without one the status stays. */
export const gradeChange = (s: S, item: Item, grade: number | null): Change => ({
  edit: (p) => patch(p, item.item_id, grade === null ? { grade } : { grade, status: passes(grade) ? "passed" : "failed" }),
  label: `${item.code}: ${s.m_grade}`,
});

/** "Add this suggestion": a suggested course becomes the student's own. */
export const keepChange = (s: S, item: Item): Change => ({ edit: (p) => patch(p, item.item_id, { suggested: false }), label: `${item.code}: ${s.keep}` });

/** The thesis in another semester. */
export const moveThesisChange = (s: S, tn: Tn, to: string, inside: Tn = tn): Change => ({
  edit: (p) => (p.thesis ? { ...p, thesis: { ...p.thesis, start_term: to } } : p),
  label: `${s.part_thesis} → ${tn(to)}`,
  said: fill(s.moved, { code: s.part_thesis, term: inside(to) }),
});

export const removeThesisChange = (s: S, from: string, inside: Tn): Change => ({
  edit: (p) => ({ ...p, thesis: null }),
  label: `− ${s.part_thesis}`,
  said: fill(s.removed, { code: s.part_thesis, term: inside(from) }),
});

/** The targets to choose from; an account plan's target is whole ECTS (edit_plan). */
export const targetOptions = (current: number, account: boolean) =>
  [...new Set([20, 22.5, 25, 27.5, 30, 32.5, 35, current])].filter((n) => !account || Number.isInteger(n)).sort((a, b) => a - b);
