import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { actionStrings } from "@/components/course/action-strings";
import { CourseActions, CourseBottomBar } from "@/components/course/course-actions";
import { CourseHead } from "@/components/course/course-head";
import { AssistantIsland } from "@/components/assistant-island";
import { type Others, othersFor, pick } from "@/components/course/course-info";
import { CourseLinkCard } from "@/components/course/course-link-card";
import { EvaluationsTab } from "@/components/course/evaluations";
import { CourseFacts } from "@/components/course/facts";
import { OfficialTab } from "@/components/course/official";
import { OverviewTab, SimilarCard, similarOnes } from "@/components/course/overview";
import { codesOf, PrerequisitesTab, WhereItFits } from "@/components/course/prerequisites";
import { ReportButton } from "@/components/course/report-button";
import { AskIsland } from "./ask-island";
import { api, ApiError, type Course, getLimits, getThresholds, lookupCourse, type Recommendation } from "@/lib/api/client";
import { yearText } from "@/lib/course";
import { coursePath, type CourseTab } from "@/lib/course-path";
import { countText, ects } from "@/lib/format";
import type { Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { breadcrumbLd } from "@/lib/json-ld";
import { plainText } from "@/lib/plain-text";
import { alternates, OG_IMAGE, OG_LOCALE, SITE } from "@/lib/seo";

type At = { code: string; tab: CourseTab; year?: string };

/**
 * The course, or notFound() for unknown codes and years. proxy.ts answers those with a proper 404 page before
 * the page renders, so this is only the safety net for a course that disappears in between.
 * 503/unreachable throws: the route answers 5xx.
 */
async function loadCourse(code: string, year?: string): Promise<Course> {
  const res = await lookupCourse(code, year);
  return res instanceof ApiError ? notFound() : res;
}

const title = (c: Course, locale: Locale) => pick(locale, c.title_en, c.title_da) ?? c.code;

/**
 * CRS-09 "Similar courses": recommend_courses with this course as the whole basket. The same for every viewer (no user
 * state), so the page stays CDN-cacheable. Any failure, e.g. 503 `embeddings_unavailable` for a release without
 * embeddings, hides the card instead of failing the page. So does a slow API: the call is cancelled after SIMILAR_MS, so
 * it never holds up a CDN miss. Trade-off: a page rendered while it timed out stays cached without the card until the
 * CDN entry expires.
 */
const SIMILAR_MS = 400;
async function similarTo(code: string): Promise<Recommendation[]> {
  try {
    return (await api.recommendCourses({ basket_codes: [code], limit: 5 }, AbortSignal.timeout(SIMILAR_MS))).items;
  } catch {
    return [];
  }
}

export async function courseMetadata({ code, tab, year }: At): Promise<Metadata> {
  const { t, locale, tag, label } = await getI18n();
  const c = await loadCourse(code, year);
  const facts = t.course.metaFacts(ects(c.ects, tag), c.levels.map(label).join("/"), c.languages.map(label).join(", "));
  const description = plainText(t.course.metaDescription(c.code, title(c, locale), facts, plainText(c.text?.description_untrusted)), 160);
  const older = year && year !== c.available_years?.[0] ? year : undefined;
  const heading = `${c.code} ${title(c, locale)}`;
  const full = `${heading}${older ? ` (${yearText(older)})` : ""}`;
  const alt = alternates(locale, coursePath(c.code, tab, older));
  // Only the newest overview has an image of its own (opengraph-image.tsx); Next does not pass it to the other addresses.
  const image = year || tab !== "overview";
  return {
    // The code, the name and "grades and evaluations" (en) / "karakterer og evalueringer" (da): what students search for.
    title: tab === "overview" ? t.seo.courseTitle(full) : `${full}: ${t.coursePage.tabs[tab]}`,
    description,
    alternates: alt,
    // A page's openGraph replaces the layout's, so repeat what the layout set.
    openGraph: { title: heading, description, type: "website", siteName: "DTU Compass", url: alt.canonical as string, locale: OG_LOCALE[locale], ...(image && { images: [OG_IMAGE] }) },
    twitter: { card: "summary_large_image", title: heading, description, ...(image && { images: [OG_IMAGE.url] }) },
  };
}

/**
 * The course page (CRS-01…12): one head, four tabs that are pages with their own address, and the facts beside them.
 * Rendered on the server and the same for every viewer, so the CDN can keep it; what depends on the plan in this browser
 * comes in small client parts. `term` picks the term of the grades, or of the answers.
 */
export async function CoursePage({ code, tab, year, term }: At & { term?: string }) {
  const i18n = await getI18n();
  const { t, locale, tag, href } = i18n;
  const similarCall = tab === "overview" ? similarTo(code) : null; // never rejects; runs beside the course lookup
  const c = await loadCourse(code, year);
  // The names of the other courses are a call of their own; on the overview they stream in (never rejects).
  const othersCall = tab === "overview" || tab === "prerequisites" ? othersFor(codesOf(c), i18n) : null;
  const [thresholds, limits] = await Promise.all([getThresholds(), getLimits()]);
  const older = year && year !== c.available_years?.[0] ? year : undefined;
  const to = (x: CourseTab) => href(coursePath(c.code, x, older));
  const shared = { c, i18n, thresholds, limits };
  const name = title(c, locale);
  const report = <ReportButton code={c.code} name={name} s={t.coursePage.report} tag={tag} />;
  const actions = {
    course: { code: c.code, name, periods: c.offered_periods, overlaps: c.point_lock_codes, officialUrl: c.links.kurser_url, gone: c.discontinued },
    s: actionStrings(i18n),
    tag,
    prefix: locale === "da" ? "/da" : "",
  };

  let body: ReactNode;
  if (tab === "evaluations") body = <EvaluationsTab {...shared} term={term} base={to(tab)} />;
  else if (tab === "prerequisites") body = <PrerequisitesTab c={c} others={await othersCall!} i18n={i18n} />;
  else if (tab === "official") body = <OfficialTab c={c} i18n={i18n} report={report} />;
  else
    body = (
      <OverviewTab
        {...shared}
        term={term}
        base={to("overview")}
        links={{ evaluations: to("evaluations"), prerequisites: to("prerequisites"), official: to("official") }}
        fits={
          <Suspense fallback={<WhereItFits c={c} others={null} link={to("prerequisites")} i18n={i18n} />}>
            <Fits c={c} call={othersCall!} link={to("prerequisites")} i18n={i18n} />
          </Suspense>
        }
        similar={
          <Suspense fallback={null}>
            <Similar call={similarCall!} {...shared} />
          </Suspense>
        }
      />
    );

  return (
    <article className="group/course flex flex-1 flex-col">
      <JsonLd data={courseLd(c, locale)} />
      <JsonLd
        data={breadcrumbLd(SITE, href, [
          { name: `${c.code} ${name}`, path: `/course/${c.code}` },
          ...(older ? [{ name: yearText(older), path: coursePath(c.code, "overview", older) }] : []),
          ...(tab === "overview" ? [] : [{ name: t.coursePage.tabs[tab], path: coursePath(c.code, tab, older) }]),
        ])}
      />
      <CourseHead c={c} tab={tab} year={older} i18n={i18n} actions={<CourseActions {...actions} />} />
      <div className="relative flex-1">
        <div className="mx-auto grid w-full max-w-[calc(var(--container-content)+2*var(--gutter))] grid-cols-[minmax(0,1fr)] gap-6 px-(--gutter) pt-4 pb-6 lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:pt-7 lg:pb-18 xl:grid-cols-[minmax(0,1fr)_23.75rem]">
          <div className="flex min-w-0 flex-col gap-4 lg:gap-5">{body}</div>
          <CourseFacts c={c} i18n={i18n} report={report} ask={<AskIsland label={t.coursePage.ask} />} />
        </div>
        <TabSkeleton />
      </div>
      <AssistantIsland s={t.assistant} locale={locale} courseCode={c.code} />
      {!c.discontinued && <CourseBottomBar {...actions} />}
    </article>
  );
}

const Bar = ({ className }: { className: string }) => <span className={`skeleton block rounded-full ${className}`} />;
const Lines = ({ n }: { n: number }) =>
  Array.from({ length: n }, (_, i) => (
    <span key={i} className="flex flex-col gap-2.5">
      <Bar className="h-3 w-full" />
      <Bar className="h-3 w-19/20" />
      <Bar className="h-3 w-3/5" />
    </span>
  ));

/** Grey shapes over the page's body while another tab is on its way (after 300 ms: `skeleton-late`). course-tabs.tsx starts it. */
function TabSkeleton() {
  return (
    <div aria-hidden className="skeleton-late absolute inset-0 z-10 hidden overflow-hidden bg-background group-has-[[data-tab-pending]]/course:block">
      <div className="mx-auto grid w-full max-w-[calc(var(--container-content)+2*var(--gutter))] gap-6 px-(--gutter) pt-4 lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:pt-7 xl:grid-cols-[minmax(0,1fr)_23.75rem]">
        <div className="flex flex-col gap-4 lg:gap-5">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex min-h-43 flex-col gap-3.5 rounded-xl border bg-card p-4">
                <Bar className="h-3.5 w-1/2" />
                <Bar className="h-8 w-3/5 rounded-md!" />
                <Bar className="h-2.5 w-full" />
                <Bar className="h-2.5 w-2/3" />
                <Bar className="h-2.5 w-1/2" />
              </div>
            ))}
          </div>
          <div className="flex h-160 flex-col gap-5 rounded-xl border bg-card p-6">
            <Lines n={6} />
          </div>
        </div>
        <div className="flex h-160 flex-col gap-5 rounded-xl border bg-card p-6 max-lg:hidden">
          <Lines n={4} />
        </div>
      </div>
    </div>
  );
}

async function Fits({ call, ...rest }: { call: Promise<Others>; c: Course; link: string; i18n: Awaited<ReturnType<typeof getI18n>> }) {
  return <WhereItFits {...rest} others={await call} />;
}

/** CRS-09, streamed: left out when the call failed or timed out (see similarTo). */
async function Similar({ call, c, ...rest }: { call: Promise<Recommendation[]>; c: Course } & Omit<Parameters<typeof SimilarCard>[0], "items" | "code">) {
  const items = similarOnes(await call, c);
  if (items.length === 0) return null;
  const { t, href, tag } = rest.i18n;
  return (
    <>
      <SimilarCard items={items} code={c.code} {...rest} />
      <CourseLinkCard title={t.coursePage.similar} href={href(`/search?like=${c.code}`)} className="handoff">
        {countText(items.length, t.coursePage.similarCount, tag)}
      </CourseLinkCard>
    </>
  );
}

/** CRS-12: schema.org Course. */
function courseLd(c: Course, locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: title(c, locale),
    courseCode: c.code,
    description: plainText(c.text?.description_untrusted, 500) || undefined,
    inLanguage: c.languages,
    numberOfCredits: c.ects ?? undefined,
    provider: { "@type": "CollegeOrUniversity", name: "Technical University of Denmark", sameAs: "https://www.dtu.dk" },
    url: c.links.kurser_url,
  };
}
