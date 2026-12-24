"use server";

// Server functions of the home page and the filter menus. The browser can't reach the API (see app/(search)/search/actions.tsx),
// so these call the registry tools from here (AGT-13). Every input is untrusted.
import type { ReactNode } from "react";
import { NeedleNumbers, needleWhen, NeedleWork } from "@/components/home/needle-numbers";
import { allowed } from "@/lib/allowed";
import { api, getLimits, getThresholds, type SearchQuery } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { readState, type SearchState, toQuery } from "@/lib/search-params";

/** How many courses a choice of filters leaves; null when we can't tell. */
export async function countCourses(state: unknown): Promise<number | null> {
  if (!state || typeof state !== "object" || !(await allowed(1))) return null;
  const clean = readState(Object.fromEntries(Object.entries(state).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 40) : undefined]))) as SearchState;
  try {
    return (await api.searchCourses({ ...toQuery(clean, 1), include: [] } as SearchQuery)).total;
  } catch {
    return null;
  }
}

/** What stands beside the title when the needle points at another course. Drawn here, so no number rule is in the browser. */
export async function needleCourse(code: unknown): Promise<{ when: string; work: ReactNode; numbers: ReactNode } | null> {
  if (typeof code !== "string" || !/^[A-Z0-9]{1,10}$/.test(code) || !(await allowed(1))) return null;
  try {
    const [res, limits, thresholds, i18n] = await Promise.all([api.getCourses({ codes: [code], detail: "stats" }), getLimits(), getThresholds(), getI18n()]);
    const c = res.courses[0];
    return c ? { when: needleWhen(c, i18n.parts), work: <NeedleWork c={c} limits={limits} labels={i18n.parts} long />, numbers: <NeedleNumbers c={c} limits={limits} minStudents={thresholds.minShareN} labels={i18n.parts} /> } : null;
  } catch {
    return null;
  }
}
