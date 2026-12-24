// What /search asks the API for, shared by the page and its server functions (actions.tsx). Server only.
import { api, ApiError, type CourseHit, type DatasetInfo, type Recommendation, type RecommendIn, type SearchQuery } from "@/lib/api/client";
import { MAX_BASKET, takeFor } from "@/lib/discover";
import { type GradeCounts, sumGrades } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import type { MetricLimits } from "@/lib/levels";
import type { Group, Option, Speech } from "@/lib/search-filters";
import { WEEK } from "@/lib/search-filters";
import { type FilterKey, FILTERS, PAGE_SIZE, type SearchState, toFilter, toQuery } from "@/lib/search-params";

export const SIMILAR_SIZE = 10;

export const search = (state: SearchState, limit = PAGE_SIZE) => api.searchCourses(toQuery(state, limit) as SearchQuery);
/** How many courses a state finds; 0 when the question fails, so it is never offered as a way out. */
export const countCourses = (state: SearchState) =>
  (state.like
    ? api.recommendCourses({ ...basket(state), limit: 1 } as RecommendIn).then((r) => r.total)
    : api.searchCourses({ ...toQuery(state, 1), include: [] } as SearchQuery).then((r) => r.total)
  ).catch(() => 0);

const basket = (state: SearchState) => ({
  basket_codes: (state.like ?? []).slice(0, MAX_BASKET),
  interests_text: state.q?.[0] ?? null,
  filter: toFilter(state) as RecommendIn["filter"],
});

/**
 * The next ten courses like the ones on the list (REC-01, REC-08). Hidden ones ("Not 02477") are asked for on top, so
 * ten are left; the cursor goes on right after the last one shown.
 */
export async function similar(state: SearchState) {
  const hidden = state.not ?? [];
  const ask = (limit: number) => api.recommendCourses({ ...basket(state), limit, cursor: state.cursor?.[0] } as RecommendIn);
  let res = await ask(SIMILAR_SIZE + hidden.length);
  const take = takeFor(res.items.map((c) => c.code), hidden, SIMILAR_SIZE);
  if (take < res.items.length) res = await ask(take); // a hidden course was not among them: a shorter page has the right cursor
  return { ...res, items: res.items.filter((c) => !hidden.includes(c.code)) };
}

export type Found = (CourseHit | Recommendation)[];

/** Students per grade for the small bars on the cards. The cards stand without bars when this fails. */
export async function gradeCounts(codes: string[]): Promise<Map<string, GradeCounts | null>> {
  if (codes.length === 0) return new Map();
  const { courses } = await api.getCourses({ codes, detail: "stats" }).catch(() => ({ courses: [] }));
  return new Map(courses.map((c) => [c.code, sumGrades((c.stats?.history ?? []).map((h) => h.grade_counts as GradeCounts | null))]));
}

/** A course with the most students each term: a way on when the words find nothing. */
export const popular = () => search({}, 4).then((r) => r.items, () => []);

/** The first word that finds something on its own, when all of them together find nothing. */
export async function firstWord(words: string): Promise<string | null> {
  const single = [...new Set(words.split(/[\s,.;:!?]+/).filter((w) => w.length > 2))].filter((w) => w !== words).slice(0, 4);
  const totals = await Promise.all(single.map((w) => countCourses({ q: [w] })));
  return single[totals.findIndex((n) => n > 0)] ?? null;
}

/** Codes the recommender left out, and why: we do not know them, or they have no description to compare. */
export async function leftOut(codes: string[]): Promise<{ code: string; unknown: boolean }[]> {
  const known = await api.getCourses({ codes, detail: "summary" }).then(
    (r) => r.courses.map((c) => c.code),
    (e: unknown) => (e instanceof ApiError && e.status === 404 ? [] : codes),
  );
  return codes.map((code) => ({ code, unknown: !known.includes(code) }));
}

/** The `tname` of the address if one of the results is taught by that person under that name, else null: no spoofed "Taught by …". */
export async function confirmTeacher(state: SearchState, items: CourseHit[]): Promise<string | null> {
  const [id, name] = [state.teacher?.[0], state.tname?.[0]];
  if (!id || !name || items.length === 0) return null;
  try {
    const { courses } = await api.getCourses({ codes: [items[0].code], detail: "full" });
    return courses[0]?.teachers?.some((t) => t.person_id === id && t.name === name) ? name : null;
  } catch {
    return null;
  }
}

/** The choices of the filter column, from what the catalogue has (SRCH-02). `counts`: the API's facet counts, for Level. */
export function filterGroups(info: DatasetInfo, { t, label }: I18n, counts?: Record<string, Record<string, number>> | null): Group[] {
  const f = t.find;
  const known = (key: FilterKey, v: string) => counts?.[FILTERS[key].api]?.[v] ?? 0;
  const plain = (values: string[]): Option[] => values.map((v) => ({ values: [v], label: f.options[v] ?? label(v), count: null }));
  /** The catalogue's values in our order; what we do not know yet comes last. */
  const inOrder = (values: string[], order: string[]) => [...order.filter((v) => values.includes(v)), ...values.filter((v) => !order.includes(v))];

  // Departments with one name are one choice: Compute has the numbers 01 and 02.
  const depts = new Map<string, string[]>();
  for (const d of info.departments) {
    const name = f.depts[d.code] ?? (d.name ?? "").replace(/^(Department of|National Institute of|National) /i, "");
    depts.set(name, [...(depts.get(name) ?? []), d.code]);
  }
  const longer = info.durations_weeks.filter((w) => w > 13).map(String);
  const groups: Group[] = [
    {
      key: "period",
      title: f.groups.period,
      more: false,
      options: [["autumn"], ["spring"], ["jan"], ["jun"], ["jul", "aug"]].map((values) => ({ values, label: f.periods[(values.length > 1 ? "summer" : values[0]) as keyof typeof f.periods], count: null })),
    },
    {
      key: "level",
      title: f.groups.level,
      more: false,
      options: inOrder(info.levels, ["BSc", "MSc", "BEng", "PhD"]).map((v) => ({ values: [v], label: f.levels[v] ?? v, count: counts ? known("level", v) : null })),
    },
    { key: "exam", title: f.groups.exam, more: false, options: plain(inOrder(info.exam_forms, ["Written", "Oral", "Report"])) },
    { key: "aids", title: f.groups.aids, more: true, options: plain(inOrder(info.aids, ["All aid", "Written works of reference", "No aid"])) },
    { key: "examiner", title: f.groups.examiner, more: true, options: plain(inOrder(info.examiners, ["Internal", "External"])) },
    { key: "scale", title: f.groups.scale, more: true, options: plain(inOrder(info.grading_scales, ["7-step", "pass/fail"])) },
    { key: "lang", title: f.groups.lang, more: true, options: plain(inOrder(info.languages, ["English", "Danish"])) },
    {
      key: "weeks",
      title: f.groups.weeks,
      more: true,
      options: [
        ...info.durations_weeks.filter((w) => w <= 13).map((w) => ({ values: [String(w)], label: f.speech.weeks.replace("{n}", String(w)), count: null })),
        ...(longer.length ? [{ values: longer, label: f.longer, count: null }] : []),
      ],
    },
    {
      key: "line",
      title: f.groups.line,
      more: true,
      find: { label: f.findLine, all: f.showAll },
      // Most students look for their MSc line: those first, then by name.
      options: [...info.study_lines]
        .sort((a, b) => Number(b.level === "MSc") - Number(a.level === "MSc") || (a.level ?? "").localeCompare(b.level ?? "") || a.name.localeCompare(b.name))
        .map((l) => ({ values: [l.code], label: !l.level || l.name.startsWith(l.level) ? l.name : `${l.level} ${l.name}`, count: null })),
    },
    {
      key: "dept",
      title: f.groups.dept,
      more: true,
      find: { label: f.findDept, all: f.showAll },
      options: [...depts].map(([name, codes]) => ({
        values: codes,
        label: codes.length === 2 ? f.twoDepts.replace("{a}", codes[0]).replace("{b}", codes[1]).replace("{name}", name) : `${codes.join(", ")} ${name}`,
        count: null,
      })),
    },
    { key: "campus", title: f.groups.campus, more: true, options: plain(inOrder(info.campuses, ["Lyngby", "Ballerup", "Other"])) },
  ];
  return groups.filter((g) => g.options.length > 0);
}

export function speechOf({ t, tag, parts }: I18n, limits: readonly MetricLimits[], teacher: string | null): Speech {
  const workload = limits.find((l) => l.metric === "workload");
  // "Normal" ends one step below "Heavy". Without limits from the server no value has a word.
  return { words: t.find.speech, tag, days: parts.days, periods: parts.periodsIn, weekdays: t.weekdays, light: workload?.low_max ?? 0, normal: workload ? Number((workload.high_min - 0.1).toFixed(1)) : 0, teacher };
}

/** The slots the catalogue has: a time of the week without any can't be chosen. */
export const openTimes = (info: DatasetInfo): boolean[][] => WEEK.map((row) => row.map((c) => !!c?.values.some((v) => info.slots.includes(v))));
