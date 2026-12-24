// The four quick filters over a list of courses: term, level, day and time, workload. What a choice is in the address and
// in words. Pure: no framework imports, tested in tests/filter-menus.test.mjs.
import { fixed, slotsAt } from "./format.ts";
import { wordStops } from "./range.ts";
import type { SearchState } from "./search-params.ts";

/** The rows of the Term menu, and the periods behind each. */
export const TERMS: Record<string, readonly string[]> = { autumn: ["autumn"], spring: ["spring"], jan: ["jan"], jun: ["jun"], summer: ["jul", "aug"] };
export const LEVELS = ["BSc", "MSc", "BEng", "PhD"] as const;
export const WORKLOAD = { min: 1, max: 5, step: 0.1 };

/** What is chosen. `times` are places in the week ("1-1": Tuesday afternoon); `workload` the most work, or null for any. */
export type Choice = { terms: string[]; levels: string[]; times: string[]; workload: number | null };
export const NOTHING: Choice = { terms: [], levels: [], times: [], workload: null };

export const toggle = (list: readonly string[], value: string): string[] => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
export const isTime = (day: number, half: number) => slotsAt(day, half).length > 0;

/** The choice as /search has it in its address, always in the same order. */
export function choiceState(c: Choice): SearchState {
  const state: SearchState = {};
  const put = (key: string, values: readonly string[]) => values.length && (state[key] = [...values]);
  put("period", Object.keys(TERMS).filter((t) => c.terms.includes(t)).flatMap((t) => TERMS[t]));
  put("level", LEVELS.filter((l) => c.levels.includes(l)));
  put("slot", [...c.times].sort().flatMap((t) => slotsAt(Number(t[0]), Number(t[2]))));
  put("workload_max", c.workload === null ? [] : [String(c.workload)]);
  return state;
}

type Words = { any: string; light: string; upToNormal: string; upTo: string };

/** The most work in words, as on /search: with the limits the cards use, the number above them and where there are no limits. */
export function workloadWords(max: number | null, limits: { low_max: number; high_min: number } | null, s: Words, tag: string): string {
  if (max === null) return s.any;
  if (limits && max < limits.high_min) return max <= limits.low_max ? s.light : s.upToNormal;
  return s.upTo.replace("{n}", fixed(max, 1, tag)!);
}

/** The stops of the workload slider, each with words of its own; the last one is "Any". */
export const workloadStops = (limits: { low_max: number; high_min: number } | null, s: Words, tag: string) => wordStops(WORKLOAD, (n) => workloadWords(n >= WORKLOAD.max ? null : n, limits, s, tag));
