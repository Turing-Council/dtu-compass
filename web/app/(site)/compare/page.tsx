import type { Metadata } from "next";
import { hitTitle } from "@/components/course-card";
import { CourseCode } from "@/components/course-code";
import { PageHead } from "@/components/page-head";
import { addStrings } from "@/components/plan/add-strings";
import { api, ApiError, type Course, getLimits, getThresholds, type Schemas } from "@/lib/api/client";
import { MAX_COMPARE, readCodes } from "@/lib/compare";
import { overlapPairs } from "@/lib/compare-view";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { compareGroups } from "./model";
// The saved rows come from a server function; this import puts the client part they use into the page's manifest.
import "./actions";
import { CompareView } from "./view";

type InShort = Schemas["InShortOut"] | null | undefined;

/** More codes are asked for than are shown, so that a code that is no course does not push out one that is. */
const ASKED = 2 * MAX_COMPARE;

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  // Every code list is a new URL: not indexed, like /search.
  return { title: t.compare.title, robots: { index: false }, alternates: alternates(locale, "/compare") };
}

/** Up to four courses side by side (PLAN-11): one get_courses(detail=stats) call, the same for everyone. */
export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const i18n = await getI18n();
  const { t, parts, label, locale, tag, href } = i18n;
  const params = await searchParams;
  const { codes, invalid } = readCodes(params, ASKED);

  let found: Course[] = [];
  let short: InShort = null;
  if (codes.length >= 1) {
    try {
      // "In short" speaks of four at the most: with more codes it is asked for again, for the four that are shown.
      const few = codes.length <= MAX_COMPARE;
      const res = await api.getCourses({ codes, detail: "stats", include: few && codes.length > 1 ? ["in_short"] : undefined });
      found = codes.flatMap((code) => res.courses.find((c) => c.code === code) ?? []); // the order the visitor asked for
      short = res.in_short;
      if (!few && found.length > 1) short = (await api.getCourses({ codes: found.slice(0, MAX_COMPARE).map((c) => c.code), detail: "summary", include: ["in_short"] })).in_short;
    } catch (e) {
      // get_courses answers 404 course_not_found when none of the codes exist; anything else is a 5xx.
      if (!(e instanceof ApiError && e.status === 404 && e.body?.code === "course_not_found")) throw e;
    }
  }
  const courses = found.slice(0, MAX_COMPARE);
  const [thresholds, limits] = courses.length ? await Promise.all([getThresholds(), getLimits()]) : [null, []];

  return (
    <CompareView
      head={<PageHead title={t.compare.title} text={t.compare.intro} />}
      heads={courses.map((c) => ({ code: c.code, badge: <CourseCode code={c.code} />, title: hitTitle(c, locale), href: href(`/course/${c.code}`), periods: c.offered_periods, stopped: c.discontinued }))}
      groups={thresholds ? compareGroups({ courses, s: t.compare, labels: parts, word: label, limits, minStudents: thresholds.minShareN, fewResponses: thresholds.fewResponses, named: short?.named ?? [] }) : []}
      inShort={(locale === "da" ? short?.text_da : short?.text_en) ?? null}
      overlaps={overlapPairs(courses)}
      unknown={[...codes.filter((code) => !found.some((c) => c.code === code)), ...invalid].slice(0, 5)}
      tooMany={found.length > MAX_COMPARE}
      s={t.compare}
      offline={t.find.offline}
      search={t.searchWindow}
      plan={addStrings(i18n)}
      prefix={parts.base}
      tag={tag}
    />
  );
}
