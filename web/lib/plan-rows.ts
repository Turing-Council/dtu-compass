// The rows of "Plan checks" (PLAN-05, UX-04): validate_plan's findings in words, with what can be done about each. The
// server decides what is wrong and which move helps; nothing is checked here (OPS-02). Pure: no framework.
import type { Issue } from "../app/(site)/plan/actions.ts";
import { slotCell, slotTime } from "./format.ts";
import { addCourseChange, type Change, moveChange, removeChange } from "./plan-changes.ts";
import { capital, dayNames, ectsText, fill, type Locale, type S, termIn, termName } from "./plan-text.ts";
import { type Info, teachingOver } from "./plan-view.ts";
import { listText } from "./plan-words.ts";
import { type FixOp, isMain, type Item, ordinal, type Plan, semesterOf, termAt, type Version } from "./plan.ts";
import { intakeOf } from "./programme.ts";

/** `change` edits the plan; the others open something: "Add courses" (`term`), the menus with where to move, a link. */
export type RowAction =
  | { kind: "change"; icon: "move" | "remove" | "add"; label: string; detail?: string; change: Change; item?: string }
  | { kind: "add"; label: string; term: string }
  | { kind: "moveCourse"; label: string; term: string }
  | { kind: "moveThesis"; label: string }
  | { kind: "taken"; label: string; code: string; groups: string[] }
  | { kind: "link"; label: string; href: string };

export type CheckRow = {
  key: string;
  kind: "problem" | "warning" | "tip";
  title: string;
  text: string;
  /** On a phone, where the semester is already named above it. */
  short: { title: string; text: string };
  /** The semester it is about, by its first main term; null for the whole plan. */
  term: string | null;
  actions: RowAction[];
  /** Two or more courses that can't stay together: everything that solves it, and a course to find instead (`term`). */
  fixes?: { title: string; text: string; options: RowAction[]; term: string };
};

/** `versions`: those of the plan up to the one shown, for a move back (lib/plan-changes.ts `moveChange`). */
export type RowContext = { s: S; locale: Locale; plan: Plan; info: Info; terms: string[]; now: Date; versions?: Pick<Version, "plan">[] };

const words = (s: S, key: string) => s[key].split("|");
const KINDS = { error: "problem", warning: "warning", info: "tip" } as const;
const RANK = { problem: 0, warning: 1, tip: 2 };

/** Groups of courses of which one each is enough: "02105 or 02326, and 02110". */
export function groupsText(groups: string[][], s: S, locale: Locale): string {
  const all = groups.map((g) => listText(g, locale, true));
  return groups.length > 1 && groups.some((g) => g.length > 1) ? fill(s.and_, { list: all.slice(0, -1).join(", "), last: all.at(-1)! }) : listText(all, locale);
}

/** "I've taken them" is kept per group of courses, so "02105 or 02326" never says which of them it was. */
export const groupKey = (codes: string[]) => codes.join("|");

/** The server does not know the day: a step into a semester that is over, or before the plan starts, is no way out. */
const usable = (ops: FixOp[], { plan, now }: RowContext) => ops.filter((o) => !o.start_term || (!teachingOver(o.start_term, now) && ordinal(o.start_term) >= ordinal(plan.start_term)));

/** What can be done with one item, as rows and buttons. */
function itemActions({ s, locale, plan, info, terms, now, versions }: RowContext) {
  const tn = (t: string) => termName(t, locale);
  const inside = (t: string) => termIn(t, locale);
  const last = terms.length ? semesterOf(terms.at(-1)!) : Infinity;
  const about = (i: Item) => [info[i.code]?.title, info[i.code]?.ects != null ? `${ectsText(info[i.code].ects!, locale)} ECTS` : null].filter(Boolean).join(", ");
  const act = {
    remove: (i: Item, label = fill(s.f_remove, { code: i.code })): RowAction => ({ kind: "change", icon: "remove", label, detail: about(i) || undefined, change: removeChange(s, i, inside), item: i.item_id }),
    move: (i: Item, to: string): RowAction => ({
      kind: "change",
      icon: "move",
      label: fill(s.f_move, { code: i.code, term: inside(to) }),
      detail: semesterOf(to) > last ? s.f_longer : undefined,
      change: moveChange(s, tn, i, to, { inside, now, versions }),
      item: i.item_id,
    }),
    add: (code: string, term: string): RowAction => ({ kind: "change", icon: "add", label: fill(s.f_add, { code, term: inside(term) }), detail: info[code]?.title ?? undefined, change: addCourseChange(s, tn, code, term, inside, now) }),
  };
  return {
    ...act,
    /** The server's own fix, one button per step. */
    fixes: (ops: FixOp[]): RowAction[] =>
      ops.flatMap((o) => {
        const item = plan.items.find((i) => i.item_id === o.item_id);
        if (o.type === "add" && o.code && o.start_term) return [act.add(o.code, o.start_term)];
        if (!item) return [];
        if (o.type === "remove") return [act.remove(item)];
        return o.start_term ? [act.move(item, o.start_term)] : [];
      }),
  };
}

function issueRow(i: Issue, ctx: RowContext): CheckRow {
  const { s, locale, plan, info, terms } = ctx;
  const act = itemActions(ctx);
  const inside = (t: string) => termIn(t, locale);
  const item = plan.items.find((x) => x.item_id === i.item_id);
  const related = i.related.flatMap((id) => plan.items.find((x) => x.item_id === id) ?? []);
  const code = i.codes[0] ?? item?.code ?? "";
  const name = info[code]?.title || code;
  const term = i.term ?? item?.start_term ?? null;
  const at = term ? inside(term) : "";
  const both = listText(i.codes, locale);
  const ops = usable(i.fix_ops, ctx);
  const fixes = act.fixes(ops);
  const row = (title: string, text: string, actions: RowAction[], short: { title?: string; text?: string } = {}): CheckRow => ({
    key: `${i.code} ${i.item_id ?? ""} ${i.related.join()} ${i.term ?? ""} ${groupKey(i.missing_any_of)}`,
    kind: KINDS[i.severity],
    title,
    text,
    short: { title: short.title ?? title, text: short.text ?? text },
    term: term && intakeOf(term),
    actions,
  });
  /** A clash: the move first when there is one, then taking that course out; all the ways in `fixes`. */
  const clash = (title: string, short: string, text: string, shortText = text, lead = short, why = shortText): CheckRow => {
    const mover = fixes.length ? (plan.items.find((x) => x.item_id === ops[0].item_id) ?? item) : (item ?? related[0]);
    const all = [mover, ...[item, ...related].filter((x) => x !== mover)].flatMap((x) => x ?? []);
    return {
      ...row(title, text, [...fixes, ...(mover ? [act.remove(mover)] : [])], { title: short, text: shortText }),
      fixes: { title: lead, text: fill(s.f_choose, { text: why }), options: [...all.map((x) => act.remove(x)), ...fixes], term: term! },
    };
  };
  const remove = item ? [act.remove(item)] : [];

  switch (i.code) {
    case "schedule_clash": {
      if (i.codes.length > 2) {
        const count = words(s, "nums")[i.codes.length - 2] ?? String(i.codes.length);
        return clash(fill(s.c_joint, { n: count, term: at }), fill(s.c_jointShort, { n: count }), fill(s.c_jointText, { codes: both }));
      }
      if (term && !isMain(term)) {
        const text = fill(s.c_shortText, { codes: both });
        return clash(fill(s.c_short, { term: at }), fill(s.c_short, { term: at }), text);
      }
      const say = (long: boolean) => {
        const time = i.slot && slotTime(i.slot, dayNames(locale, long, long || locale === "da"));
        return time ? fill(s.c_clashText, { codes: both, time }) : fill(s.c_clashNoTime, { codes: both });
      };
      const cell = i.slot ? slotCell(i.slot) : null;
      const lead = cell ? fill(s.takenTwice, { when: capital(`${dayNames(locale, true, true)[cell.day]} ${words(s, "halfNames")[cell.half]}`) }) : s.c_clashShort;
      const move = ops.find((o) => o.type === "update");
      const mover = move && plan.items.find((x) => x.item_id === move.item_id);
      const runs = mover ? (info[mover.code]?.periods ?? []) : [];
      const longer = mover && move.start_term && terms.length > 0 && semesterOf(move.start_term) > semesterOf(terms.at(-1)!) && runs.length === 1;
      const why = longer ? ` ${fill(s.c_onlyLonger, { name: info[mover.code]?.title || mover.code, season: s[`in_${runs[0]}`] })}` : "";
      return clash(fill(s.c_clash, { term: at }), s.c_clashShort, say(true) + why, say(false), lead);
    }
    case "exam_clash":
      return clash(fill(s.c_exam, { term: at }), s.c_examShort, fill(s.c_examText, { codes: both }));
    case "mandatory_prereq_missing": {
      const others = listText(i.missing_any_of, locale, true);
      const later = related[0];
      if (later && item) return row(fill(s.c_needsLater, { code, others }), fill(s.c_needsLaterText, { code, term: at, other: later.code, otherTerm: inside(later.start_term) }), fixes.length ? fixes : remove);
      return row(fill(s.c_needs, { code, others }), fill(s.c_needsText, { name }), fixes.length ? fixes : remove);
    }
    case "point_lock_overlap":
      return row(fill(s.c_overlap, { codes: both }), s.c_overlapText, fixes.length ? fixes : remove);
    case "unknown_course":
      return row(fill(s.c_unknown, { code }), s.c_unknownText, remove);
    case "not_offered":
      return row(fill(s.c_notOffered, { code, term: at }), i.offered_periods.length ? fill(s.c_notOfferedText, { name, seasons: listText(i.offered_periods.map((p) => s[`in_${p}`] ?? p), locale) }) : "", [...fixes, ...(fixes.length ? [] : remove)]);
    case "duplicate_course": {
      const twice = plan.items.filter((x) => x.code === code && x.status !== "failed");
      const out = plan.items.find((x) => x.item_id === i.fix_ops[0]?.item_id) ?? item;
      return row(
        fill(s.c_twice, { code }),
        fill(s.c_twiceText, { terms: listText([...new Set(twice.map((x) => inside(x.start_term)))], locale), name }),
        out ? [act.remove(out, fill(s.f_removeFrom, { term: inside(out.start_term) }))] : [],
      );
    }
    case "beng_not_allowed":
      return row(fill(s.c_beng, { code }), s.c_bengText, remove);
    case "bsc_elective_cap":
      return row(fill(s.c_cap, { code }), fill(s.c_capText, { n: ectsText(i.target ?? 10, locale) }), remove);
    case "thesis_too_early":
      return row(s.c_thesis, fill(s.c_thesisText, { n: ectsText(i.ects ?? 0, locale), max: ectsText(i.target ?? 0, locale) }), [{ kind: "moveThesis", label: s.f_moveThesis }]);
    case "schedule_unknown":
    case "ects_unknown": {
      const link: RowAction[] = /^\w{5}$/.test(code) ? [{ kind: "link", label: s.f_dtu, href: `https://kurser.dtu.dk/course/${code}` }] : [];
      return i.code === "ects_unknown" ? row(fill(s.c_noEcts, { code }), s.c_noEctsText, link) : row(fill(s.c_noTime, { code }), fill(s.c_noTimeText, { name }), link);
    }
    default: // a check this page does not know yet
      return row(code ? fill(s.c_other, { code }) : s.checksTitle, s.c_otherText, [...fixes, ...(fixes.length || i.severity !== "error" ? [] : remove)]);
  }
}

/** Every semester with too few ECTS in one row, every one with too many in another. */
function ectsRows(issues: Issue[], { s, locale, now }: RowContext): CheckRow[] {
  const sorted = issues.filter((i) => i.term && i.ects != null && i.target != null).sort((a, b) => ordinal(a.term!) - ordinal(b.term!));
  return (["few", "many"] as const).flatMap((key) => {
    const mine = sorted.filter((i) => (key === "few" ? i.ects! < i.target! : i.ects! > i.target!));
    if (!mine.length) return [];
    const target = mine[0].target!;
    const title = fill(s[`c_${key}${mine.length === 1 ? "1" : "N"}`], { count: mine.length, n: ectsText(target, locale) });
    const has = mine.map((i) => fill(s.c_has, { term: termIn(intakeOf(i.term!), locale), n: ectsText(i.ects!, locale) }));
    const text = fill(s[`c_${key}Text`], { list: capital(listText(has, locale)), n: ectsText(key === "few" ? target - 5 : target + 5, locale) });
    const open = mine.find((i) => semesterOf(i.term!) >= semesterOf(termAt(now)));
    const term = open && intakeOf(open.term!);
    const action: RowAction[] = !term ? [] : key === "few" ? [{ kind: "add", label: s.f_addCourses, term }] : [{ kind: "moveCourse", label: s.f_moveCourse, term }];
    return [{ key: `ects ${key}`, kind: "warning" as const, title, text, short: { title, text }, term: null, actions: action }];
  });
}

/** The recommended courses before a course, all of them in one row. `taken`: the groups the student has said they took. */
function buildsRows(issues: Issue[], taken: ReadonlySet<string>, { s, locale }: RowContext): CheckRow[] {
  const byItem = new Map<string, Issue[]>();
  for (const i of issues) if (i.missing_any_of.length && !taken.has(groupKey(i.missing_any_of))) byItem.set(i.item_id ?? "", [...(byItem.get(i.item_id ?? "") ?? []), i]);
  return [...byItem].map(([id, mine]) => {
    const groups = mine.map((i) => i.missing_any_of);
    const n = groups.length;
    const code = mine[0].codes[0] ?? "";
    const title = fill(s[n < 4 ? `c_builds${n}` : "c_buildsN"], { code, n });
    const text = fill(n === 1 ? s.c_buildsText1 : s.c_buildsTextN, { codes: groupsText(groups, s, locale) });
    return { key: `builds ${id}`, kind: "tip", title, text, short: { title, text }, term: null, actions: [{ kind: "taken", label: n === 1 ? s.f_taken1 : s.f_takenN, code, groups: groups.map(groupKey) }] };
  });
}

/** All rows, the problems first, then the warnings, then the tips; within a kind in the order of the semesters. */
export function planRows(issues: Issue[], taken: ReadonlySet<string>, ctx: RowContext): CheckRow[] {
  const builds = issues.filter((i) => i.code === "recommended_prereq_missing");
  const ects = issues.filter((i) => i.code === "ects_off_target");
  const rest = issues.filter((i) => !builds.includes(i) && !ects.includes(i));
  const rows = [...rest.map((i) => issueRow(i, ctx)), ...ectsRows(ects, ctx), ...buildsRows(builds, taken, ctx)];
  // The same finding twice would have the same key. Not its place among the rows: that changes when another one goes.
  const seen = new Map<string, number>();
  for (const r of rows) {
    const n = seen.get(r.key) ?? 0;
    seen.set(r.key, n + 1);
    if (n) r.key += ` ${n}`;
  }
  const when = (r: CheckRow) => (r.term ? ordinal(r.term) : Infinity);
  return rows.map((r, n) => [r, n] as const).sort(([a, x], [b, y]) => RANK[a.kind] - RANK[b.kind] || (when(a) === when(b) ? x - y : when(a) - when(b))).map(([r]) => r);
}

/** The courses of a semester, for "Move a course". */
export const movable = (plan: Plan, term: string) => plan.items.filter((i) => semesterOf(i.start_term) === semesterOf(term) && i.status !== "failed");
