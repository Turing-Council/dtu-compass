// The order of /saved (SRCH-06): the names, the address and the sorting. The list is the student's own, so it is sorted
// here, with the server's rule for equal and missing values (search_courses): courses with no value come last, equal
// values go by students per term, then course code. Pure (no framework imports), tested in tests/saved-sort.test.mjs.

export const SAVED_SORTS = ["saved", "students_per_term", "avg_grade", "fail_pct", "rating", "workload", "best_value", "ects", "title", "code"] as const;
export type SavedSort = (typeof SAVED_SORTS)[number];
export type SavedOrder = { sort: SavedSort; reversed: boolean };

/** The first press of each sort runs this way. */
const FIRST: Record<Exclude<SavedSort, "saved">, "asc" | "desc"> = {
  students_per_term: "desc",
  avg_grade: "desc",
  fail_pct: "asc",
  rating: "desc",
  workload: "asc",
  best_value: "desc",
  ects: "asc",
  title: "asc",
  code: "asc",
};

/** "Best value" only reads one way; every other order can be turned round. */
export const canReverse = (sort: SavedSort): boolean => sort !== "best_value";

/** The order in the address (`?sort=avg_grade&order=asc`); anything unknown is "Last saved". */
export function readSort(params: { get(name: string): string | null }): SavedOrder {
  const sort = SAVED_SORTS.find((s) => s === params.get("sort")) ?? "saved";
  const first = sort === "saved" ? "desc" : FIRST[sort];
  const order = params.get("order");
  return { sort, reversed: canReverse(sort) && (order === "asc" || order === "desc") && order !== first };
}

/** The query for an order: "" for "Last saved", which needs no words in the address. */
export function sortQuery({ sort, reversed }: SavedOrder): string {
  const q = new URLSearchParams();
  if (sort !== "saved") q.set("sort", sort);
  if (reversed && canReverse(sort)) q.set("order", (sort === "saved" ? "desc" : FIRST[sort]) === "asc" ? "desc" : "asc");
  return q.size ? `?${q}` : "";
}

export type SortKeys = {
  code: string;
  title: string;
  students_per_term: number | null;
  avg_grade: number | null;
  fail_pct: number | null;
  rating: number | null;
  workload: number | null;
  best_value: number | null;
  ects: number | null;
};

/** `items` come in the order they were saved, last saved first. */
export function sortSaved<T extends SortKeys>(items: readonly T[], { sort, reversed }: SavedOrder, locale = "en"): T[] {
  if (sort === "saved") return reversed ? [...items].reverse() : [...items];
  const asc = (FIRST[sort] === "asc") !== (reversed && canReverse(sort));
  const collator = new Intl.Collator(locale, { numeric: false, sensitivity: "base" });
  const byCode = (a: T, b: T) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  return [...items].sort((a, b) => {
    if (sort === "code") return asc ? byCode(a, b) : byCode(b, a);
    const x = a[sort];
    const y = b[sort];
    if (x !== y) {
      if (x === null) return 1;
      if (y === null) return -1;
      const d = sort === "title" ? collator.compare(x as string, y as string) : (x as number) - (y as number);
      if (d) return asc ? d : -d;
    }
    return (b.students_per_term ?? -1) - (a.students_per_term ?? -1) || byCode(a, b);
  });
}
