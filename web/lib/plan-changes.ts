// Every change the student can make to a plan (PLAN-02, PLAN-10): the edit itself, the label its version gets in the
// history and what the live region says. One change is one undo step. Pure: no framework.
import { fill, gradeText, type S } from "./plan-text.ts";
import { teachingOver, termStarted } from "./plan-view.ts";
import { applyOps, type Item, newItemId, type Plan, type Status, type Version } from "./plan.ts";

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

const taken = (i: Item) => i.status === "passed" || i.status === "failed";

/** The course as it was last taken in a version of this plan (`versions`, up to the one shown), also when it was taken out and added again. */
function takenBefore(item: Item, versions: Pick<Version, "plan">[]): Item | undefined {
  const others = new Set(versions.at(-1)?.plan.items.map((i) => i.item_id).filter((id) => id !== item.item_id)); // another attempt that is still in the plan
  for (const { plan } of [...versions].reverse()) {
    const was = plan.items.find((i) => i.code === item.code && !others.has(i.item_id) && taken(i));
    if (was) return was;
  }
}

/**
 * "Move to", a drop on a semester, a fix. Status and grade change only as far as they have to (`movedStatus`), and `said`
 * tells it. Back in a term that is over, a course that had a result in one of the `versions` gets exactly that one.
 */
export function moveChange(s: S, tn: Tn, item: Item, to: string, { inside = tn, now = new Date(), versions = [] }: { inside?: Tn; now?: Date; versions?: Pick<Version, "plan">[] } = {}): Change {
  const result = (i: Item): Pick<Item, "status" | "grade"> => {
    const status = movedStatus(i.status, to, now);
    const was = !taken(i) && taken({ ...i, status }) ? takenBefore(i, versions) : undefined;
    return was ? { status: was.status, grade: was.grade } : { status, grade: i.grade };
  };
  const { status, grade } = result(item);
  const named = `“${s[taken(item) ? item.status : status]}”`;
  const more =
    status === item.status ? null
    : status === "planned" ? (item.grade != null ? fill(s.movedGrade, { grade: gradeText(item.grade) }) : taken(item) ? fill(s.movedNot, { status: named }) : s.movedAgain)
    : !takenBefore(item, versions) ? s.movedPassed
    : fill(grade != null ? s.movedBackGrade : s.movedBack, { status: named, grade: grade != null ? gradeText(grade) : "" });
  const moved = fill(s.moved, { code: item.code, term: inside(to) });
  return {
    edit: (p) => {
      const at = p.items.find((i) => i.item_id === item.item_id);
      return at ? patch(applyOps(p, [{ type: "update", item_id: item.item_id, start_term: to }]), item.item_id, result(at)) : p;
    },
    label: `${item.code} → ${tn(to)}`,
    said: more ? `${moved}. ${more}` : moved,
  };
}

/**
 * The first course (or "thesis") that is not the same in two versions of a plan: where it is in `to`, or where it was when
 * it is `gone`. Null: nothing of them changed.
 */
export function changedItem(from: Plan, to: Plan): { id: string; term: string; gone: boolean } | null {
  const now = to.items.find((b) => !from.items.some((a) => a.item_id === b.item_id && a.start_term === b.start_term && a.status === b.status && (a.grade ?? null) === (b.grade ?? null) && !a.suggested === !b.suggested));
  if (now) return { id: now.item_id, term: now.start_term, gone: false };
  const lost = from.items.find((a) => !to.items.some((b) => b.item_id === a.item_id));
  if (lost) return { id: lost.item_id, term: lost.start_term, gone: true };
  if (from.thesis?.start_term === to.thesis?.start_term && from.thesis?.ects === to.thesis?.ects) return null;
  return { id: "thesis", term: (to.thesis ?? from.thesis)!.start_term, gone: !to.thesis };
}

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
