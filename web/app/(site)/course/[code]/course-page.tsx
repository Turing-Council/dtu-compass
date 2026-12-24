import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftRightIcon, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, type ReactNode, Suspense } from "react";
import { CourseRow, CourseRowHeader } from "@/components/course-row";
import { GradeDistribution } from "@/components/grade-distribution";
import { JsonLd } from "@/components/json-ld";
import { LinkPending } from "@/components/link-pending";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { RevealOnce } from "@/components/reveal-once";
import { SafeHtml } from "@/components/safe-html";
import { SampleSize } from "@/components/sample-size";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { AskIsland } from "./ask-island";
import { AssistantIsland } from "./assistant-island";
import { PlanIsland } from "./plan-island";
import { ReportIsland } from "./report-island";
import { AtAGlance, Week } from "./course-glance";
import { PrereqGraph } from "./prereq-graph";
import { api, ApiError, type Course, getThresholds, lookupCourse, type Recommendation, type Schemas } from "@/lib/api/client";
import { ects, fixed, initials, periodLabel, termLabel } from "@/lib/format";
import { percentShares, plural, shareLabel } from "@/lib/grades";
import { type I18n, type Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { plainText } from "@/lib/plain-text";
import { breadcrumbLd } from "@/lib/json-ld";
import { alternates, OG_IMAGE, OG_LOCALE, SITE } from "@/lib/seo";
import type { Thresholds } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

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
    // The code, the name and "grades and evaluations" (en) / "karakterer og evalueringer" (da): what students search for.
    title: t.seo.courseTitle(`${heading}${latest ? "" : ` (${year})`}`),
    description,
    alternates: alt,
    // A page's openGraph replaces the layout's, so repeat what the layout set. The latest page gets its image from opengraph-image.tsx (Next does not pass it to /course/CODE/YEAR, which falls back to the static one).
    openGraph: { title: heading, description, type: "website", siteName: "DTU Compass", url: alt.canonical as string, locale: OG_LOCALE[locale], ...(year && { images: [OG_IMAGE] }) },
    twitter: { card: "summary_large_image", title: heading, description, ...(year && { images: [OG_IMAGE.url] }) },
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
  // Chip titles and similar courses are calls of their own: their tiles stream in behind Suspense (never reject).
  // The thresholds gate almost every figure, and without them the route must answer 5xx (lib/api/client.ts), so the
  // shell waits for them; they are kept per release, so a steady-state request makes no call for them.
  const titlesCall = titlesFor(
    [...groups.flatMap((g) => g.any_of), ...(c.unlocks ?? []).map((u) => u.code), ...(c.replaced_by ?? []), ...c.point_lock_codes],
    locale,
  );
  const thresholds = await getThresholds(); // MIN_SHARE_N, SMALL_SAMPLE and FEW_RESPONSES, from get_dataset_info (#76)
  const stats = c.stats;
  const ev = stats?.evaluations;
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
  // Bento tiles that are present; a tile without its partner in a row takes the whole row.
  const hasGrades = history.length > 0;
  const hasWorkload = ev?.workload.average != null;
  const hasEvals = !!ev && QUESTION_KEYS.some((key) => ev[key].average != null);
  let tile = 0; // reveal order

  return (
    <article className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 md:py-12">
      <JsonLd data={courseLd(c, locale)} />
      <JsonLd
        data={breadcrumbLd(SITE, href, [
          { name: `${c.code} ${primary}`, path: `/course/${c.code}` },
          ...(year ? [{ name: year, path: `/course/${c.code}/${year}` }] : []),
        ])}
      />

      {/* The hero sits on the canvas, not in a card: the numbers below and the sections carry the structure (I-2). */}
      <header className="max-w-4xl">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <nav aria-label={c18.crumbs}>
                <ol className="label-mono flex items-center gap-2 text-muted-foreground">
                  <li className="inline-flex items-center gap-2">
                    <Link href={href("/search")} className="inline-flex min-h-6 items-center hover:text-foreground pointer-coarse:min-h-11">
                      {c18.courses}
                    </Link>
                  </li>
                  <li aria-hidden>/</li>
                  <li aria-current="page" className="text-foreground">
                    {/* T2: the card's code chip and title morph into these (Link transitionTypes={[TO_COURSE]} on the card). */}
                    <CourseTransition code={c.code} part="code">
                      <span className="inline-block">{c.code}</span>
                    </CourseTransition>
                  </li>
                </ol>
              </nav>
              <span className="label-mono text-muted-foreground">{c.academic_year}</span>
              {c.discontinued && <Badge variant="warning">{c18.discontinued}</Badge>}
            </div>
            <CourseTransition code={c.code} part="title">
              <h1 className="mt-3 w-fit text-h1 text-balance hyphens-auto [overflow-wrap:anywhere]" lang={primaryLang}>
                {primary}
              </h1>
            </CourseTransition>
            {secondary && secondary !== primary && (
              <p lang={secondaryLang} className="mt-1 text-muted-foreground hyphens-auto [overflow-wrap:anywhere]">
                {secondary}
              </p>
            )}
            <p className="mt-4 flex flex-wrap gap-2">
              {c.ects != null && <Badge variant="neutral">{ects(c.ects, tag)} ECTS</Badge>}
              {c.offered_periods.map((p) => (
                <Badge key={p} variant="neutral">
                  {periodLabel(p, t.periods)}
                </Badge>
              ))}
              {facts.map((f) => (
                <Badge key={f} variant="neutral" className="h-auto min-h-6 whitespace-normal">
                  {f}
                </Badge>
              ))}
            </p>
            <div className="mt-6 flex flex-wrap items-start gap-3">
              {/* CRS-03: filled in by the browser (plans are local); the space is kept so nothing jumps when it appears. */}
              <div data-tour="add-to-plan" className="min-h-(--control-lg) min-w-40">
                <PlanIsland code={c.code} periods={c.offered_periods} locale={locale} s={islandStrings(i18n)} />
              </div>
              {/* CRS-03 / PLAN-11: starts a comparison with this course; /compare has the box for the other codes. Same for every viewer. */}
              <Link href={`${href("/compare")}?${new URLSearchParams({ c: c.code })}`} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "h-auto min-h-(--control-lg) max-w-full py-2 whitespace-normal")}>
                <ArrowLeftRightIcon aria-hidden />
                {c18.compare}
              </Link>
              <AskIsland label={c18.ask} />
            </div>
            {(c.available_years?.length ?? 0) > 1 && (
              <div className="mt-5 flex items-center gap-3">
                <span className="label-mono text-muted-foreground">{c18.year}</span>
                <LinkPicker
                  label={c18.otherYears}
                  i18n={i18n}
                  align="left"
                  current={c.available_years!.indexOf(c.academic_year)}
                  items={c.available_years!.map((y, i) => ({ key: y, label: y, href: href(i === 0 ? `/course/${c.code}` : `/course/${c.code}/${y}`) }))}
                  page
                />
              </div>
            )}
            {c.discontinued && (c.replaced_by?.length ?? 0) > 0 && (
              <p className="mt-5 rounded-md border px-4 py-3">
                {c18.noLongerOffered}{" "}
                <Suspense fallback={<Chips codes={c.replaced_by ?? []} titles={null} i18n={i18n} inline />}>
                  <StreamedChips codes={c.replaced_by ?? []} titles={titlesCall} i18n={i18n} />
                </Suspense>
                .
              </p>
            )}
            {plainText(text?.highlighted_untrusted) && (
              <div className="mt-5 rounded-md border px-4 py-3">
                <p className="label-mono mb-1 text-muted-foreground">{c18.notice}</p>
                <SafeHtml html={text?.highlighted_untrusted} />
              </div>
            )}
          </div>
        {plainText(text?.description_untrusted) && (
          <p className="mt-6 max-w-3xl text-pretty text-muted-foreground">
            {plainText(text?.description_untrusted, 280)}{" "}
            <a href="#official" className="hit-pad inline-flex min-h-6 items-center text-link underline">
              {c18.readFull}
            </a>
          </p>
        )}
      </header>

      <section aria-labelledby="glance-h" className="mt-8">
        <h2 id="glance-h" className="sr-only">
          {c18.glance}
        </h2>
        <AtAGlance c={c} i18n={i18n} thresholds={thresholds} />
      </section>

      {/* The bento (DESIGN.md "Course page"): 12 columns on wide screens, one column on phones. */}
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 lg:grid-cols-12">
        {/* Ordered by what a student asks first: can I take it (prerequisites, week, exam), then how it went for others. */}
        <Suspense fallback={<BeforePanel c={c} titles={null} i18n={i18n} i={tile} />}>
          <StreamedBefore c={c} titles={titlesCall} i18n={i18n} i={tile++} />
        </Suspense>
        <Panel id="week" code={c.code} title={c18.week} i={tile++} className="lg:col-span-8">
          <Week c={c} i18n={i18n} revealKey={`week:${c.code}`} />
        </Panel>
        <Panel id="details" code={c.code} title={c18.details} i={tile++} className="lg:col-span-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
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
        </Panel>
        {hasGrades && (
          <Panel
            id="grades"
            code={c.code}
            title={c18.grades}
            i={tile++}
            className={hasWorkload ? "lg:col-span-8" : "lg:col-span-12"}
            meta={<TermPicker history={history} selected={term} base={href(`/course/${c.code}${yearPath}`)} i18n={i18n} />}
          >
            <Grades code={c.code} history={history} selected={term} i18n={i18n} thresholds={thresholds} />
          </Panel>
        )}
        {hasWorkload && (
          <Panel id="workload" code={c.code} title={c18.workload} i={tile++} className={hasGrades ? "lg:col-span-4" : "lg:col-span-12"}>
            <Workload ev={ev} i18n={i18n} thresholds={thresholds} />
          </Panel>
        )}
        {hasEvals && (
          <Panel id="evaluations" code={c.code} title={c18.evaluations} i={tile++} className="lg:col-span-12">
            <Evaluations code={c.code} ev={ev} i18n={i18n} thresholds={thresholds} />
          </Panel>
        )}
        {hasGrades && (
          <Panel id="terms" code={c.code} title={c18.allTerms} i={tile++} className="lg:col-span-12">
            <HistoryTable history={history} i18n={i18n} thresholds={thresholds} />
          </Panel>
        )}
      </div>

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
                    <Link href={href(`/search?${new URLSearchParams({ teacher: tc.person_id, tname: tc.name })}`)} className="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11">
                      {c18.theirCourses}
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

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

      <Suspense fallback={<SimilarSkeleton />}>
        <Similar call={similarCall} code={c.code} i18n={i18n} thresholds={thresholds} />
      </Suspense>

      <Section id="sources" title={c18.sources}>
        <ul className="flex flex-col gap-2">
          <li>
            <a href={c.links.kurser_url} className="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11">
              {c18.srcKurser}
            </a>
          </li>
          {c.links.grades_url && (
            <li>
              <a href={c.links.grades_url} className="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11">
                {c18.srcGrades}
              </a>
            </li>
          )}
          <li>
            <a href="https://evaluering.dtu.dk/CourseSearch" className="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11">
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

/** CRS-09 "Similar courses", streamed: hidden when the call failed or timed out (see similarTo). */
async function Similar({ call, code, i18n, thresholds }: { call: Promise<Recommendation[]>; code: string; i18n: I18n; thresholds: Thresholds }) {
  const similar = await call;
  if (similar.length === 0) return null;
  const { t, locale, tag, href } = i18n;
  const c18 = t.course;
  return (
    // Streamed in over SimilarSkeleton's space (T15 handoff). Only the wide-screen rows are named for the row → course
    // morph (T2): the phone list renders the same codes (hidden), and a name may be used once per page.
    <Section id="similar" title={c18.similar} className="handoff">
      <p className="text-caption font-normal text-muted-foreground">{c18.similarHint}</p>
      {/* Wide screens: search rows. Phones: two compact lines each (a search row is about six lines there). */}
      <div className="mt-4 hidden lg:block">
        <CourseRowHeader i18n={i18n} />
        <ol>
          {similar.map((s) => (
            <CourseRow key={s.code} c={s} i18n={i18n} thresholds={thresholds} transitionName />
          ))}
        </ol>
      </div>
      <ol className="mt-3 lg:hidden">
        {similar.map((s) => (
          <li key={s.code} className="relative border-b py-2.5">
            <Link prefetch={false} href={href(`/course/${s.code}`)} transitionTypes={[TO_COURSE]} className="group block min-h-6 text-pretty pointer-coarse:min-h-11">
              <span className="label-mono mr-2 text-muted-foreground">{s.code}</span>
              <span className="font-medium [overflow-wrap:anywhere] group-hover:underline">{pick(locale, s.title_en, s.title_da) ?? s.code}</span>
              <LinkPending className="inset-x-0 bottom-0" />
            </Link>
            <span className="mt-0.5 block text-caption font-normal text-muted-foreground tabular-nums">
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
        <Link href={`${href("/search")}?like=${code}`} className="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11">
          {c18.moreLikeThis(code)}
        </Link>
      </p>
    </Section>
  );
}

/**
 * About the height of Similar, so the sections below barely move when it arrives. The heading is a placeholder bar too:
 * a failed call hides the section (CRS-09), and a real "Similar courses" heading would flash and vanish.
 */
function SimilarSkeleton() {
  return (
    <div aria-hidden className="mt-12 border-t pt-6">
      <div className="skeleton mb-5 h-8 w-56 max-w-full" />
      <div className="skeleton h-4 w-72 max-w-full" />
      <div className="mt-4 flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, k) => (
          <div key={k} className="skeleton h-14" />
        ))}
      </div>
    </div>
  );
}

function Section({ id, title, className, children }: { id: string; title: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cn("mt-12 scroll-mt-4 border-t pt-6", className)}>
      <h2 id={`${id}-h`} className="mb-5 text-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * A bento tile: a section under a hairline (no card: I-2), its heading with optional controls on the right (`meta`),
 * revealed `i`-th in the stagger. Below the fold its hairline draws left to right once when it scrolls in (T5).
 * `still`: no entrance (a streamed tile replacing its fallback, which already revealed).
 */
function Panel({ id, code, title, meta, i, still, className, children }: { id: string; code: string; title: string; meta?: ReactNode; i: number; still?: boolean; className?: string; children: ReactNode }) {
  return (
    <RevealOnce
      as="section"
      k={`line:${code}:${id}`}
      attr="data-line"
      id={id}
      aria-labelledby={`${id}-h`}
      className={cn(
        "relative min-w-0 scroll-mt-4 pt-5 before:absolute before:inset-x-0 before:top-0 before:h-px before:origin-left before:bg-border before:transition-[scale] before:duration-400 data-[line=pending]:before:scale-x-0",
        !still && "reveal",
        className,
      )}
      style={{ "--i": i } as CSSProperties}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 id={`${id}-h`} className="text-card-title">
          {title}
        </h2>
        {meta}
      </div>
      {children}
    </RevealOnce>
  );
}

/**
 * Ring from 12 o'clock filled to `value` (0..1; null: the empty track) in the solid chart colour.
 * Decorative: the children (centred) and the text around it carry the number.
 */
/** "78%", or "78 %" in Danish (as the rest of the Danish page writes it). */
const percent = (value: string | null, i18n: I18n) => `${value}${i18n.locale === "da" ? " " : ""}%`;

function Ring({ value, className, children }: { value: number | null; className?: string; children: ReactNode }) {
  const r = 42;
  const v = value == null ? 0 : Math.min(1, value);
  return (
    <div className={cn("relative shrink-0", className)}>
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="6" className="stroke-chart-track" />
        {value != null && value > 0 && (
          // pathLength 1: the dash is the share. While its list waits below the fold ([data-draw=pending]) the dash is
          // pushed out of view, then slides in (stroke-dashoffset: paint only, on a tiny SVG, once).
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={`${v} 1`}
            style={{ "--v": v } as CSSProperties}
            className="stroke-chart-bar transition-[stroke-dashoffset,opacity] duration-400 in-data-[draw=pending]:[stroke-dashoffset:var(--v)] in-data-[draw=pending]:opacity-0"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** The workload answers as a heat strip on one orange ramp (1 = much less time than the ECTS suggest, 5 = much more). */
function Workload({ ev, i18n, thresholds }: { ev: Schemas["EvalInfo"]; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag } = i18n;
  const m = ev.workload;
  const counts = ev.answer_counts.workload;
  const ends = t.course.questions.workload[2];
  const n = counts?.reduce((s, x) => s + x, 0) ?? 0;
  const pct = counts ? percentShares(counts) : [];
  const top = Math.max(1, ...(counts ?? []));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="flex items-baseline gap-1 text-number tabular-nums">
          {fixed(m.average, 1, tag)}
          <span className="text-body font-medium text-muted-foreground">/ 5</span>
        </p>
        {m.average != null && <p className="text-caption">{t.course.workloadWords[Math.min(4, Math.max(0, Math.round(m.average) - 1))]}</p>}
      </div>
      {counts && n > 0 && (
        <figure>
          <div className="grid grid-cols-5 gap-1.5">
            {counts.map((x, k) => (
              <div key={k} className="flex min-w-0 flex-col items-center gap-1">
                <div
                  aria-hidden
                  className="h-10 w-full rounded-md border border-accent-hcai/50"
                  style={{ backgroundColor: `color-mix(in srgb, var(--accent-hcai) ${Math.round((x / top) * 100)}%, transparent)` }}
                />
                <span className="text-label">{k + 1}</span>
                <span className="text-caption font-normal text-muted-foreground tabular-nums">{n >= thresholds.minShareN ? shareLabel(x, pct[k]) : x}</span>
              </div>
            ))}
          </div>
          <figcaption className="mt-1 flex justify-between gap-2 text-caption font-normal text-muted-foreground">
            <span>1 · {ends[0]}</span>
            <span className="text-right">{ends[1]} · 5</span>
          </figcaption>
        </figure>
      )}
      <SampleSize n={m.votes} small={m.votes < thresholds.fewResponses} i18n={i18n} thresholds={thresholds} one={t.units.response[0]} other={t.units.response[1]} />
      {ev.overworked_pct != null && m.votes >= thresholds.fewResponses && (
        <p className="text-caption font-normal text-muted-foreground">{t.course.overworked(fixed(ev.overworked_pct, 0, tag) ?? "")}</p>
      )}
    </div>
  );
}

/**
 * "Before you start": the prerequisite graph (courses only), then the no-double-credit courses and DTU's free-text
 * hints side by side. `titles` null renders placeholder bars for the node titles (the Suspense fallback).
 */
function BeforePanel({ c, titles, i18n, i, streamed }: { c: Course; titles: Map<string, string> | null; i18n: I18n; i: number; streamed?: boolean }) {
  const c18 = i18n.t.course;
  const hints = c.prerequisite_hints ?? [];
  return (
    <Panel id="before" code={c.code} title={c18.before} i={i} still={streamed} className="lg:col-span-12">
      <PrereqGraph c={c} titles={titles} fade={streamed} i18n={i18n} title={title(c, i18n.locale)} />
      {(c.point_lock_codes.length > 0 || hints.length > 0) && (
        <div className="mt-6 grid gap-6 border-t pt-6 md:grid-cols-2">
          {c.point_lock_codes.length > 0 && (
            <section>
              <h3 className="label-mono text-muted-foreground">{c18.pointLock}</h3>
              <p className="mt-1 mb-3 text-caption text-muted-foreground">{c18.pointLockHint}</p>
              <Chips codes={c.point_lock_codes} titles={titles} fade={streamed} i18n={i18n} />
            </section>
          )}
          {hints.length > 0 && (
            <section>
              <h3 className="label-mono mb-3 text-muted-foreground">{c18.priorNotes}</h3>
              <BeforeYouStart c={c} titles={titles} i18n={i18n} hintsOnly />
            </section>
          )}
        </div>
      )}
    </Panel>
  );
}

async function StreamedBefore({ titles, ...rest }: { c: Course; titles: Promise<Map<string, string>>; i18n: I18n; i: number }) {
  // Replaces the fallback in place: no second entrance, only the titles fade in over their placeholder bars (T15).
  return <BeforePanel {...rest} titles={await titles} streamed />;
}

async function StreamedChips({ codes, titles, i18n }: { codes: string[]; titles: Promise<Map<string, string>>; i18n: I18n }) {
  return <Chips codes={codes} titles={await titles} fade i18n={i18n} inline />;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || (Array.isArray(children) && children.every((x) => !x));
  if (empty) return null;
  return (
    <div className="min-w-0">
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd className="mt-1 tabular-nums [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export { AtAGlance, Week };

const KIND_ORDER = ["mandatory", "academic", "recommended"];

/**
 * Prerequisites, one heading per kind. Course groups read as sentences ("or" inside a group, "and"
 * between groups); DTU's free-text hints of the same kind (often one sentence split at commas) go
 * under the same heading, as a short list when there are several.
 */
export function BeforeYouStart({ c, titles, i18n, hintsOnly }: { c: Course; titles: Map<string, string> | null; i18n: I18n; hintsOnly?: boolean }) {
  const c18 = i18n.t.course;
  const groups = hintsOnly ? [] : (c.prerequisites ?? []);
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
    added: t.common.added,
    passedChip: t.plan.passedChip,
  };
}

/** Prerequisite-graph nodes: glass chips with the code and title. `titles` null: a placeholder bar while titles load. */
function Chips({ codes, titles, inline, joiner, fade, i18n }: { codes: string[]; titles: Map<string, string> | null; inline?: boolean; joiner?: string; fade?: boolean; i18n: I18n }) {
  const chips = codes.map((code, i) => {
    const t = titles?.get(code);
    return (
      <span key={code} className="inline-flex max-w-full items-baseline">
        {joiner && i > 0 && <span className="mr-2 text-caption text-muted-foreground">{joiner}</span>}
        <Link
          href={i18n.href(`/course/${code}`)}
          title={t ? `${code} ${t}` : code}
          data-plan-chip={code}
          className="tactile-sm relative inline-flex min-w-0 max-w-full items-baseline gap-2 rounded-md border bg-glass px-2.5 py-1.5 text-caption hover:border-border-hover hover:bg-glass-hover pointer-coarse:min-h-11 pointer-coarse:items-center"
        >
          <span className="label-mono">{code}</span>
          {t && <span className={cn("min-w-0 truncate font-normal", fade && "handoff")}>{t}</span>}
          {!titles && <span aria-hidden className="skeleton h-3 w-24 self-center" />}
          <LinkPending className="inset-x-2 bottom-0" />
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

const currentTerm = (history: Term[], selected?: string) => history.find((h) => h.term === selected) ?? history.find((h) => h.grade_counts) ?? history[0];

/** CRS-04: the term picker in the grades tile's header (plain links, so it works without JS). */
function TermPicker({ history, selected, base, i18n }: { history: Term[]; selected?: string; base: string; i18n: I18n }) {
  if (history.length < 2) return null;
  const current = currentTerm(history, selected);
  return (
    <LinkPicker
      label={i18n.t.course.examTerm}
      i18n={i18n}
      align="right"
      current={history.indexOf(current)}
      items={history.map((h) => ({ key: h.term, label: termName(h, i18n), href: `${base}?term=${h.term}#grades` }))}
    />
  );
}

/**
 * One of many links (newest first) as "‹ current ▾ ›": steps to the earlier and later one, and the whole list in a
 * <details> dropdown. No JS: keyed on the current item, so it remounts closed after a client-side navigation.
 */
function LinkPicker({ label, items, current, align, page, i18n }: { label: string; items: { key: string; label: string; href: string }[]; current: number; align: "left" | "right"; page?: boolean; i18n: I18n }) {
  const c18 = i18n.t.course;
  const earlier = items[current + 1];
  const later = items[current - 1];
  const step = "inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-input hover:bg-glass-hover pointer-coarse:size-11";
  // T22: a chevron's tip carries less mass than its tails, so it sits half a pixel toward the side it points to.
  const stepLink = (it: (typeof items)[number] | undefined, word: string, Icon: typeof ChevronLeft, nudge: string) =>
    it ? (
      <Link href={it.href} scroll={!!page} aria-label={`${word}: ${it.label}`} title={it.label} className={cn(step, "tactile-sm")}>
        <Icon aria-hidden className={cn("size-4", nudge)} />
      </Link>
    ) : (
      <span aria-hidden className={cn(step, "opacity-35")}>
        <Icon className={cn("size-4", nudge)} />
      </span>
    );
  return (
    <nav aria-label={label} className="flex items-center gap-1.5">
      {stepLink(earlier, c18.earlier, ChevronLeft, "-translate-x-[0.5px]")}
      {/* Opened from the keyboard (summary :focus-visible; a mouse click doesn't set it) the menu just appears. */}
      <details key={items[current]?.key} className="group relative [&:has(>summary:focus-visible)>div]:animate-none">
        <summary className="tactile-sm inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-md border border-input bg-glass px-3.5 text-caption whitespace-nowrap hover:bg-glass-hover pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
          <span className="tabular-nums">{items[current]?.label}</span>
          {/* `rotate`, not `transform`: Tailwind 4's rotate-* sets the rotate property (T27). Nudged toward its tip (T22). */}
          <ChevronDown aria-hidden className="size-4 translate-y-[0.5px] transition-[rotate,translate] duration-150 group-open:rotate-180 group-open:-translate-y-[0.5px]" />
        </summary>
        {/* T17: grows out of the summary (origin on its side), 150 ms, closes instantly. The panel pops; the list inside
            scrolls with faded edges (T28) — two elements, because both are `animation`s. Items: 16 − 4 = 12 px (T23). */}
        <div
          className={cn(
            "absolute z-20 mt-2 w-max rounded-lg border border-border-float bg-popover p-1 text-popover-foreground shadow-lg group-open:animate-in group-open:fade-in-0 group-open:zoom-in-95 group-open:duration-150",
            align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left",
          )}
        >
          <ul className="edge-fade-y max-h-72 overflow-y-auto">
            {items.map((it, i) => (
              <li key={it.key}>
                <Link
                  href={it.href}
                  scroll={!!page}
                  aria-current={i === current ? (page ? "page" : "true") : undefined}
                  className="flex min-h-9 items-center rounded-md px-3 text-caption tabular-nums hover:bg-glass-hover aria-[current]:bg-primary aria-[current]:text-primary-foreground pointer-coarse:min-h-11"
                >
                  {it.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </details>
      {stepLink(later, c18.later, ChevronRight, "translate-x-[0.5px]")}
    </nav>
  );
}

/** CRS-04: the distribution of the picked term, with the term before it (same kind: exam or re-exam) as ghost bars. */
function Grades({ code, history, selected, i18n, thresholds }: { code: string; history: Term[]; selected?: string; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag } = i18n;
  const current = currentTerm(history, selected);
  const gc = current.grade_counts;
  const prev = history.slice(history.indexOf(current) + 1).find((h) => h.reexam_only === current.reexam_only && !h.grades_hidden && h.grade_counts);
  return (
    <div>
      <GradeDistribution
        caption={`${termName(current, i18n)}${current.inherited_from_code ? `, ${t.course.asCode(current.inherited_from_code)}` : ""}`}
        hidden={current.grades_hidden}
        grades={gc}
        passFail={gc ? { passed: gc.passed, failed: gc.failed } : null}
        previous={prev?.grade_counts ? { label: termName(prev, i18n), grades: prev.grade_counts } : null}
        i18n={i18n}
        thresholds={thresholds}
        revealKey={`grades:${code}`}
      />
      {gc && gc.absent > 0 && (
        <p className="mt-2 text-caption font-normal text-muted-foreground">
          {t.course.absent(plural(gc.absent, t.units.student[0], t.units.student[1], tag))}
        </p>
      )}
    </div>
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

/**
 * CRS-05: an arc per question (the share who answered 4 or 5, with its n and average), then the distribution of
 * answers per question, its average and a warning below `fewResponses`, in a disclosure. Workload has its own tile.
 */
function Evaluations({ code, ev, i18n, thresholds }: { code: string; ev: Schemas["EvalInfo"]; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag } = i18n;
  const rows = QUESTION_KEYS.map((key) => {
    const [label, question, ends] = t.course.questions[key];
    return { key, label, question, ends, m: ev[key], counts: ev.answer_counts[key] };
  });
  const totalVotes = Math.max(...rows.map((r) => r.m.votes));
  const arcs = rows.filter((r) => r.key !== "workload" && r.m.average != null);
  return (
    <>
      {arcs.length > 0 && (
        // T5: below the fold, each ring's stroke draws from 12 o'clock to its value once when the row scrolls in.
        <RevealOnce as="ul" k={`evals:${code}`} attr="data-draw" className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          {arcs.map(({ key, label, m }) => {
            // Shares only from `minShareN` responses, as in Answers; below it the ring stays empty and shows the average.
            const share = m.votes >= thresholds.minShareN ? m.share_4_5_pct : null;
            return (
              <li key={key} className="flex min-w-0 flex-col items-center gap-1 rounded-lg border bg-glass p-4 text-center">
                <Ring value={share != null ? share / 100 : null} className="size-24">
                  <span className="text-xl font-semibold tabular-nums">{share != null ? percent(fixed(share, 0, tag), i18n) : fixed(m.average, 1, tag)}</span>
                </Ring>
                <p className="mt-1 font-medium">{label}</p>
                <p className="text-caption font-normal text-muted-foreground">
                  {share != null && <span className="block">{t.course.agree}</span>}
                  <span className="block tabular-nums">{fixed(m.average, 1, tag)} / 5</span>
                </p>
                <SampleSize n={m.votes} small={m.votes < thresholds.fewResponses} i18n={i18n} thresholds={thresholds} one={t.units.response[0]} other={t.units.response[1]} className="justify-center" />
              </li>
            );
          })}
        </RevealOnce>
      )}
      {totalVotes < thresholds.fewResponses && <p className="mt-3 text-caption font-normal text-muted-foreground">{t.course.fewVotes(thresholds.fewResponses)}</p>}
      {/* CRS-05: the distributions themselves, open by default; the disclosure only lets a reader fold them away. */}
      <details open className="mt-5 border-t pt-4">
        <summary className="min-h-6 cursor-pointer py-1 font-medium pointer-coarse:min-h-11">{t.course.allAnswers}</summary>
        <ul className="mt-4 grid gap-x-10 gap-y-8 lg:grid-cols-2">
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
      </details>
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
            <span className="mt-1 text-label">{i + 1}</span>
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
