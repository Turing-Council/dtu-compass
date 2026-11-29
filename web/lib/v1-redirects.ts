// v1 URL compatibility (02-architecture §12.1). No framework imports: node:test loads this file.
//
// DTU Course Analyzer's `/browse` kept its filters in an inverted query: the key is the value code and the
// value is the category, e.g. `/browse?dk=language&bsc=course_type&Mon 8-12=timetable` (extraction/extract_backend.md §2).
// `browseToSearch` maps that to the readable `/search` format (SRCH-07). Unknown pairs are ignored, as v1 did.

/** Where `/recommender` goes. The recommender page (`/discover`) is not built yet: until it exists this is a
 *  302 to /search, so browsers and crawlers don't cache a permanent redirect to the wrong place. Then: 301 → /discover. */
export const RECOMMENDER_TARGET = { path: "/search", status: 302 } as const;

type Param = [key: string, value: string];

/** Own-property lookup: user-supplied keys such as `constructor` must not reach Object.prototype. */
const own = <T>(table: Record<string, T>, key: string): T | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

/** category → [search key, v1 value code → search value]. */
const SIMPLE: Record<string, [string, Record<string, string>]> = {
  language: ["lang", { dk: "Danish", eng: "English" }],
  course_type: ["level", { bsc: "BSc", msc: "MSc", beng: "BEng", phd: "PhD" }],
  semester_period: ["period", { autumn: "autumn", spring: "spring", jan: "jan", jun: "jun", jul: "jul", aug: "aug" }],
  exam_type: ["exam", { written: "Written", oral: "Oral", reporthandin: "Report" }],
  gradetype: ["scale", { sevenstep: "7-step", passfail: "pass/fail" }],
  campus: ["campus", { lyngby: "Lyngby", ballerup: "Ballerup", elsewhere: "Other" }],
};

// timetable: v1's day and half-day → the DTU block. Autumn (E) and spring (F) blocks share their times.
const TIMETABLE: Record<string, string> = {
  "Mon 8-12": "1A",
  "Mon 13-17": "2A",
  "Tue 8-12": "3A",
  "Tue 13-17": "4A",
  "Wed 8-12": "5A",
  "Wed 13-17": "5B",
  "Thu 8-12": "2B",
  "Thu 13-17": "1B",
  "Fri 8-12": "4B",
  "Fri 13-17": "3B",
  "Tue 18-22": "7",
};
const THREE_WEEK = ["jan", "jun", "jul", "aug"];
const W3: Record<string, string> = { W3january: "jan", W3june: "jun", W3july: "jul", W3august: "aug" };

/**
 * Not mapped, so dropped: `study_lines` (v1 codes such as BSC_CE1 against our slugs such as
 * bsc-data-science-and-management: needs the v1 vocabulary), `aid`, `assignments`, `examiner`,
 * `course_duration` (the /search page has no such filter yet), `offschedule` and the institute `KU`.
 */
function map(code: string, category: string): Param[] {
  const simple = own(SIMPLE, category);
  if (simple) {
    const value = own(simple[1], code);
    return value ? [[simple[0], value]] : [];
  }
  if (category === "timetable") {
    if (code === "3-week") return THREE_WEEK.map((p) => ["period", p]);
    const block = own(TIMETABLE, code);
    return block ? [["slot", `E${block}`], ["slot", `F${block}`]] : [];
  }
  if (category === "time_of_week") {
    if (/^[EF](?:[1-5][AB]|7)$/.test(code)) return [["slot", code]];
    const period = own(W3, code);
    return period ? [["period", period]] : [];
  }
  if (category === "institute") return /^\d{2}$/.test(code) ? [["dept", code]] : [];
  return [];
}

// sort_by → [sort, v1's natural direction]. v1 listed "best first" for numbers, so those are descending.
const SORT: Record<string, [string, "asc" | "desc"]> = {
  id: ["code", "asc"],
  name: ["title", "asc"],
  rating: ["rating", "desc"],
  workload: ["workload", "desc"],
  grade: ["avg_grade", "desc"],
  fail: ["fail_pct", "desc"],
  ects: ["ects", "desc"],
};

/** The `/search?…` URL for a v1 `/browse` query string. Defaults (sort=code, order=asc) stay out of the URL. */
export function browseToSearch(query: URLSearchParams): string {
  const out: Param[] = [];
  const add = (p: Param) => {
    if (!out.some(([k, v]) => k === p[0] && v === p[1])) out.push(p);
  };
  for (const [code, category] of query) for (const p of map(code, category)) add(p);
  const sort = own(SORT, query.get("sort_by") ?? "");
  if (sort) {
    const order = query.has("sort_reverse") ? (sort[1] === "asc" ? "desc" : "asc") : sort[1];
    if (sort[0] !== "code" || order === "desc") add(["sort", sort[0]]);
    if (order === "desc") add(["order", "desc"]);
  }
  const s = new URLSearchParams(out).toString();
  return s ? `/search?${s}` : "/search";
}
