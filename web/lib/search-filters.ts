// The filter column and the chips of /search (SRCH-02, SRCH-03, SRCH-05, SRCH-07): which choices there are, which are on,
// and what a chip takes away. Plain data and pure functions (no framework imports), used on the server and in the
// browser; tested in tests/search-filters.test.mjs.
import type { FilterWords } from "./i18n";
import { ects, fill, fixed, percent, slotCell, slotTime } from "./format.ts";
import { FILTERS, type FilterKey, type NumberKey, NUMBERS, type SearchState, SORTS, type SortKey } from "./search-params.ts";

/** One choice. It can stand for several values: "July and August", "01 and 02 Compute". `count`: how many courses it leaves. */
export type Option = { values: string[]; label: string; count: number | null };
/** One list of choices. `find`: a long list, with a search field over it. */
export type Group = { key: FilterKey; title: string; options: Option[]; more: boolean; find?: { label: string; all: string } };

/** What the chips and the sliders say besides the choices' own names. */
export type Speech = {
  words: FilterWords;
  tag: string;
  days: readonly string[];
  /** The words inside a sentence: "autumn". */
  periods: Record<string, string>;
  weekdays: Record<string, string>;
  /** The top of "Light" and of "Normal" workload, from get_dataset_info's `metric_limits`. */
  light: number;
  normal: number;
  /** The teacher's name, when the course data confirms it. */
  teacher: string | null;
};

/** How much of a choice is on. */
export function chosen(state: SearchState, key: FilterKey, option: Pick<Option, "values">): "all" | "some" | "none" {
  const n = option.values.filter((v) => state[key]?.includes(v)).length;
  return n === 0 ? "none" : n === option.values.length ? "all" : "some";
}

/** The state with a change: a key → its new values, none removes it. A filter that is new goes last, so the chips stand in the order they were chosen. */
export function changed(state: SearchState, change: SearchState): SearchState {
  const next = { ...state };
  for (const [key, values] of Object.entries(change)) {
    if (values.length) next[key] = values;
    else delete next[key];
  }
  delete next.cursor;
  return next;
}

/** Turns a choice on or off. */
export function toggled(state: SearchState, key: FilterKey, option: Pick<Option, "values">): SearchState {
  const rest = (state[key] ?? []).filter((v) => !option.values.includes(v));
  return changed(state, { [key]: chosen(state, key, option) === "all" ? rest : [...rest, ...option.values] });
}

/** The five days and three times of the week, with the slot codes of autumn and spring; `null` where DTU has no teaching. */
export const WEEK: ({ day: number; half: number; values: string[] } | null)[][] = [0, 1, 2].map((half) =>
  [0, 1, 2, 3, 4].map((day) => {
    const values = ["E", "F"].flatMap((s) => ["1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B", "5A", "5B", "7"].map((b) => s + b)).filter((code) => {
      const c = slotCell(code);
      return c?.day === day && c.half === half;
    });
    return values.length ? { day, half, values } : null;
  }),
);

const number = (state: SearchState, key: NumberKey): number | null => (state[key] ? Number(state[key][0]) : null);

/** The words for a number filter, or null when it is open: "7 to 10", "4 or more", "Up to 10 ECTS". */
export function rangeText(min: number | null, max: number | null, w: FilterWords, show: (n: number) => string): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return min === max ? show(min) : fill(w.fromTo, { min: show(min), max: show(max) });
  return min !== null ? fill(w.orMore, { n: show(min) }) : fill(w.upTo, { n: show(max!) });
}

/** The number filters as they stand in the column. */
export const SLIDERS = [
  { id: "workload", handles: "at-most", max: "workload_max", step: 0.1, more: false },
  { id: "grade", handles: "two", min: "avg_grade_min", max: "avg_grade_max", step: 0.5, more: false },
  { id: "pass", handles: "at-least", min: "pass_pct_min", step: 5, more: false },
  { id: "rating", handles: "at-least", min: "rating_min", step: 0.5, more: true },
  { id: "ects", handles: "two", min: "ects_min", max: "ects_max", step: 2.5, more: true },
] as const satisfies readonly { id: string; handles: string; min?: NumberKey; max?: NumberKey; step: number; more: boolean }[];
export type Slider = (typeof SLIDERS)[number];

const minKey = (s: Slider): NumberKey | null => ("min" in s ? s.min : null);
const maxKey = (s: Slider): NumberKey | null => ("max" in s ? s.max : null);
/** The keys a slider sets. */
export const sliderKeys = (s: Slider): NumberKey[] => [minKey(s), maxKey(s)].filter((k) => k !== null);
export const sliderScale = (s: Slider) => ({ min: NUMBERS[sliderKeys(s)[0]].min, max: NUMBERS[sliderKeys(s)[0]].max });
export const sliderValue = (s: Slider, state: SearchState) => {
  const [lo, hi] = [minKey(s), maxKey(s)];
  return { min: lo && number(state, lo), max: hi && number(state, hi) };
};
export function sliderChange(s: Slider, value: { min: number | null; max: number | null }): SearchState {
  const [lo, hi] = [minKey(s), maxKey(s)];
  return { ...(lo && { [lo]: value.min === null ? [] : [String(value.min)] }), ...(hi && { [hi]: value.max === null ? [] : [String(value.max)] }) };
}

/** One number of a slider in words: "4.5", "80%", "Light". */
export function stepText(s: Slider, n: number, speech: Speech): string {
  const { tag, words } = speech;
  if (s.id === "workload") return n <= speech.light ? words.light : n <= speech.normal ? words.lightToNormal : n >= 5 ? words.any : fixed(n, 1, tag)!;
  if (s.id === "pass") return percent(n, tag)!;
  return ects(n, tag)!.replace("-", "−");
}

/**
 * Where a slider stops: every step, but steps with the same words are one, at its top. "Light" is one stop with all the
 * light courses, not one for each number under it.
 */
export function sliderStops(s: Slider, speech: Speech): number[] {
  const { min, max } = sliderScale(s);
  const steps = Array.from({ length: Math.round((max - min) / s.step) + 1 }, (_, i) => Number((min + i * s.step).toFixed(1)));
  return steps.filter((n, i) => i === steps.length - 1 || stepText(s, n, speech) !== stepText(s, steps[i + 1], speech));
}

/** The place of a value among the stops; one between two of them (from a link or a sentence) stands at the upper one. Open is the last. */
export const stopOf = (stops: readonly number[], value: number | null): number => {
  const at = value === null ? -1 : stops.findIndex((n) => n >= value);
  return at < 0 ? stops.length - 1 : at;
};

/** What a slider says beside its name: "Light", "7 to 10", "Any". */
export function sliderText(s: Slider, value: { min: number | null; max: number | null }, speech: Speech): string {
  if (s.id === "workload") {
    if (value.max === null) return speech.words.any;
    return value.max <= speech.normal ? stepText(s, value.max, speech) : fill(speech.words.upTo, { n: stepText(s, value.max, speech) });
  }
  return rangeText(value.min, value.max, speech.words, (n) => stepText(s, n, speech)) ?? speech.words.any;
}

function sliderChip(s: Slider, value: { min: number | null; max: number | null }, speech: Speech): string {
  const { words } = speech;
  if (s.id === "workload" && value.max !== null && value.max <= speech.light) return words.lightWorkload;
  if (s.id === "workload" && value.max !== null && value.max <= speech.normal) return words.lightToNormalWorkload;
  const text = sliderText(s, value, speech);
  return fill(words.sliderChips[s.id], { range: text[0].toLowerCase() + text.slice(1) }).replace(/^./, (c) => c.toUpperCase());
}

/** A chosen filter. `off` is the change that takes it away. */
export type Chosen = { id: string; label: string; off: SearchState };

/** The chosen filters as chips, in the order they were chosen (SRCH-07). `like` and `not` are not filters: `basketChips`. */
export function chipsOf(state: SearchState, groups: readonly Group[], speech: Speech): Chosen[] {
  const { words } = speech;
  const chips: Chosen[] = [];
  const done = new Set<string>();
  for (const [key, values] of Object.entries(state)) {
    const drop = (gone: readonly string[]) => ({ [key]: values.filter((v) => !gone.includes(v)) });
    if (key === "teacher") chips.push({ id: key, label: speech.teacher ? fill(words.taughtBy, { name: speech.teacher }) : words.oneTeacher, off: { teacher: [], tname: [] } });
    else if (key in NUMBERS) {
      const s = SLIDERS.find((x) => sliderKeys(x).includes(key as NumberKey))!;
      if (done.has(s.id)) continue; // both ends are one chip
      done.add(s.id);
      chips.push({ id: s.id, label: sliderChip(s, sliderValue(s, state), speech), off: Object.fromEntries(sliderKeys(s).map((k) => [k, []])) });
    } else if (key === "slot" || key === "xslot") {
      const say = (text: string) => (key === "slot" ? text : fill(words.not, { what: text }));
      const left = new Set(values);
      for (const v of values) {
        if (!left.has(v)) continue;
        const both = WEEK.flat().find((c) => c?.values.includes(v))?.values.filter((x) => left.has(x)) ?? [v];
        both.forEach((x) => left.delete(x));
        const time = slotTime(v, speech.days) ?? v;
        const season = speech.periods[v[0] === "E" ? "autumn" : "spring"];
        chips.push({ id: `${key}-${v}`, label: say(both.length > 1 ? time : fill(words.timeIn, { time, season })), off: drop(both) });
      }
    } else if (key === "xday") for (const v of values) chips.push({ id: `${key}-${v}`, label: fill(words.notOn, { day: speech.weekdays[v] ?? v }), off: drop([v]) });
    else if (key in FILTERS) {
      const options = groups.find((g) => g.key === key)?.options ?? [];
      const left = new Set(values);
      for (const v of values) {
        if (!left.has(v)) continue;
        const o = options.find((x) => x.values.includes(v));
        const whole = o?.values.every((x) => left.has(x));
        const gone = whole ? o!.values : [v];
        gone.forEach((x) => left.delete(x));
        // Half of a joined choice, from an old link: its own name.
        const own = key === "period" ? (speech.periods[v] ?? v).replace(/^./, (c) => c.toUpperCase()) : key === "weeks" ? fill(words.weeks, { n: v }) : v;
        chips.push({ id: `${key}-${v}`, label: whole ? o!.label : own, off: drop(gone) });
      }
    }
  }
  return chips;
}

/** The change that takes every filter away and keeps the words, the order and the list of courses. */
export function clearChange(state: SearchState): SearchState {
  return Object.fromEntries(Object.keys(state).filter((k) => k in FILTERS || k in NUMBERS || k === "teacher" || k === "tname").map((k) => [k, []]));
}

/** Whether a filter behind "More filters" is in use: then they are open. */
export function moreInUse(state: SearchState, groups: readonly Group[]): boolean {
  return groups.some((g) => g.more && state[g.key]) || SLIDERS.some((s) => s.more && sliderKeys(s).some((k) => state[k]));
}

/** The name of an order, also turned around: "Best rated", "Lowest rated". */
export const sortName = (key: SortKey | "saved", reversed: boolean, names: Record<string, readonly string[]>): string =>
  names[key][reversed && (key === "saved" || SORTS[key]) ? 1 : 0];

export type WayOut = { label: string; off: SearchState; total: number };

/**
 * SRCH-05: ways out when the filters leave nothing. Every way takes something away and gives at least one course: at
 * most three, the fewest changes first, then the most kept (the fewest courses). `count` asks the server.
 */
export async function waysOut(chips: readonly Chosen[], count: (off: SearchState) => Promise<number>, words: FilterWords): Promise<WayOut[]> {
  const merge = (list: readonly Chosen[], state: SearchState = {}): SearchState => {
    // Two chips of one key (Spring and Autumn): what stays is what both leave.
    for (const c of list) for (const [k, v] of Object.entries(c.off)) state[k] = state[k] ? state[k].filter((x) => v.includes(x)) : v;
    return state;
  };
  const alone = new Map<Chosen, number>();
  const ask = async (list: Chosen[][]) => {
    const found = await Promise.all(
      list.map(async (some) => {
        const off = merge(some);
        const label =
          some.length === chips.length && some.length > 1
            ? some.length === 2
              ? words.withoutBoth
              : words.withoutAll
            : some.length === 1
              ? fill(words.without, { what: some[0].label })
              : fill(words.withoutTwo, { a: some[0].label, b: some[1].label });
        const total = await count(off);
        if (some.length === 1) alone.set(some[0], total);
        // Taking a second one away has to give more courses than the first alone.
        else if (some.some((c) => total <= (alone.get(c) ?? 0))) return { label, off, total: 0 };
        return { label, off, total };
      }),
    );
    return found.filter((w) => w.total > 0).sort((a, b) => a.total - b.total);
  };
  const few = chips.slice(0, 6); // a link with more filters than that is asked for the first ones and for all
  const ways = await ask(few.map((c) => [c]));
  if (ways.length < 3 && few.length > 1) ways.push(...(await ask(few.flatMap((a, i) => few.slice(i + 1).map((b) => [a, b])))));
  if (ways.length === 0 && chips.length > 2) ways.push(...(await ask([[...chips]])));
  return ways.slice(0, 3);
}
