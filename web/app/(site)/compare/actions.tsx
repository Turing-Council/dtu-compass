"use server";

// "From your saved courses" on an empty comparison: the browser has the codes, the rows are drawn here (no dictionary
// and no number rule in the browser; AGT-13: the same registry tools as every page). The codes are input.
import type { ReactNode } from "react";
import { CourseRow } from "@/components/course-row";
import { allowed } from "@/lib/action-limit";
import { api, getLimits, getThresholds } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { RowAdd } from "./row-add";

const CODE = /^[A-Z0-9]{1,10}$/;
/** As many as stand on the page; the rest is behind "See all". */
const ROWS = 4;

/** The rows of the first saved courses the server still knows. Null: over the limit, or the API failed. */
export async function savedRows(input: unknown): Promise<ReactNode | null> {
  // A few more than are shown: a code the server no longer has gives up its place.
  const codes = Array.isArray(input) ? input.filter((c): c is string => typeof c === "string" && CODE.test(c)).slice(0, 3 * ROWS) : [];
  if (codes.length === 0) return [];
  if (!(await allowed(1))) return null;
  try {
    const [res, thresholds, limits, { parts, t }] = await Promise.all([api.searchCourses({ within_codes: codes, include_discontinued: true, sort: "code", limit: 50 }), getThresholds(), getLimits(), getI18n()]);
    const found = new Map(res.items.map((c) => [c.code, c]));
    return codes
      .flatMap((code) => found.get(code) ?? [])
      .slice(0, ROWS)
      .map((c) => <CourseRow key={c.code} c={c} limits={limits} minStudents={thresholds.minShareN} labels={parts} add={<RowAdd code={c.code} word={t.compare.addShort} label={t.compare.addLabel.replace("{code}", c.code)} />} />);
  } catch {
    return null;
  }
}
