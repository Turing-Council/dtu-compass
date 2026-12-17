import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { AskAssistant } from "@/components/ask-assistant";
import { GradeTerrainIsland } from "@/components/grade-terrain-island";
import { TerrainView } from "@/components/grade-terrain-view";
import { Magnetic } from "@/components/motion/magnetic";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { SearchForm } from "@/components/search-form";
import { AtAGlance, Week } from "@/app/(site)/course/[code]/course-glance";
import { api, type Course, getThresholds } from "@/lib/api/client";
import { ects, termLabel } from "@/lib/format";
import { GRADE_STEPS, percentShares, shareLabel } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { ordinal } from "@/lib/plan";
import { alternates } from "@/lib/seo";
import { scene, type TerrainRow, terrainRows, VIEW } from "@/lib/terrain";
import { thresholdsFresh } from "@/lib/thresholds";
import { cn } from "@/lib/utils";
import { RevealOnce } from "@/components/reveal-once";

const EXAMPLES = ["02105", "01005", "02450"];
const MIN_TERMS = 3; // fewer terms make a row of bars, not a terrain

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  return {
    title: { absolute: "DTU Compass" },
    description: t.siteDescription,
    alternates: alternates(locale, "/"),
  };
}

/**
 * What `load` returns, kept in this process per data release (and at most THRESHOLDS_TTL_MS), like the thresholds in
 * lib/api/client.ts: the release id comes from the get_dataset_info the footer already fetches, so a steady-state render
 * of `/` (not CDN-cached: its CSP has a nonce) makes no other API call. If loading fails, the last value is kept; with
 * none, null: the hero then keeps its empty box, and the rest of the page still renders.
 * shortcut: per process, not shared between replicas; each loads once per release.
 */
function perRelease<T>(load: () => Promise<T | null>) {
  let kept: { release: number; at: number; value: T | null } | null = null;
  return cache(async (): Promise<T | null> => {
    try {
      const { release_id: release } = await api.datasetInfo();
      if (kept && thresholdsFresh(kept, release, Date.now())) return kept.value;
      const value = await load();
      kept = { release, at: Date.now(), value };
      return value;
    } catch {
      return kept?.value ?? null; // shortcut: a down API drops the visual quietly; the footer and the other pages show the outage
    }
  });
}

/**
 * The course the hero draws: of the 30 courses with the most students per term, the one with the most 7-step terms
 * that need no small-sample marker (at least MIN_TERMS; the larger course on a tie). Real data only (ADR-012, CAT-11).
 */
const featured = perRelease(async () => {
  const [hits, thresholds] = await Promise.all([api.searchCourses({ sort: "students_per_term", order: "desc", limit: 30 }), getThresholds()]);
  const codes = hits.items.map((h) => h.code);
  if (!codes.length) return null;
  const { courses } = await api.getCourses({ codes, detail: "stats" });
  let best: { code: string; rows: TerrainRow[] } | null = null;
  for (const code of codes) {
    const rows = terrainRows(courses.find((c) => c.code === code)?.stats?.history ?? [], thresholds.smallSample);
    if (rows.length >= MIN_TERMS && rows.length > (best?.rows.length ?? 0)) best = { code, rows };
  }
  if (!best) return null;
  // The full record adds prerequisites and what the course leads to.
  const course = (await api.getCourses({ codes: [best.code], detail: "full" })).courses[0];
  return course ? { course, rows: best.rows, thresholds } : null;
});

/** The first starter template (list_templates → get_shared_plan), as semesters of real courses; null if none. */
const starter = perRelease(async () => {
  const [first] = (await api.listTemplates({ kind: "starter" })).templates;
  if (!first) return null;
  const plan = await api.getSharedPlan({ template_id: first.template_id });
  const terms = [...new Set(plan.items.map((i) => i.start_term))].sort((a, b) => ordinal(a) - ordinal(b));
  return { summary: first, terms: terms.map((term) => ({ term, items: plan.items.filter((i) => i.start_term === term) })) };
});

const title = (c: Course, i18n: I18n) => (i18n.locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? c.code;

export default async function Home() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const h = t.home;
  return (
    <>
      <section className="mx-auto grid w-full max-w-7xl gap-10 px-4 pt-10 pb-16 sm:px-6 md:pt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-6 lg:pb-24">
        <div>
          <p className="label-mono text-muted-foreground">{h.eyebrow}</p>
          <h1 className="mt-4 text-h1 text-balance md:text-display">{h.h1}</h1>
          {/* Everything under the headline rises in, one after another (T5); the h1 itself never animates (it is the LCP). */}
          <p className="reveal mt-6 max-w-xl text-body text-muted-foreground [--i:1]">{h.lead}</p>
          <SearchForm size="lg" className="reveal mt-8 max-w-xl [--i:2]" i18n={i18n} />
          <div className="reveal mt-5 flex flex-wrap items-center gap-x-2 gap-y-4 [--i:3]">
            <span className="label-mono text-muted-foreground">{h.try}</span>
            {EXAMPLES.map((code) => (
              // Plain links: nothing is prefetched, so the home page ships no router code for them. hit-pad: 44 px on touch (T8);
              // gap-y-4 ≥ the pads' overhangs (6 + 10 px), so wrapped rows never overlap.
              <Badge key={code} variant="neutral" render={<a href={href(`/search?q=${code}`)} />} className="hit-pad h-8 overflow-visible px-2.5">
                {code}
              </Badge>
            ))}
            <a href={href("/random")} className="hit-pad tactile-sm ml-2 inline-flex min-h-6 items-center text-caption underline underline-offset-4">
              {h.surprise}
            </a>
          </div>
          {/* A quiet text link, not a second button: search is the one thing this hero asks for (T9). */}
          <AskAssistant
            href={href("/connect")}
            studentHref={href("/plan")}
            className="reveal hit-pad mt-6 inline-flex min-h-6 items-center text-caption text-muted-foreground underline underline-offset-4 [--i:4] hover:text-foreground"
          >
            {h.askAssistant}
          </AskAssistant>
        </div>
        {/* Streams in after the headline (the LCP element), in a box of its final size. */}
        <Suspense fallback={<HeroReserve loading />}>
          <HeroTerrain i18n={i18n} />
        </Suspense>
      </section>

      <Suspense fallback={<CourseSkeleton />}>
        <CourseSection i18n={i18n} />
      </Suspense>

      {/* Below the fold: the browser skips rendering it until it scrolls near (no JS, no layout shift). */}
      <section aria-labelledby="planner" className="border-t [contain-intrinsic-size:auto_76rem] [content-visibility:auto] md:[contain-intrinsic-size:auto_50rem]">
        <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24">
          <div className="grid gap-4 md:grid-cols-2 md:items-end md:gap-12">
            <div>
              <p className="label-mono text-muted-foreground">{h.plannerEyebrow}</p>
              <h2 id="planner" className="mt-2 text-h2">
                {h.plannerH}
              </h2>
            </div>
            <p className="text-muted-foreground">{h.plannerLead}</p>
          </div>
          <Suspense fallback={<StarterSkeleton />}>
            <StarterPlan i18n={i18n} />
          </Suspense>
          {/* The page's one magnetic CTA (T13): alone at the end of the page, so nothing near it pulls by accident. */}
          <Magnetic className="mt-8">
            <a href={href("/plan")} className={buttonVariants({ variant: "default" })}>
              <span data-magnetic-label>{h.planLink}</span>
            </a>
          </Magnetic>
        </div>
      </section>
    </>
  );
}

/**
 * The hero figure's space while it streams in (`loading`: a skeleton of the picture and its caption, T15), and for good,
 * empty, if there is no course: the terrain (viewBox height 425–463 for 3–8 terms) and its caption (margin, course,
 * caption text: about 128 px at 375 px wide, 104 px from 640; on phones the caption comes first, as in the figure).
 */
function HeroReserve({ loading = false }: { loading?: boolean }) {
  return (
    <div aria-hidden className="flex w-full flex-col">
      <div className={cn("aspect-[640/430]", loading && "skeleton rounded-lg")} />
      <div className="flex h-[8rem] flex-col gap-2 max-lg:order-first max-lg:pb-4 sm:h-[6.5rem] lg:pt-4">
        {loading && (
          <>
            <div className="skeleton h-6 w-3/5" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-2/3" />
          </>
        )}
      </div>
    </div>
  );
}

/** CourseSection's place while it streams in: its heading, the four metric tiles and the two columns below (T15). */
function CourseSkeleton() {
  return (
    <div aria-hidden className="border-t">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24">
        <div className="grid gap-4 md:grid-cols-2 md:gap-12">
          <div className="skeleton h-10 w-3/4" />
          <div className="skeleton h-12" />
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-32 rounded-lg" />
          ))}
        </div>
        <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-12">
          <div className="skeleton h-48" />
          <div className="skeleton h-48" />
        </div>
        <div className="skeleton mt-10 h-10 w-48 rounded-full" />
      </div>
    </div>
  );
}

/** StarterPlan's place while it streams in: the template's name and one column per term (T15). */
function StarterSkeleton() {
  return (
    <div aria-hidden className="mt-10">
      <div className="skeleton h-6 w-72 max-w-full" />
      <div className="mt-6 grid gap-8 md:auto-cols-fr md:grid-flow-col md:gap-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="skeleton h-4 w-32" />
            <div className="skeleton mt-3 h-20 rounded-lg" />
            <div className="skeleton h-20 rounded-lg" />
            <div className="skeleton h-20 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

async function HeroTerrain({ i18n }: { i18n: I18n }) {
  const f = await featured();
  if (!f) return <HeroReserve />;
  const { course, rows } = f;
  const { t, tag, href } = i18n;
  const termLabels = rows.map((r) => termLabel(r.term, t.periods));
  return (
    <figure className="handoff flex min-w-0 flex-col">
      <GradeTerrainIsland rows={rows} termLabels={termLabels} hint={t.landing.terrainHint}>
        <TerrainView scene={scene(rows, VIEW, termLabels)} />
      </GradeTerrainIsland>
      {/* Phones: the course and legend come first, so you know what the picture shows before you see it. */}
      <figcaption className="flex flex-col gap-1.5 max-lg:order-first max-lg:mb-4 max-lg:border-b max-lg:pb-4 lg:mt-4 lg:border-t lg:pt-4">
        {/* The code and title morph into the course page's hero (T2). Named only here: no other element on Home names this code. */}
        <Link prefetch={false} href={href(`/course/${course.code}`)} transitionTypes={[TO_COURSE]} className="group w-fit rounded-sm font-semibold">
          <CourseTransition code={course.code} part="code">
            <span className="label-mono mr-2 inline-block">{course.code}</span>
          </CourseTransition>
          <CourseTransition code={course.code} part="title">
            {/* inline-block: a view-transition name needs one box; the underline is drawn here, as it doesn't reach into inline blocks. */}
            <span className="inline-block underline-offset-4 group-hover:underline">{title(course, i18n)}</span>
          </CourseTransition>
        </Link>
        <span className="text-caption font-normal text-muted-foreground tabular-nums">{t.landing.terrainCaption(rows.length)}</span>
        {/* The text alternative to the aria-hidden picture. sr-only on a wrapper: an sr-only table can widen the page. */}
        <div className="sr-only">
          <table className="whitespace-normal">
            <caption>
              {course.code} · {t.grades.caption}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t.course.th.term}</th>
                <th scope="col">{t.grades.colStudents}</th>
                {GRADE_STEPS.map((g) => (
                  <th key={g} scope="col">
                    {g}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r, i) => {
                const pct = percentShares(r.shares);
                return (
                  <tr key={r.term}>
                    <th scope="row">{termLabels[rows.length - 1 - i]}</th>
                    <td>{r.n.toLocaleString(tag)}</td>
                    {r.shares.map((s, j) => (
                      <td key={GRADE_STEPS[j]}>{shareLabel(s, pct[j])}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </figcaption>
    </figure>
  );
}

/** The featured course's own page modules (the metric row and the week), so the page shows the product, not a description of it. */
async function CourseSection({ i18n }: { i18n: I18n }) {
  const f = await featured();
  if (!f) return null;
  const { course, thresholds } = f;
  const { t, href } = i18n;
  return (
    <section aria-labelledby="course-page" className="handoff border-t">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24">
        <div className="grid gap-4 md:grid-cols-2 md:items-end md:gap-12">
          <h2 id="course-page" className="text-h2">
            {t.landing.courseH}
          </h2>
          <p className="text-muted-foreground">{t.landing.courseLead(course.code)}</p>
        </div>
        <RevealOnce k="home-glance" className="mt-8">
          <AtAGlance c={course} i18n={i18n} thresholds={thresholds} idPrefix="home-" hideSample className="grid grid-cols-2 gap-3 lg:grid-cols-4" />
        </RevealOnce>
        <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-12">
          <div>
            <h3 className="label-mono text-muted-foreground">{t.course.week}</h3>
            <div className="mt-4">
              <Week c={course} i18n={i18n} />
            </div>
          </div>
          <div>
            <h3 className="label-mono text-muted-foreground">{t.course.before}</h3>
            <Prerequisites c={course} i18n={i18n} />
          </div>
        </div>
        <a href={href(`/course/${course.code}`)} className={cn(buttonVariants({ variant: "secondary" }), "mt-10")}>
          {t.landing.openCourse} · {course.code}
        </a>
      </div>
    </section>
  );
}

/** Prerequisites and what the course leads to, as plain links (no router code on the home page). */
function Prerequisites({ c, i18n }: { c: Course; i18n: I18n }) {
  const { t, href } = i18n;
  // [label, codes, joined by "or"]: one row per prerequisite group, then what the course leads to.
  const lists: [string, string[], boolean][] = [
    ...(c.prerequisites ?? []).map((g): [string, string[], boolean] => [t.course.kinds[g.kind] ?? g.kind, g.any_of, true]),
    ...(c.unlocks?.length ? [[t.course.leadsTo, c.unlocks.map((u) => u.code), false] as [string, string[], boolean]] : []),
  ];
  if (!lists.length) return <p className="mt-4 text-muted-foreground">{t.course.noPrereq}</p>;
  return (
    <dl className="mt-4 flex flex-col gap-4">
      {lists.map(([label, codes, or], i) => (
        <div key={i}>
          <dt className="font-medium">{label}</dt>
          <dd className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-3">
            {codes.map((code, j) => (
              <span key={code} className="inline-flex items-center gap-2">
                {or && j > 0 && <span className="text-caption text-muted-foreground">{t.course.or}</span>}
                <Badge variant="neutral" render={<a href={href(`/course/${code}`)} />} className="hit-pad h-8 overflow-visible px-2.5">
                  {code}
                </Badge>
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A real starter template laid out on the planner's rail: one column per term, its courses hanging below. */
async function StarterPlan({ i18n }: { i18n: I18n }) {
  const s = await starter();
  if (!s) return null;
  const { t, tag, href } = i18n;
  const h = t.home;
  const total = (items: { ects: number | null }[]) => h.plannerTotal.replace("{n}", ects(items.reduce((sum, i) => sum + (i.ects ?? 0), 0), tag) ?? "");
  return (
    <div className="handoff mt-10">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="font-semibold">{s.summary.programme_name ?? s.summary.title_untrusted}</p>
        <Badge variant="neutral">{t.landing.starter}</Badge>
        <Badge variant="neutral">{h.plannerTotal.replace("{n}", ects(s.summary.ects_total, tag) ?? "")}</Badge>
      </div>
      {/* The rail draws in once (T5). Hovering a course steps the other terms back to 75 % (T6: muted text stays ≥ 4.5:1). */}
      <RevealOnce k="home-starter" className="mt-6">
        <ol className="relative grid gap-8 md:auto-cols-fr md:grid-flow-col md:gap-6 pointer-fine:[&:has(a:hover)>li:not(:has(a:hover))]:opacity-75">
          <span aria-hidden className="absolute top-[0.4375rem] right-0 left-0 h-px bg-border-strong max-md:hidden" />
          {s.terms.map(({ term, items }) => (
            <li key={term} className="min-w-0 transition-opacity duration-150">
              <div className="relative flex items-center gap-3">
                <span aria-hidden className="relative size-3.5 rounded-full border-2 border-foreground bg-background" />
                <p className="label-mono">
                  {termLabel(term, t.periods)} · {total(items)}
                </p>
              </div>
              <ul className="mt-5 flex flex-col gap-2">
                {items.map((i) => (
                  // The whole tile opens the course (T8): its link is stretched over it; the tile, not the link, presses (T29).
                  <li
                    key={i.item_id}
                    className={cn(
                      "relative rounded-lg border p-3.5 transition-[color,background-color,border-color,scale] duration-150 hover:border-border-hover has-[a:focus-visible]:border-ring has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring motion-safe:has-[a:active]:scale-[.985]",
                      i.suggested ? "border-dashed" : "bg-card",
                    )}
                  >
                    <p className="flex items-center justify-between gap-2">
                      <span className="label-mono">{i.code}</span>
                      <span className="label-mono text-muted-foreground">
                        {[i.suggested && t.landing.elective, i.ects != null && `${ects(i.ects, tag)} ECTS`].filter(Boolean).join(" · ")}
                      </span>
                    </p>
                    <a href={href(`/course/${i.code}`)} className="mt-1 block font-medium focus-visible:shadow-none focus-visible:outline-none after:absolute after:inset-0 after:rounded-lg">
                      {i.title_untrusted ?? i.code}
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </RevealOnce>
    </div>
  );
}
