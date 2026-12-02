import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CourseRow, CourseRowHeader } from "@/components/course-row";
import { GradeDistribution } from "@/components/grade-distribution";
import { InfoPopover } from "@/components/info-popover";
import { MetricTile } from "@/components/metric-tile";
import { SafeHtml } from "@/components/safe-html";
import { SampleSize } from "@/components/sample-size";
import { Badge } from "@/components/ui/badge";
import { WeekGrid } from "@/components/week-grid";
import { AssistantIsland } from "./assistant-island";
import { PlanIsland } from "./plan-island";
import { ReportIsland } from "./report-island";
import { api, ApiError, type Course, getThresholds, lookupCourse, type Recommendation, type Schemas } from "@/lib/api/client";
import { alternatives, ects, fixed, initials, periodLabel, slotCell, slotTimes, termLabel } from "@/lib/format";
import { percentShares, plural, shareLabel } from "@/lib/grades";
import { type I18n, type Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { plainText } from "@/lib/plain-text";
import { alternates, OG_IMAGE, OG_LOCALE } from "@/lib/seo";
import type { Thresholds } from "@/lib/thresholds";

type Term = Schemas["TermHistory"];

/**
 * The course, or notFound() for unknown codes and years. proxy.ts answers those with a proper 404 page before
 * the page renders, so this is only the safety net for a course that disappears in between.
 * 503/unreachable throws: the route answers 5xx.
 */
async function loadCourse(code: string, year?: string): Promise<Course> {
  const res = await lookupCourse(code, year);
  return res instanceof ApiError ? notFound() : res;
}

/** The title in the viewer's language, falling back to the other one: Danish shows `title_da` first (UX-04). */
export const pick = (locale: Locale, en?: string | null, da?: string | null) => (locale === "da" ? (da ?? en) : (en ?? da)) ?? null;
export const title = (c: Course, locale: Locale) => pick(locale, c.title_en, c.title_da) ?? c.code;

/** Titles for the codes in prerequisite, unlock and successor chips (one batch call; unknown codes are skipped). */
export async function titlesFor(codes: string[], locale: Locale): Promise<Map<string, string>> {
  const unique = [...new Set(codes)].slice(0, 100);
  if (unique.length === 0) return new Map();
  try {
    const res = await api.getCourses({ codes: unique, detail: "summary" });
    return new Map(res.courses.map((c) => [c.code, pick(locale, c.title_en, c.title_da) ?? ""]));
  } catch {
    return new Map();
  }
}

/**
 * CRS-09 "Similar courses": recommend_courses with this course as the whole basket, top 5. The same for every
 * viewer (no user state), so the page stays CDN-cacheable. Any failure, e.g. 503 `embeddings_unavailable` for a
 * release without embeddings, hides the section instead of failing the page. So does a slow API: the call is
 * cancelled after SIMILAR_MS, so it never holds up a CDN miss. Trade-off: a page rendered while it timed out stays
 * cached without the section until the CDN entry expires.
 */
const SIMILAR_MS = 400;
async function similarTo(code: string): Promise<Recommendation[]> {
  try {
    return (await api.recommendCourses({ basket_codes: [code], limit: 5 }, AbortSignal.timeout(SIMILAR_MS))).items;
  } catch {
    return [];
  }
}

export async function courseMetadata(code: string, year?: string): Promise<Metadata> {
  const { t, locale, tag, label } = await getI18n();
  const c = await loadCourse(code, year);
  const facts = t.course.metaFacts(ects(c.ects, tag), c.levels.map(label).join("/"), c.languages.map(label).join(", "));
  const description = plainText(t.course.metaDescription(c.code, title(c, locale), facts, plainText(c.text?.description_untrusted)), 160);
  const latest = !year || year === c.available_years?.[0];
  const path = latest ? `/course/${c.code}` : `/course/${c.code}/${year}`;
  const heading = `${c.code} ${title(c, locale)}`;
  const alt = alternates(locale, path);
  return {
    title: `${heading}${latest ? "" : ` (${year})`}`,
    description,
    alternates: alt,
    // A page's openGraph replaces the layout's, so repeat what the layout set.
    openGraph: { title: heading, description, type: "website", siteName: "DTU Compass", url: alt.canonical as string, locale: OG_LOCALE[locale], images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title: heading, description, images: [OG_IMAGE.url] },
  };
}

/**
 * The course page (CRS-01…12), server-rendered with no client JS of its own. The first screen answers
 * "is it good", "does it fit my week" and "what do I need first". `term` picks the grade distribution
 * shown (a plain link per term, so it works without JS).
 */
export async function CoursePage({ code, year, term }: { code: string; year?: string; term?: string }) {
  const i18n = await getI18n();
  const { t, locale, tag, href, label } = i18n;
  const similarCall = similarTo(code); // never rejects; runs alongside the course lookup
  const c = await loadCourse(code, year);
  const groups = c.prerequisites ?? [];
  const [titles, similar, thresholds] = await Promise.all([
    titlesFor(
      [
        ...groups.flatMap((g) => g.any_of),
        ...(c.unlocks ?? []).map((u) => u.code),
        ...(c.replaced_by ?? []),
        ...c.point_lock_codes,
      ],
      locale,
    ),
    similarCall,
    getThresholds(), // MIN_SHARE_N, SMALL_SAMPLE and FEW_RESPONSES, from get_dataset_info (#76)
  ]);
  const stats = c.stats;
  const history = [...(stats?.history ?? [])].reverse(); // newest first
  const text = c.text;
  const facts = [c.levels.map(label).join(", "), c.languages.map(label).join(", "), c.campus && label(c.campus)].filter(Boolean);
  const yearPath = year && year !== c.available_years?.[0] ? `/${year}` : "";
  // DTU repeats the Danish title as the English one when there is none: hyphenate it as Danish.
  const enIsDa = !c.title_en || c.title_en === c.title_da;
  const primary = title(c, locale);
  const primaryLang = locale === "da" ? (c.title_da ? undefined : "en") : enIsDa ? "da" : undefined;
  const secondary = locale === "da" ? c.title_en : c.title_da;
  const secondaryLang = locale === "da" ? "en" : "da";
  const c18 = t.course;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <JsonLd course={c} locale={locale} />

      <header>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="label-mono">{c.code}</span>
          <span className="label-mono text-muted-foreground">{c.academic_year}</span>
          {c.discontinued && <Badge variant="warning">{c18.discontinued}</Badge>}
        </p>
        <h1 className="mt-2 text-h1 text-balance hyphens-auto [overflow-wrap:anywhere]" lang={primaryLang}>
          {primary}
        </h1>
        {secondary && secondary !== primary && (
          <p lang={secondaryLang} className="mt-1 text-muted-foreground hyphens-auto [overflow-wrap:anywhere]">
            {secondary}
          </p>
        )}
        <p className="mt-3 flex flex-wrap gap-x-2 text-muted-foreground">
          {c.ects != null && <strong className="font-semibold text-foreground">{ects(c.ects, tag)} ECTS</strong>}
          {facts.map((f) => (
            <span key={f} className="before:mr-2 before:content-['·'] first:before:hidden">
              {f}
            </span>
          ))}
        </p>
        {/* CRS-03: filled in by the browser (plans are local); the space is kept so nothing jumps when it appears. */}
        <div className="mt-4 min-h-11">
          <PlanIsland code={c.code} periods={c.offered_periods} locale={locale} s={islandStrings(i18n)} />
        </div>
        {/* CRS-03 / PLAN-11: starts a comparison with this course; /compare has the box for the other codes. Same for every viewer. */}
        <p className="mt-2">
          <Link href={`${href("/compare")}?${new URLSearchParams({ c: c.code })}`} className="inline-flex min-h-6 items-center text-link underline">
            {c18.compare}
          </Link>
        </p>
        {c.discontinued && (c.replaced_by?.length ?? 0) > 0 && (
          <p className="mt-4 rounded-md border px-4 py-3">
            {c18.noLongerOffered} <Chips codes={c.replaced_by ?? []} titles={titles} i18n={i18n} inline />.
          </p>
        )}
        {plainText(text?.highlighted_untrusted) && (
          <div className="mt-4 rounded-md border px-4 py-3">
            <p className="label-mono mb-1 text-muted-foreground">{c18.notice}</p>
            <SafeHtml html={text?.highlighted_untrusted} />
          </div>
        )}
      </header>

      {/* First screen: is it good, does it fit my week, what do I need first */}
      <section aria-labelledby="glance-h" className="mt-6">
        <h2 id="glance-h" className="sr-only">
          {c18.glance}
        </h2>
        <AtAGlance c={c} i18n={i18n} thresholds={thresholds} />
      </section>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        {/* Without a week grid the card is short: don't stretch it to the height of its neighbour. */}
        <Panel id="week" title={c18.week} className={c.slots.some((s) => slotCell(s)) ? undefined : "md:self-start"}>
          <Week c={c} i18n={i18n} />
        </Panel>
        <Panel id="before" title={c18.before}>
          <BeforeYouStart c={c} titles={titles} i18n={i18n} />
        </Panel>
      </div>

      {(c.available_years?.length ?? 0) > 1 && (
        <nav aria-label={c18.otherYears} className="mt-6 flex flex-wrap items-center gap-2">
          <span className="label-mono text-muted-foreground">{c18.year}</span>
          {c.available_years!.map((y, i) => {
            const current = y === c.academic_year;
            return (
              <Badge
                key={y}
                variant={current ? "default" : "outline"}
                render={<Link href={href(i === 0 ? `/course/${c.code}` : `/course/${c.code}/${y}`)} aria-current={current ? "page" : undefined} />}
                className="h-8 px-2.5"
              >
                {y}
              </Badge>
            );
          })}
        </nav>
      )}

      {/* No empty sections: the at-a-glance tiles already say what is missing, once. */}
      {history.length > 0 && (
        <Section id="grades" title={c18.grades}>
          <Grades history={history} selected={term} base={href(`/course/${c.code}${yearPath}`)} i18n={i18n} thresholds={thresholds} />
        </Section>
      )}

      {stats && QUESTION_KEYS.some((key) => stats.evaluations[key].average != null) && (
        <Section id="evaluations" title={c18.evaluations}>
          <Evaluations ev={stats.evaluations} i18n={i18n} thresholds={thresholds} />
        </Section>
      )}

      {((c.unlocks?.length ?? 0) > 0 || c.point_lock_codes.length > 0) && (
        <Section id="leads-to" title={c18.leadsTo}>
          <div className="flex flex-col gap-5">
            {(c.unlocks?.length ?? 0) > 0 && (
              <div>
                <p>{c18.leadsToList}</p>
                <Chips codes={c.unlocks!.map((u) => u.code)} titles={titles} i18n={i18n} />
              </div>
            )}
            {c.point_lock_codes.length > 0 && (
              <div>
                <p>{c18.pointLock}</p>
                <Chips codes={c.point_lock_codes} titles={titles} i18n={i18n} />
              </div>
            )}
          </div>
        </Section>
      )}

      {similar.length > 0 && (
        <Section id="similar" title={c18.similar}>
          <p className="text-caption font-normal text-muted-foreground">{c18.similarHint}</p>
          {/* Wide screens: search rows. Phones: two compact lines each (a search row is about six lines there). */}
          <div className="mt-4 hidden lg:block">
            <CourseRowHeader i18n={i18n} />
            <ol>
              {similar.map((s) => (
                <CourseRow key={s.code} c={s} i18n={i18n} thresholds={thresholds} plainLink />
              ))}
            </ol>
          </div>
          <ol className="mt-3 lg:hidden">
            {similar.map((s) => (
              <li key={s.code} className="border-b py-2.5">
                <a href={href(`/course/${s.code}`)} className="group block text-pretty">
                  <span className="label-mono mr-2 text-muted-foreground">{s.code}</span>
                  <span className="font-medium [overflow-wrap:anywhere] group-hover:underline">{pick(locale, s.title_en, s.title_da) ?? s.code}</span>
                </a>
                <span className="mt-0.5 block text-caption font-normal text-muted-foreground">
                  {[
                    s.ects != null && `${ects(s.ects, tag)} ECTS`,
                    s.offered_periods.map((p) => periodLabel(p, t.periods)).join(", "),
                    s.rating != null && s.votes != null && `${t.searchPage.row.rating} ${fixed(s.rating, 1, tag)}/5 (${plural(s.votes, t.units.response[0], t.units.response[1], tag)})`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4">
            <Link href={`${href("/discover")}?add=${c.code}`} className="inline-flex min-h-6 items-center text-link underline">
              {c18.moreLikeThis(c.code)}
            </Link>
          </p>
        </Section>
      )}

      {(c.teachers?.length ?? 0) > 0 && (
        <Section id="teachers" title={c18.teachers}>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.teachers!.map((tc) => (
              <li key={tc.person_id} className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="label-mono flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                  {initials(tc.name)}
                </span>
                <div className="min-w-0">
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {tc.profile_url ? (
                      <a href={tc.profile_url} className="hover:underline" rel="nofollow noopener noreferrer">
                        {tc.name}
                      </a>
                    ) : (
                      tc.name
                    )}
                  </p>
                  <p className="text-caption font-normal text-muted-foreground">
                    {tc.role === "main" ? c18.responsible : c18.coResponsible} ·{" "}
                    <Link href={href(`/search?${new URLSearchParams({ teacher: tc.person_id, tname: tc.name })}`)} className="inline-flex min-h-6 items-center text-link underline">
                      {c18.theirCourses}
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="details" title={c18.details}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">
          <Fact label={c18.exam}>
            {c.exam_forms.length ? c.exam_forms.map(label).join(", ") : null}
            {c.exam_slot && (
              <span className="block text-caption text-muted-foreground">
                {c18.examSlot} {c.exam_slot}
              </span>
            )}
          </Fact>
          <Fact label={c18.aids}>{c.aids && label(c.aids)}</Fact>
          <Fact label={c18.grading}>{c.grading_scale && label(c.grading_scale)}</Fact>
          <Fact label={c18.duration}>{c.duration_weeks ? plural(c.duration_weeks, t.units.week[0], t.units.week[1], tag) : null}</Fact>
          <Fact label={c18.department}>{c.department_name ?? c.department_code}</Fact>
          <Fact label={c18.campus}>{c.campus && label(c.campus)}</Fact>
        </dl>
      </Section>

      {text && (
        <OfficialText
          i18n={i18n}
          fields={[
            [c18.fields.description, text.description_untrusted],
            [c18.fields.objectives, text.objectives_untrusted],
            [c18.fields.content, text.content_untrusted],
            [c18.fields.scope, text.scope_and_form_untrusted],
            [c18.fields.exam, text.exam_untrusted],
            [c18.fields.remarks, text.remarks_untrusted],
          ]}
        />
      )}

      <Section id="sources" title={c18.sources}>
        <ul className="flex flex-col gap-2">
          <li>
            <a href={c.links.kurser_url} className="inline-flex min-h-6 items-center text-link underline">
              {c18.srcKurser}
            </a>
          </li>
          {c.links.grades_url && (
            <li>
              <a href={c.links.grades_url} className="inline-flex min-h-6 items-center text-link underline">
                {c18.srcGrades}
              </a>
            </li>
          )}
          <li>
            <a href="https://evaluering.dtu.dk/CourseSearch" className="inline-flex min-h-6 items-center text-link underline">
              {c18.srcEvals}
            </a>{" "}
            <span className="text-caption text-muted-foreground">{c18.srcEvalsHint(c.code)}</span>
          </li>
        </ul>
        {/* FDB-01: loads after the page, like the plan island: the cached HTML is the same for every viewer. */}
        <ReportIsland code={c.code} s={c18.report} />
        <AssistantIsland s={t.assistant} locale={locale} courseCode={c.code} />
      </Section>
    </article>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-12 scroll-mt-4 border-t pt-6">
      <h2 id={`${id}-h`} className="mb-5 text-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Panel({ id, title, className, children }: { id: string; title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`} className={`min-w-0 rounded-lg border bg-card p-4 ${className ?? ""}`}>
      <h2 id={`${id}-h`} className="label-mono mb-3 text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || (Array.isArray(children) && children.every((x) => !x));
  if (empty) return null;
  return (
    <div className="min-w-0">
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd className="mt-1 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-6 text-caption font-normal text-muted-foreground">{children}</p>;
}

/** `idPrefix` keeps the info popovers' ids unique when several are on one page (/compare); `className` replaces the default grid. */
export function AtAGlance({ c, i18n, thresholds, idPrefix = "", className }: { c: Course; i18n: I18n; thresholds: Thresholds; idPrefix?: string; className?: string }) {
  const { t, tag } = i18n;
  const c18 = t.course;
  const g = c.stats?.grade;
  const ev = c.stats?.evaluations;
  if ((!g || g.state === "no_data") && ev?.rating.average == null && ev?.workload.average == null) {
    return <Empty>{c18.emptyAll}</Empty>;
  }
  const graded = { one: t.units.gradedTotal[0], other: t.units.gradedTotal[1] };
  const hidden = g?.state === "hidden";
  const few = !hidden && g?.students != null && g.students < thresholds.minShareN;
  const inherited = [
    ...new Set((c.stats?.history ?? []).flatMap((h) => (h.inherited_from_code && h.grade_state === "ok" ? [h.inherited_from_code] : []))),
  ];
  const asOld = inherited.length ? <span className="text-muted-foreground">{c18.includesTerms(inherited.join(", "))}</span> : undefined;
  return (
    <div className={className ?? "grid grid-cols-2 gap-3 lg:grid-cols-4"}>
      <Tile id={`${idPrefix}rating`} label={c18.rating} explain={c18.explainRating} i18n={i18n}>
        <MetricTile className="h-full" label={c18.rating} value={fixed(ev?.rating.average, 1, tag)} unit="/ 5" sampleSize={ev?.rating.votes ?? null} i18n={i18n} thresholds={thresholds} />
      </Tile>
      <Tile id={`${idPrefix}workload`} label={c18.workload} explain={c18.explainWorkload} i18n={i18n}>
        <MetricTile
          className="h-full"
          label={c18.workload}
          value={fixed(ev?.workload.average, 1, tag)}
          unit="/ 5"
          sampleSize={ev?.workload.votes ?? null}
          thresholds={thresholds}
          detail={ev?.workload.average != null ? c18.workloadWords[Math.min(4, Math.max(0, Math.round(ev.workload.average) - 1))] : undefined}
          i18n={i18n}
        />
      </Tile>
      <Tile id={`${idPrefix}pass`} label={c18.passRate} explain={c18.explainPass} i18n={i18n}>
        <MetricTile
          className="h-full"
          label={c18.passRate}
          value={hidden || few ? null : fixed(g?.pass_pct, 0, tag)}
          unit="%"
          missing={hidden ? "hidden" : few ? "few" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={graded}
          thresholds={thresholds}
          detail={asOld}
          i18n={i18n}
        />
      </Tile>
      <Tile id={`${idPrefix}avg`} label={c18.avgGrade} explain={c18.explainAvg} i18n={i18n}>
        <MetricTile
          className="h-full"
          label={c18.avgGrade}
          value={hidden || few || g?.pass_fail_only ? null : fixed(g?.avg_grade, 1, tag)}
          missing={hidden ? "hidden" : g?.pass_fail_only ? "passfail" : few ? "few" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={graded}
          thresholds={thresholds}
          detail={asOld}
          i18n={i18n}
        />
      </Tile>
    </div>
  );
}

function Tile({ id, label, explain, i18n, children }: { id: string; label: string; explain: string; i18n: I18n; children: ReactNode }) {
  return (
    <div className="relative min-w-0">
      {children}
      <div className="absolute top-3 right-3">
        <InfoPopover id={`info-${id}`} label={label} aria={i18n.t.course.whatMeans(label)}>
          <p>{explain}</p>
        </InfoPopover>
      </div>
    </div>
  );
}

const PERIOD_ORDER = ["autumn", "jan", "spring", "jun", "jul", "aug"];
const THREE_WEEK = ["jan", "jun", "jul", "aug"];

/** The times of each alternative schedule of a season, joined with "or": "Mon 8–12, Thu 13–17 or Tue 8–12". */
function alternativeTimes(c: Course, season: "E" | "F", t: I18n["t"]): string[] {
  const times = alternatives(c.slots, c.schedule_groups, season, false).map((g) => slotTimes(g, t.days).join(", "));
  return times.length > 1 ? [times.join(` ${t.course.orWord} `)] : times;
}

/** One line per period, so a two-period course says which days belong to which: "Autumn: Mon 8–12, Thu 13–17". */
export function Week({ c, i18n }: { c: Course; i18n: I18n }) {
  const { t } = i18n;
  const times: Record<string, string[]> = {
    autumn: alternativeTimes(c, "E", t),
    spring: alternativeTimes(c, "F", t),
  };
  const periods = [...new Set([...c.offered_periods, ...Object.keys(times).filter((p) => times[p].length)])].sort(
    (a, b) => PERIOD_ORDER.indexOf(a) - PERIOD_ORDER.indexOf(b),
  );
  const detail = (p: string) =>
    times[p] ? (times[p].length ? times[p].join(", ") : t.course.periodTimesMissing) : THREE_WEEK.includes(p) ? t.course.threeWeek : null;
  return (
    <div className="flex flex-col gap-3">
      {periods.length === 0 ? (
        <p className="text-muted-foreground">{t.course.schedule}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {periods.map((p) => (
            <li key={p}>
              <span className="font-medium">{periodLabel(p, t.periods)}</span>
              {detail(p) && <span className={times[p]?.length ? "font-medium" : "text-muted-foreground"}>: {detail(p)}</span>}
            </li>
          ))}
        </ul>
      )}
      <WeekGrid slots={c.slots} groups={c.schedule_groups} i18n={i18n} />
      {c.exam_forms.length > 0 && (
        <p className="text-caption text-muted-foreground">
          {t.course.exam1}: {c.exam_forms.map(i18n.label).join(", ")}
          {c.exam_slot && ` · ${t.course.examSlotLower} ${c.exam_slot}`}
        </p>
      )}
    </div>
  );
}

const KIND_ORDER = ["mandatory", "academic", "recommended"];

/**
 * Prerequisites, one heading per kind. Course groups read as sentences ("or" inside a group, "and"
 * between groups); DTU's free-text hints of the same kind (often one sentence split at commas) go
 * under the same heading, as a short list when there are several.
 */
export function BeforeYouStart({ c, titles, i18n }: { c: Course; titles: Map<string, string>; i18n: I18n }) {
  const c18 = i18n.t.course;
  const groups = c.prerequisites ?? [];
  const hints = c.prerequisite_hints ?? [];
  if (groups.length === 0 && hints.length === 0) return <p className="text-muted-foreground">{c18.noPrereq}</p>;
  const kinds = [...new Set([...groups, ...hints].map((x) => x.kind))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  return (
    <div className="flex flex-col gap-4">
      {kinds.map((kind) => {
        const mine = groups.filter((g) => g.kind === kind);
        // Scraped text, shown as plain text only.
        const texts = [...new Set(hints.filter((h) => h.kind === kind).map((h) => h.text_untrusted.trim()))].filter(Boolean);
        return (
          <div key={kind}>
            <p className="font-medium">{c18.kinds[kind] ?? kind}</p>
            {mine.length > 0 && (
              <ul className="mt-1">
                {mine.map((g, i) => (
                  <li key={i} className="mt-2 first:mt-0">
                    {i > 0 && <span className="mb-2 block text-caption text-muted-foreground">{c18.and}</span>}
                    {g.any_of.length > 1 && <span className="text-caption text-muted-foreground">{c18.oneOf} </span>}
                    <Chips codes={g.any_of} titles={titles} joiner={c18.or} i18n={i18n} />
                  </li>
                ))}
              </ul>
            )}
            {texts.length === 1 && <p className={`${mine.length ? "mt-3" : "mt-1"} [overflow-wrap:anywhere]`}>{texts[0]}</p>}
            {texts.length > 1 && (
              <ul className={`${mine.length ? "mt-3" : "mt-1"} list-disc pl-5 marker:text-muted-foreground`}>
                {texts.map((tx) => (
                  <li key={tx} className="[overflow-wrap:anywhere]">
                    {tx}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The few strings the plan island needs (not the whole planner dictionary: this page is cached and should stay small). */
function islandStrings({ t }: I18n): Record<string, string> {
  const p = t.plan.client;
  return {
    ...Object.fromEntries((["addToPlan", "choosePlan", "chooseTerm", "newPlanOption", "add", "addedTo", "openPlan", "alreadyIn", "saved", "untitled", "create", "notOffered", "saveError", "newerStore"] as const).map((k) => [k, p[k]])),
    inPlan: t.plan.inPlan,
    passedChip: t.plan.passedChip,
  };
}

function Chips({ codes, titles, inline, joiner, i18n }: { codes: string[]; titles: Map<string, string>; inline?: boolean; joiner?: string; i18n: I18n }) {
  const chips = codes.map((code, i) => {
    const t = titles.get(code);
    return (
      <span key={code} className="inline-flex max-w-full items-baseline">
        {joiner && i > 0 && <span className="mr-2 text-caption text-muted-foreground">{joiner}</span>}
        <Link
          href={i18n.href(`/course/${code}`)}
          title={t ? `${code} ${t}` : code}
          data-plan-chip={code}
          className="inline-flex min-w-0 max-w-full items-baseline gap-2 rounded-sm border px-2.5 py-1 text-caption hover:bg-accent"
        >
          <span className="label-mono">{code}</span>
          {t && <span className="min-w-0 truncate font-normal">{t}</span>}
        </Link>
      </span>
    );
  });
  if (inline) return <>{chips}</>;
  return <span className="mt-1 flex flex-wrap gap-2">{chips}</span>;
}

function termName(h: Term, i18n: I18n) {
  return `${termLabel(h.term, i18n.t.periods)}${h.reexam_only ? ` (${i18n.t.course.reexam})` : ""}`;
}

/** CRS-04: a distribution per term (picked with a plain link) plus the per-term history table. */
function Grades({ history, selected, base, i18n, thresholds }: { history: Term[]; selected?: string; base: string; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag } = i18n;
  const current = history.find((h) => h.term === selected) ?? history.find((h) => h.grade_counts) ?? history[0];
  const gc = current.grade_counts;
  return (
    <>
      {history.length > 1 && (
        <nav aria-label={t.course.examTerm} className="mb-5 flex flex-wrap gap-2">
          {history.map((h) => (
            <Link
              key={h.term}
              href={`${base}?term=${h.term}#grades`}
              aria-current={h.term === current.term ? "true" : undefined}
              scroll={false}
              className="inline-flex min-h-9 items-center rounded-sm border px-2.5 text-caption aria-[current]:border-primary aria-[current]:bg-primary aria-[current]:text-primary-foreground hover:bg-accent aria-[current]:hover:bg-primary"
            >
              {termName(h, i18n)}
            </Link>
          ))}
        </nav>
      )}
      <div>
        <GradeDistribution
          caption={`${termName(current, i18n)}${current.inherited_from_code ? `, ${t.course.asCode(current.inherited_from_code)}` : ""}`}
          hidden={current.grades_hidden}
          grades={gc}
          passFail={gc ? { passed: gc.passed, failed: gc.failed } : null}
          i18n={i18n}
          thresholds={thresholds}
        />
        {gc && gc.absent > 0 && (
          <p className="mt-2 text-caption font-normal text-muted-foreground">
            {t.course.absent(plural(gc.absent, t.units.student[0], t.units.student[1], tag))}
          </p>
        )}
      </div>
      <h3 className="mt-10 mb-3 font-medium">{t.course.allTerms}</h3>
      <HistoryTable history={history} i18n={i18n} thresholds={thresholds} />
    </>
  );
}

function HistoryTable({ history, i18n, thresholds }: { history: Term[]; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag, href } = i18n;
  const th = t.course.th;
  const none = <span className="text-muted-foreground">{t.common.noData}</span>;
  const tooFew = <span className="text-muted-foreground">{t.course.tooFew}</span>;
  return (
    <>
      <p className="mb-2 text-caption font-normal text-muted-foreground sm:hidden">{t.course.scrollHint}</p>
      {/* Focusable so keyboard users can scroll it in every browser (WCAG 2.1.1). */}
      <div tabIndex={0} role="region" aria-label={t.course.tableLabel} className="overflow-x-auto rounded-sm">
        <table className="w-full min-w-[36rem] text-left tabular-nums">
          <caption className="sr-only">{t.course.tableCaption}</caption>
          <thead className="label-mono text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pr-4 font-medium">{th.term}</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">{th.avg}</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">{th.fail}</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">{th.graded}</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">{th.rating}</th>
              <th scope="col" className="py-2 text-right font-medium">{th.responses}</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => {
              const grades = h.grades_hidden ? (
                <span className="text-muted-foreground">{t.course.hiddenCell}</span>
              ) : h.grade_state === "no_data" ? (
                none
              ) : null;
              const few = h.students != null && h.students < thresholds.minShareN;
              return (
                <tr key={h.term} className="border-b">
                  <th scope="row" className="py-2 pr-4 font-normal">
                    {termName(h, i18n)}
                    {h.inherited_from_code && (
                      <Link href={href(`/course/${h.inherited_from_code}`)} className="ml-2 label-mono text-link underline">
                        {t.course.asCode(h.inherited_from_code)}
                      </Link>
                    )}
                  </th>
                  {grades ? (
                    // Left-aligned so the note starts in view on phones instead of past the scroll edge.
                    <td colSpan={3} className="py-2 pr-4 text-left text-caption font-normal whitespace-nowrap sm:text-right">
                      {grades}
                    </td>
                  ) : (
                    <>
                      <td className="py-2 pr-4 text-right">
                        {few ? tooFew : (fixed(h.avg_grade, 1, tag) ?? <span className="text-muted-foreground">—</span>)}
                      </td>
                      <td className="py-2 pr-4 text-right">{few ? tooFew : h.fail_pct != null ? `${fixed(h.fail_pct, 0, tag)}%` : none}</td>
                      <td className="py-2 pr-4 text-right">{h.students?.toLocaleString(tag) ?? none}</td>
                    </>
                  )}
                  <td className="py-2 pr-4 text-right">{fixed(h.rating, 1, tag) ?? none}</td>
                  <td className="py-2 text-right">{h.votes?.toLocaleString(tag) ?? none}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

const QUESTION_KEYS = ["learning", "motivation", "feedback", "workload"] as const;

/** CRS-05: the distribution of answers per question, its average, and a warning below 10 responses. */
function Evaluations({ ev, i18n, thresholds }: { ev: Schemas["EvalInfo"]; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag } = i18n;
  const rows = QUESTION_KEYS.map((key) => {
    const [label, question, ends] = t.course.questions[key];
    return { key, label, question, ends, m: ev[key], counts: ev.answer_counts[key] };
  });
  const totalVotes = Math.max(...rows.map((r) => r.m.votes));
  return (
    <>
      <ul className="grid gap-x-10 gap-y-8 md:grid-cols-2">
        {rows.map(({ key, label, question, ends, m, counts }) => (
          <li key={key} className="min-w-0">
            <div className="flex items-baseline justify-between gap-4">
              <p className="font-medium">{label}</p>
              {m.average != null && (
                <p className="text-h2 font-semibold tabular-nums">
                  {fixed(m.average, 1, tag)}
                  <span className="text-body font-medium text-muted-foreground"> / 5</span>
                </p>
              )}
            </div>
            <p className="text-caption font-normal text-muted-foreground">{question}</p>
            {m.average == null ? (
              <p className="mt-3 text-caption font-normal text-muted-foreground">{t.common.noData}</p>
            ) : (
              <>
                {counts && <Answers counts={counts} ends={ends} label={label} i18n={i18n} minShareN={thresholds.minShareN} />}
                <div className="mt-2">
                  <SampleSize n={m.votes} small={m.votes < thresholds.fewResponses} i18n={i18n} thresholds={thresholds} one={t.units.response[0]} other={t.units.response[1]} />
                  {m.votes < thresholds.fewResponses && <p className="text-caption font-normal text-muted-foreground">{t.course.fewVotes(thresholds.fewResponses)}</p>}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {ev.overworked_pct != null && totalVotes >= thresholds.fewResponses && (
        <p className="mt-6 text-caption font-normal text-muted-foreground">{t.course.overworked(fixed(ev.overworked_pct, 0, tag) ?? "")}</p>
      )}
    </>
  );
}

/** Five bars for answers 1–5, with counts (and shares from `minShareN` responses) in text. */
function Answers({ counts, ends, label, i18n, minShareN }: { counts: number[]; ends: [string, string]; label: string; i18n: I18n; minShareN: number }) {
  const { t, tag } = i18n;
  const n = counts.reduce((s, x) => s + x, 0);
  const max = Math.max(1, ...counts);
  const pct = percentShares(counts);
  const shares = n >= minShareN;
  return (
    <figure className="mt-3">
      <div aria-hidden className="grid grid-cols-5 gap-1.5">
        {counts.map((x, i) => (
          <div key={i} className="flex flex-col items-center">
            <span className="text-caption font-normal text-muted-foreground tabular-nums">{shares ? shareLabel(x, pct[i]) : x}</span>
            <div className="mt-1 flex h-12 w-full items-end border-b">
              <div className="w-full rounded-t-sm bg-chart-bar" style={{ height: x ? `${Math.max(4, (x / max) * 100)}%` : 0 }} />
            </div>
            <span className="mt-1 font-mono text-label">{i + 1}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between text-caption font-normal text-muted-foreground">
        <span>1 · {ends[0]}</span>
        <span>{ends[1]} · 5</span>
      </figcaption>
      {/* sr-only on a wrapper: tables ignore width, so an sr-only table can widen the page. */}
      <div className="sr-only">
        <table className="whitespace-normal">
          <caption>{t.course.answersCaption(label, ends[0], ends[1])}</caption>
          <tbody>
            {counts.map((x, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                <td>{plural(x, t.units.response[0], t.units.response[1], tag)}</td>
                {shares && <td>{shareLabel(x, pct[i])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function OfficialText({ fields, i18n }: { fields: [string, string | null | undefined][]; i18n: I18n }) {
  const present = fields.filter(([, html]) => plainText(html));
  if (present.length === 0) return null;
  return (
    <Section id="official" title={i18n.t.course.official}>
      <div className="flex flex-col gap-8">
        {present.map(([heading, html]) => (
          <div key={heading}>
            <h3 className="label-mono text-muted-foreground">{heading}</h3>
            <SafeHtml html={html} className="mt-2 [overflow-wrap:anywhere]" />
          </div>
        ))}
      </div>
      <p className="mt-6 text-caption font-normal text-muted-foreground">{i18n.t.course.officialNote}</p>
    </Section>
  );
}

/** CRS-12: schema.org Course. `<` is escaped so scraped text can't close the script element. */
function JsonLd({ course: c, locale }: { course: Course; locale: Locale }) {
  const data = {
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
  return (
    <script
      type="application/ld+json"
      // JSON of our own object with < escaped; no HTML is interpreted.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
