import type { Metadata } from "next";
import { hitTitle } from "@/components/course-card";
import { CourseCode } from "@/components/course-code";
import { PageHead } from "@/components/page-head";
import { addStrings } from "@/components/plan/add-strings";
import { api, ApiError, type Course, getLimits, getThresholds } from "@/lib/api/client";
import { readCodes } from "@/lib/compare";
import { overlapPairs } from "@/lib/compare-view";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { compareGroups } from "./model";
// The saved rows come from a server function; this import puts the client part they use into the page's manifest.
import "./actions";
import { CompareView } from "./view";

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
  const { codes, invalid, extra } = readCodes(params);

  let courses: Course[] = [];
  let inShort: string | null = null;
  if (codes.length >= 1) {
    try {
      const res = await api.getCourses({ codes, detail: "stats", include: codes.length > 1 ? ["in_short"] : undefined });
      courses = codes.flatMap((code) => res.courses.find((c) => c.code === code) ?? []); // the order the visitor asked for
      inShort = (locale === "da" ? res.in_short?.text_da : res.in_short?.text_en) ?? null;
    } catch (e) {
      // get_courses answers 404 course_not_found when none of the codes exist; anything else is a 5xx.
      if (!(e instanceof ApiError && e.status === 404 && e.body?.code === "course_not_found")) throw e;
    }
  }
  const [thresholds, limits] = courses.length ? await Promise.all([getThresholds(), getLimits()]) : [null, []];

  return (
    <CompareView
      head={<PageHead title={t.compare.title} text={t.compare.intro} />}
      heads={courses.map((c) => ({ code: c.code, badge: <CourseCode code={c.code} />, title: hitTitle(c, locale), href: href(`/course/${c.code}`), periods: c.offered_periods, stopped: c.discontinued }))}
      groups={thresholds ? compareGroups({ courses, s: t.compare, labels: parts, word: label, limits, minStudents: thresholds.minShareN, fewResponses: thresholds.fewResponses }) : []}
      inShort={inShort}
      overlaps={overlapPairs(courses)}
      unknown={[...codes.filter((code) => !courses.some((c) => c.code === code)), ...invalid].slice(0, 5)}
      tooMany={extra > 0}
      differs={params.differs === "1"}
      s={t.compare}
      search={t.searchWindow}
      plan={addStrings(i18n)}
      prefix={parts.base}
      tag={tag}
    />
  );
}
