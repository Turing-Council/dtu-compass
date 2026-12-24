"use server";

// /saved: the list lives in the browser, so the browser sends its codes and gets the cards back, drawn here (no
// dictionary and no number rule in the browser; AGT-13: the same registry tools as every page). The codes are input.
import type { ReactNode } from "react";
import { CourseCard, hitTitle } from "@/components/course-card";
import { allowed } from "@/lib/action-limit";
import { api, type CourseHit, getLimits, getThresholds } from "@/lib/api/client";
import { sumGrades } from "@/lib/grades";
import { getI18n } from "@/lib/i18n-server";
import type { SortKeys } from "@/lib/saved-sort";
import { CardActions, CardState } from "./card-actions";

/** One saved course: what it can be sorted by, and its card. */
export type SavedCard = SortKeys & { card: ReactNode };
/** `unknown`: codes the server has no course for any more. */
export type SavedCards = { cards: SavedCard[]; unknown: string[] };

const CODE = /^[A-Z0-9]{1,10}$/;
/** The most a saved list is read in one go; far above what anyone keeps. */
const MOST = 500;
/** get_courses and `within_codes` take at most this many codes. */
const PER_CALL = 100;

/** The cards of these courses, in no order (the page sorts them). Null: over the limit, or the API failed. */
export async function savedCards(input: unknown): Promise<SavedCards | null> {
  const codes = Array.isArray(input) ? [...new Set(input.filter((c): c is string => typeof c === "string" && CODE.test(c)))].slice(0, MOST) : [];
  if (codes.length === 0) return { cards: [], unknown: [] };
  const parts100 = Array.from({ length: Math.ceil(codes.length / PER_CALL) }, (_, n) => codes.slice(n * PER_CALL, (n + 1) * PER_CALL));
  if (!(await allowed(2 * parts100.length))) return null;
  try {
    const [thresholds, limits, { parts, locale }] = await Promise.all([getThresholds(), getLimits(), getI18n()]);
    const cards = await Promise.all(
      parts100.map(async (within) => {
        const hits: CourseHit[] = [];
        let cursor: string | undefined;
        do {
          const page = await api.searchCourses({ within_codes: within, include_discontinued: true, sort: "code", limit: 50, cursor });
          hits.push(...page.items);
          cursor = page.next_cursor ?? undefined;
        } while (cursor);
        if (hits.length === 0) return [];
        // The grades behind the small bars, and each course's page at DTU.
        const { courses } = await api.getCourses({ codes: hits.map((h) => h.code), detail: "stats" });
        const full = new Map(courses.map((c) => [c.code, c]));
        return hits.map((c): SavedCard => {
          const course = full.get(c.code);
          const title = hitTitle(c, locale);
          return {
            code: c.code,
            title,
            students_per_term: c.students_per_term,
            avg_grade: c.avg_grade,
            fail_pct: c.fail_pct,
            rating: c.rating,
            workload: c.workload,
            best_value: c.best_value,
            ects: c.ects,
            card: (
              <CourseCard
                key={c.code}
                c={c}
                counts={sumGrades(course?.stats?.history.map((h) => h.grade_counts) ?? [])}
                limits={limits}
                minStudents={thresholds.minShareN}
                labels={parts}
                status={<CardState code={c.code} />}
                corner={<CardActions code={c.code} title={title} periods={c.offered_periods} stopped={c.discontinued} official={course?.links.kurser_url} />}
              />
            ),
          };
        });
      }),
    );
    const found = cards.flat();
    const known = new Set(found.map((c) => c.code));
    return { cards: found, unknown: codes.filter((c) => !known.has(c)) };
  } catch {
    return null;
  }
}
