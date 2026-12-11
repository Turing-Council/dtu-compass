import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { AskAssistant } from "@/components/ask-assistant";
import { GradeTerrainIsland } from "@/components/grade-terrain-island";
import { TerrainView } from "@/components/grade-terrain-view";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { SearchForm } from "@/components/search-form";
import { AtAGlance, Week } from "@/app/(site)/course/[code]/course-glance";
import { api, type Course, getThresholds } from "@/lib/api/client";
import { ects, termLabel } from "@/lib/format";
import { plural } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { ordinal } from "@/lib/plan";
import { alternates } from "@/lib/seo";
import { scene, type TerrainRow, terrainRows, VIEW } from "@/lib/terrain";
import { cn } from "@/lib/utils";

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
 * The course the hero draws: of the 30 courses with the most students per term, the one with the most published
 * 7-step terms (at least MIN_TERMS; the larger course on a tie). Real data only (ADR-012, CAT-11). Null when the API
 * has none or is down: the hero then shows text only, and the rest of the page still renders.
 */
const featured = cache(async () => {
  try {
    const [hits, thresholds] = await Promise.all([api.searchCourses({ sort: "students_per_term", order: "desc", limit: 30 }), getThresholds()]);
    const codes = hits.items.map((h) => h.code);
    if (!codes.length) return null;
    const { courses } = await api.getCourses({ codes, detail: "stats" });
    let best: { code: string; rows: TerrainRow[] } | null = null;
    for (const code of codes) {
      const rows = terrainRows(courses.find((c) => c.code === code)?.stats?.history ?? [], thresholds.minShareN);
      if (rows.length >= MIN_TERMS && rows.length > (best?.rows.length ?? 0)) best = { code, rows };
    }
    if (!best) return null;
    // The full record adds prerequisites and what the course leads to.
    const course = (await api.getCourses({ codes: [best.code], detail: "full" })).courses[0];
    return course ? { course, rows: best.rows, thresholds } : null;
  } catch {
    return null; // shortcut: a down API drops the visual quietly; the footer and the other pages show the outage
  }
});

/** The first starter template (list_templates → get_shared_plan), as semesters of real courses; null if none. */
const starter = cache(async () => {
  try {
    const [first] = (await api.listTemplates({ kind: "starter" })).templates;
    if (!first) return null;
    const plan = await api.getSharedPlan({ template_id: first.template_id });
    const terms = [...new Set(plan.items.map((i) => i.start_term))].sort((a, b) => ordinal(a) - ordinal(b));
    return { summary: first, terms: terms.map((term) => ({ term, items: plan.items.filter((i) => i.start_term === term) })) };
  } catch {
    return null;
  }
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
          <p className="mt-6 max-w-xl text-body text-muted-foreground">{h.lead}</p>
          <SearchForm size="lg" className="mt-8 max-w-xl" i18n={i18n} />
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="label-mono text-muted-foreground">{h.try}</span>
            {EXAMPLES.map((code) => (
              // Plain links: nothing is prefetched, so the home page ships no router code for them.
              <Badge key={code} variant="neutral" render={<a href={href(`/search?q=${code}`)} />} className="h-8 px-2.5">
                {code}
              </Badge>
            ))}
            <a href={href("/random")} className="ml-2 inline-flex min-h-6 items-center text-caption underline underline-offset-4">
              {h.surprise}
            </a>
          </div>
          <AskAssistant href={href("/connect")} studentHref={href("/plan")} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-6")}>
            {h.askAssistant}
          </AskAssistant>
        </div>
        {/* Streams in after the headline (the LCP element), in a box of its final size. */}
        <Suspense fallback={<div className="aspect-[640/520] w-full" />}>
          <HeroTerrain i18n={i18n} />
        </Suspense>
      </section>

      <Suspense>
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
          <Suspense>
            <StarterPlan i18n={i18n} />
          </Suspense>
          <a href={href("/plan")} className={cn(buttonVariants({ variant: "default" }), "mt-8")}>
            {h.planLink}
          </a>
        </div>
      </section>
    </>
  );
}

async function HeroTerrain({ i18n }: { i18n: I18n }) {
  const f = await featured();
  if (!f) return null;
  const { course, rows } = f;
  const { t, tag, href } = i18n;
  const termLabels = rows.map((r) => termLabel(r.term, t.periods));
  return (
    <figure className="min-w-0">
      <GradeTerrainIsland rows={rows} termLabels={termLabels} hint={t.landing.terrainHint}>
        <TerrainView scene={scene(rows, VIEW, termLabels)} />
      </GradeTerrainIsland>
      <figcaption className="mt-4 flex flex-col gap-1.5 border-t pt-4">
        <a href={href(`/course/${course.code}`)} className="w-fit font-semibold underline-offset-4 hover:underline">
          <span className="label-mono mr-2">{course.code}</span>
          {title(course, i18n)}
        </a>
        <span className="text-caption font-normal text-muted-foreground">{t.landing.terrainCaption(rows.length)}</span>
        {/* Each term's own sample size (UX-05), newest first like the front of the picture. */}
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {[...rows].reverse().map((r, i) => (
            <li key={r.term} className={cn("label-mono", i > 0 && "text-muted-foreground")}>
              {termLabels[rows.length - 1 - i]} · <span className="normal-case">n =</span> {plural(r.n, t.units.student[0], t.units.student[1], tag)}
            </li>
          ))}
        </ul>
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
    <section aria-labelledby="course-page" className="border-t">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24">
        <div className="grid gap-4 md:grid-cols-2 md:items-end md:gap-12">
          <h2 id="course-page" className="text-h2">
            {t.landing.courseH}
          </h2>
          <p className="text-muted-foreground">{t.landing.courseLead(course.code)}</p>
        </div>
        <AtAGlance c={course} i18n={i18n} thresholds={thresholds} idPrefix="home-" className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4" />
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
          <dd className="mt-2 flex flex-wrap items-center gap-2">
            {codes.map((code, j) => (
              <span key={code} className="inline-flex items-center gap-2">
                {or && j > 0 && <span className="text-caption text-muted-foreground">{t.course.or}</span>}
                <Badge variant="neutral" render={<a href={href(`/course/${code}`)} />} className="h-8 px-2.5">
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
  const { t, tag } = i18n;
  const h = t.home;
  const total = (items: { ects: number | null }[]) => h.plannerTotal.replace("{n}", ects(items.reduce((sum, i) => sum + (i.ects ?? 0), 0), tag) ?? "");
  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="font-semibold">{s.summary.programme_name ?? s.summary.title_untrusted}</p>
        <Badge variant="neutral">{t.landing.starter}</Badge>
        <Badge variant="neutral">{h.plannerTotal.replace("{n}", ects(s.summary.ects_total, tag) ?? "")}</Badge>
      </div>
      <ol className="relative mt-6 grid gap-8 md:auto-cols-fr md:grid-flow-col md:gap-6">
        <span aria-hidden className="absolute top-[0.4375rem] right-0 left-0 h-px bg-border-strong max-md:hidden" />
        {s.terms.map(({ term, items }) => (
          <li key={term} className="min-w-0">
            <div className="relative flex items-center gap-3">
              <span aria-hidden className="relative size-3.5 rounded-full border-2 border-foreground bg-background" />
              <p className="label-mono">
                {termLabel(term, t.periods)} · {total(items)}
              </p>
            </div>
            <ul className="mt-5 flex flex-col gap-2">
              {items.map((i) => (
                <li key={i.item_id} className={cn("rounded-lg border p-3.5", i.suggested ? "border-dashed" : "bg-card")}>
                  <p className="flex items-center justify-between gap-2">
                    <span className="label-mono">{i.code}</span>
                    <span className="label-mono text-muted-foreground">
                      {[i.suggested && t.landing.elective, i.ects != null && `${ects(i.ects, tag)} ECTS`].filter(Boolean).join(" · ")}
                    </span>
                  </p>
                  {i.title_untrusted && <p className="mt-1 font-medium">{i.title_untrusted}</p>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
