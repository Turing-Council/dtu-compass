import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { GradeDistribution, MIN_SHARE_N } from "@/components/grade-distribution";
import { InfoPopover } from "@/components/info-popover";
import { MetricTile } from "@/components/metric-tile";
import { SafeHtml } from "@/components/safe-html";
import { SampleSize } from "@/components/sample-size";
import { Badge } from "@/components/ui/badge";
import { WeekGrid } from "@/components/week-grid";
import { api, ApiError, type Course, lookupCourse, type Schemas } from "@/lib/api/client";
import { ects, fixed, initials, periodLabel, slotCell, slotTimes, termLabel } from "@/lib/format";
import { percentShares, plural, shareLabel } from "@/lib/grades";
import { plainText } from "@/lib/plain-text";

const FEW_VOTES = 10; // CRS-05: warn below this many evaluation responses
type Term = Schemas["TermHistory"];

/** The course, or notFound() for unknown codes and years. 503/unreachable throws: the route answers 5xx. */
async function loadCourse(code: string, year?: string): Promise<Course> {
  const res = await lookupCourse(code, year);
  return res instanceof ApiError ? notFound() : res;
}

/** Titles for the codes in prerequisite, unlock and successor chips (one batch call; unknown codes are skipped). */
async function titlesFor(codes: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(codes)].slice(0, 100);
  if (unique.length === 0) return new Map();
  try {
    const res = await api.getCourses({ codes: unique, detail: "summary" });
    return new Map(res.courses.map((c) => [c.code, c.title_en ?? c.title_da ?? ""]));
  } catch {
    return new Map();
  }
}

const title = (c: Course) => c.title_en ?? c.title_da ?? c.code;

export async function courseMetadata(code: string, year?: string): Promise<Metadata> {
  const c = await loadCourse(code, year);
  const facts = [ects(c.ects) && `${ects(c.ects)} ECTS`, c.levels.join("/"), c.languages.join(", ")].filter(Boolean).join(", ");
  const description = plainText(
    `Grades, evaluations and prerequisites for DTU course ${c.code} ${title(c)} (${facts}). ${plainText(c.text?.description_untrusted)}`,
    160,
  );
  const latest = !year || year === c.available_years?.[0];
  return {
    title: `${c.code} ${title(c)}${latest ? "" : ` (${year})`}`,
    description,
    alternates: { canonical: latest ? `/course/${c.code}` : `/course/${c.code}/${year}` },
    openGraph: { title: `${c.code} ${title(c)}`, type: "website" },
  };
}

/**
 * The course page (CRS-01…12), server-rendered with no client JS of its own. The first screen answers
 * "is it good", "does it fit my week" and "what do I need first". `term` picks the grade distribution
 * shown (a plain link per term, so it works without JS).
 */
export async function CoursePage({ code, year, term }: { code: string; year?: string; term?: string }) {
  const c = await loadCourse(code, year);
  const groups = c.prerequisites ?? [];
  const titles = await titlesFor([
    ...groups.flatMap((g) => g.any_of),
    ...(c.unlocks ?? []).map((u) => u.code),
    ...(c.replaced_by ?? []),
    ...c.point_lock_codes,
  ]);
  const stats = c.stats;
  const history = [...(stats?.history ?? [])].reverse(); // newest first
  const text = c.text;
  const facts = [c.levels.join(", "), c.languages.join(", "), c.campus].filter(Boolean);
  const yearPath = year && year !== c.available_years?.[0] ? `/${year}` : "";
  // DTU repeats the Danish title as the English one when there is none: hyphenate it as Danish.
  const titleLang = !c.title_en || c.title_en === c.title_da ? "da" : undefined;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <JsonLd course={c} />

      <header>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="label-mono">{c.code}</span>
          <span className="label-mono text-muted-foreground">{c.academic_year}</span>
          {c.discontinued && <Badge variant="warning">Discontinued</Badge>}
        </p>
        <h1 className="mt-2 text-h1 text-balance hyphens-auto [overflow-wrap:anywhere]" lang={titleLang}>
          {title(c)}
        </h1>
        {c.title_da && c.title_da !== c.title_en && (
          <p lang="da" className="mt-1 text-muted-foreground hyphens-auto [overflow-wrap:anywhere]">
            {c.title_da}
          </p>
        )}
        <p className="mt-3 flex flex-wrap gap-x-2 text-muted-foreground">
          {c.ects != null && <strong className="font-semibold text-foreground">{ects(c.ects)} ECTS</strong>}
          {facts.map((f) => (
            <span key={f} className="before:mr-2 before:content-['·'] first:before:hidden">
              {f}
            </span>
          ))}
        </p>
        {c.discontinued && (c.replaced_by?.length ?? 0) > 0 && (
          <p className="mt-4 rounded-md border px-4 py-3">
            This course is no longer offered. Replaced by <Chips codes={c.replaced_by ?? []} titles={titles} inline />.
          </p>
        )}
        {plainText(text?.highlighted_untrusted) && (
          <div className="mt-4 rounded-md border px-4 py-3">
            <p className="label-mono mb-1 text-muted-foreground">Notice from DTU</p>
            <SafeHtml html={text?.highlighted_untrusted} />
          </div>
        )}
      </header>

      {/* First screen: is it good, does it fit my week, what do I need first */}
      <section aria-labelledby="glance-h" className="mt-6">
        <h2 id="glance-h" className="sr-only">
          At a glance
        </h2>
        <AtAGlance c={c} />
      </section>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        {/* Without a week grid the card is short: don't stretch it to the height of its neighbour. */}
        <Panel id="week" title="Fits your week" className={c.slots.some((s) => slotCell(s)) ? undefined : "md:self-start"}>
          <Week c={c} />
        </Panel>
        <Panel id="before" title="Before you start">
          <BeforeYouStart c={c} titles={titles} />
        </Panel>
      </div>

      {(c.available_years?.length ?? 0) > 1 && (
        <nav aria-label="Other years" className="mt-6 flex flex-wrap items-center gap-2">
          <span className="label-mono text-muted-foreground">Year</span>
          {c.available_years!.map((y, i) => {
            const current = y === c.academic_year;
            return (
              <Badge
                key={y}
                variant={current ? "default" : "outline"}
                render={<Link href={i === 0 ? `/course/${c.code}` : `/course/${c.code}/${y}`} aria-current={current ? "page" : undefined} />}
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
        <Section id="grades" title="Grades">
          <Grades history={history} selected={term} base={`/course/${c.code}${yearPath}`} />
        </Section>
      )}

      {stats && QUESTIONS.some(([key]) => stats.evaluations[key].average != null) && (
        <Section id="evaluations" title="What students said">
          <Evaluations ev={stats.evaluations} />
        </Section>
      )}

      {((c.unlocks?.length ?? 0) > 0 || c.point_lock_codes.length > 0) && (
        <Section id="leads-to" title="Leads to">
          <div className="flex flex-col gap-5">
            {(c.unlocks?.length ?? 0) > 0 && (
              <div>
                <p>Courses that list this one as a prerequisite:</p>
                <Chips codes={c.unlocks!.map((u) => u.code)} titles={titles} />
              </div>
            )}
            {c.point_lock_codes.length > 0 && (
              <div>
                <p>No credit if you also take:</p>
                <Chips codes={c.point_lock_codes} titles={titles} />
              </div>
            )}
          </div>
        </Section>
      )}

      {(c.teachers?.length ?? 0) > 0 && (
        <Section id="teachers" title="Teachers">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.teachers!.map((t) => (
              <li key={t.person_id} className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="label-mono flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                  {initials(t.name)}
                </span>
                <div className="min-w-0">
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {t.profile_url ? (
                      <a href={t.profile_url} className="hover:underline" rel="nofollow noopener noreferrer">
                        {t.name}
                      </a>
                    ) : (
                      t.name
                    )}
                  </p>
                  <p className="text-caption font-normal text-muted-foreground">
                    {t.role === "main" ? "Responsible" : "Co-responsible"} ·{" "}
                    <Link href={`/search?${new URLSearchParams({ teacher: t.person_id, tname: t.name })}`} className="text-link underline">
                      Their courses
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="details" title="Course details">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">
          <Fact label="Exam">
            {c.exam_forms.length ? c.exam_forms.join(", ") : null}
            {c.exam_slot && <span className="block text-caption text-muted-foreground">Exam slot {c.exam_slot}</span>}
          </Fact>
          <Fact label="Aids">{c.aids}</Fact>
          <Fact label="Grading">{c.grading_scale}</Fact>
          <Fact label="Duration">{c.duration_weeks ? plural(c.duration_weeks, "week", "weeks") : null}</Fact>
          <Fact label="Department">{c.department_name ?? c.department_code}</Fact>
          <Fact label="Campus">{c.campus}</Fact>
        </dl>
      </Section>

      {text && (
        <OfficialText
          fields={[
            ["General course objectives", text.description_untrusted],
            ["Learning objectives", text.objectives_untrusted],
            ["Content", text.content_untrusted],
            ["Scope and form", text.scope_and_form_untrusted],
            ["Exam", text.exam_untrusted],
            ["Remarks", text.remarks_untrusted],
          ]}
        />
      )}

      <Section id="sources" title="Sources">
        <ul className="flex flex-col gap-2">
          <li>
            <a href={c.links.kurser_url} className="text-link underline">
              Official course page on kurser.dtu.dk
            </a>
          </li>
          {c.links.grades_url && (
            <li>
              <a href={c.links.grades_url} className="text-link underline">
                Latest grades on karakterer.dtu.dk
              </a>
            </li>
          )}
          <li>
            <a href="https://evaluering.dtu.dk/CourseSearch" className="text-link underline">
              Course evaluations on evaluering.dtu.dk
            </a>{" "}
            <span className="text-caption text-muted-foreground">(search for {c.code})</span>
          </li>
        </ul>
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

const WORKLOAD_WORDS = ["Much lower than expected", "Lower than expected", "As expected", "Higher than expected", "Much higher than expected"];
const GRADED = { one: "graded in total", other: "graded in total" };

function AtAGlance({ c }: { c: Course }) {
  const g = c.stats?.grade;
  const ev = c.stats?.evaluations;
  if ((!g || g.state === "no_data") && ev?.rating.average == null && ev?.workload.average == null) {
    return <Empty>No grades or evaluations yet. This may be a new course.</Empty>;
  }
  const hidden = g?.state === "hidden";
  const few = !hidden && g?.students != null && g.students < MIN_SHARE_N;
  const inherited = [
    ...new Set((c.stats?.history ?? []).flatMap((h) => (h.inherited_from_code && h.grade_state === "ok" ? [h.inherited_from_code] : []))),
  ];
  const asOld = inherited.length ? <span className="text-muted-foreground">Includes terms as {inherited.join(", ")}</span> : undefined;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile id="rating" label="Rating" explain="Average answer to “Overall, I think the course is good” in DTU's course evaluations, from 1 (strongly disagree) to 5 (strongly agree), over every evaluated term.">
        <MetricTile className="h-full" label="Rating" value={fixed(ev?.rating.average)} unit="/ 5" sampleSize={ev?.rating.votes ?? null} />
      </Tile>
      <Tile id="workload" label="Workload" explain="Average answer to “The time I spent on the course was…”, from 1 (much less than expected for the ECTS) to 5 (much more). 3 means as expected.">
        <MetricTile
          className="h-full"
          label="Workload"
          value={fixed(ev?.workload.average)}
          unit="/ 5"
          sampleSize={ev?.workload.votes ?? null}
          detail={ev?.workload.average != null ? WORKLOAD_WORDS[Math.min(4, Math.max(0, Math.round(ev.workload.average) - 1))] : undefined}
        />
      </Tile>
      <Tile id="pass" label="Pass rate" explain="Share of graded students who passed (02 or better, or “passed”), over every term with published grades. Students who didn't show up are not counted. Source: karakterer.dtu.dk.">
        <MetricTile
          className="h-full"
          label="Pass rate"
          value={hidden || few ? null : fixed(g?.pass_pct, 0)}
          unit="%"
          missing={hidden ? "hidden" : few ? "few" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={GRADED}
          detail={asOld}
        />
      </Tile>
      <Tile id="avg" label="Average grade" explain="Mean grade on the 7-step scale (−3 to 12) of graded students, over every term with published grades. Pass/fail courses have no average. Source: karakterer.dtu.dk.">
        <MetricTile
          className="h-full"
          label="Average grade"
          value={hidden || few || g?.pass_fail_only ? null : fixed(g?.avg_grade)}
          missing={hidden ? "hidden" : g?.pass_fail_only ? "passfail" : few ? "few" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={GRADED}
          detail={asOld}
        />
      </Tile>
    </div>
  );
}

function Tile({ id, label, explain, children }: { id: string; label: string; explain: string; children: ReactNode }) {
  return (
    <div className="relative min-w-0">
      {children}
      <div className="absolute top-3 right-3">
        <InfoPopover id={`info-${id}`} label={label}>
          <p>{explain}</p>
        </InfoPopover>
      </div>
    </div>
  );
}

const PERIOD_ORDER = ["autumn", "jan", "spring", "jun", "jul", "aug"];
const THREE_WEEK = ["jan", "jun", "jul", "aug"];

/** One line per period, so a two-period course says which days belong to which: "Autumn: Mon 8–12, Thu 13–17". */
function Week({ c }: { c: Course }) {
  const times: Record<string, string[]> = {
    autumn: slotTimes(c.slots.filter((s) => s.startsWith("E"))),
    spring: slotTimes(c.slots.filter((s) => s.startsWith("F"))),
  };
  const periods = [...new Set([...c.offered_periods, ...Object.keys(times).filter((p) => times[p].length)])].sort(
    (a, b) => PERIOD_ORDER.indexOf(a) - PERIOD_ORDER.indexOf(b),
  );
  const detail = (p: string) =>
    times[p] ? (times[p].length ? times[p].join(", ") : "times not published") : THREE_WEEK.includes(p) ? "3-week period, full days" : null;
  return (
    <div className="flex flex-col gap-3">
      {periods.length === 0 ? (
        <p className="text-muted-foreground">Schedule not published</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {periods.map((p) => (
            <li key={p}>
              <span className="font-medium">{periodLabel(p)}</span>
              {detail(p) && <span className={times[p]?.length ? "font-medium" : "text-muted-foreground"}>: {detail(p)}</span>}
            </li>
          ))}
        </ul>
      )}
      <WeekGrid slots={c.slots} />
      {c.exam_forms.length > 0 && (
        <p className="text-caption text-muted-foreground">
          Exam: {c.exam_forms.join(", ")}
          {c.exam_slot && ` · exam slot ${c.exam_slot}`}
        </p>
      )}
    </div>
  );
}

const KIND_ORDER = ["mandatory", "academic", "recommended"];
const KINDS: Record<string, string> = { mandatory: "Required", academic: "Expected knowledge", recommended: "Recommended" };

/**
 * Prerequisites, one heading per kind. Course groups read as sentences ("or" inside a group, "and"
 * between groups); DTU's free-text hints of the same kind (often one sentence split at commas) go
 * under the same heading, as a short list when there are several.
 */
function BeforeYouStart({ c, titles }: { c: Course; titles: Map<string, string> }) {
  const groups = c.prerequisites ?? [];
  const hints = c.prerequisite_hints ?? [];
  if (groups.length === 0 && hints.length === 0) return <p className="text-muted-foreground">No prerequisites listed.</p>;
  const kinds = [...new Set([...groups, ...hints].map((x) => x.kind))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  return (
    <div className="flex flex-col gap-4">
      {kinds.map((kind) => {
        const mine = groups.filter((g) => g.kind === kind);
        // Scraped text, shown as plain text only.
        const texts = [...new Set(hints.filter((h) => h.kind === kind).map((h) => h.text_untrusted.trim()))].filter(Boolean);
        return (
          <div key={kind}>
            <p className="font-medium">{KINDS[kind] ?? kind}</p>
            {mine.length > 0 && (
              <ul className="mt-1">
                {mine.map((g, i) => (
                  <li key={i} className="mt-2 first:mt-0">
                    {i > 0 && <span className="mb-2 block text-caption text-muted-foreground">and</span>}
                    {g.any_of.length > 1 && <span className="text-caption text-muted-foreground">One of: </span>}
                    <Chips codes={g.any_of} titles={titles} joiner="or" />
                  </li>
                ))}
              </ul>
            )}
            {texts.length === 1 && <p className={`${mine.length ? "mt-3" : "mt-1"} [overflow-wrap:anywhere]`}>{texts[0]}</p>}
            {texts.length > 1 && (
              <ul className={`${mine.length ? "mt-3" : "mt-1"} list-disc pl-5 marker:text-muted-foreground`}>
                {texts.map((t) => (
                  <li key={t} className="[overflow-wrap:anywhere]">
                    {t}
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

function Chips({ codes, titles, inline, joiner }: { codes: string[]; titles: Map<string, string>; inline?: boolean; joiner?: string }) {
  const chips = codes.map((code, i) => {
    const t = titles.get(code);
    return (
      <span key={code} className="inline-flex max-w-full items-baseline">
        {joiner && i > 0 && <span className="mr-2 text-caption text-muted-foreground">{joiner}</span>}
        <Link
          href={`/course/${code}`}
          title={t ? `${code} ${t}` : code}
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

function termName(h: Term) {
  return `${termLabel(h.term)}${h.reexam_only ? " (re-exam)" : ""}`;
}

/** CRS-04: a distribution per term (picked with a plain link) plus the per-term history table. */
function Grades({ history, selected, base }: { history: Term[]; selected?: string; base: string }) {
  const current = history.find((h) => h.term === selected) ?? history.find((h) => h.grade_counts) ?? history[0];
  const gc = current.grade_counts;
  return (
    <>
      {history.length > 1 && (
        <nav aria-label="Exam term" className="mb-5 flex flex-wrap gap-2">
          {history.map((h) => (
            <Link
              key={h.term}
              href={`${base}?term=${h.term}#grades`}
              aria-current={h.term === current.term ? "true" : undefined}
              scroll={false}
              className="inline-flex min-h-9 items-center rounded-sm border px-2.5 text-caption aria-[current]:border-primary aria-[current]:bg-primary aria-[current]:text-primary-foreground hover:bg-accent aria-[current]:hover:bg-primary"
            >
              {termName(h)}
            </Link>
          ))}
        </nav>
      )}
      <div>
        <GradeDistribution
          caption={`${termName(current)}${current.inherited_from_code ? `, as ${current.inherited_from_code}` : ""}`}
          hidden={current.grades_hidden}
          grades={gc}
          passFail={gc ? { passed: gc.passed, failed: gc.failed } : null}
        />
        {gc && gc.absent > 0 && (
          <p className="mt-2 text-caption font-normal text-muted-foreground">
            {plural(gc.absent, "student", "students")} registered but did not show up (not counted above).
          </p>
        )}
      </div>
      <h3 className="mt-10 mb-3 font-medium">All terms</h3>
      <HistoryTable history={history} />
    </>
  );
}

function HistoryTable({ history }: { history: Term[] }) {
  const none = <span className="text-muted-foreground">No data</span>;
  return (
    <>
      <p className="mb-2 text-caption font-normal text-muted-foreground sm:hidden">Scroll sideways for every column →</p>
      {/* Focusable so keyboard users can scroll it in every browser (WCAG 2.1.1). */}
      <div tabIndex={0} role="region" aria-label="Grades and evaluations per term" className="overflow-x-auto rounded-sm">
        <table className="w-full min-w-[36rem] text-left tabular-nums">
          <caption className="sr-only">Grades and evaluations per exam term, newest first</caption>
          <thead className="label-mono text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pr-4 font-medium">Term</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Avg grade</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Fail rate</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Graded</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Rating</th>
              <th scope="col" className="py-2 text-right font-medium">Responses</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => {
              const grades = h.grades_hidden ? (
                <span className="text-muted-foreground">Hidden (≤ 3 students)</span>
              ) : h.grade_state === "no_data" ? (
                none
              ) : null;
              const few = h.students != null && h.students < MIN_SHARE_N;
              return (
                <tr key={h.term} className="border-b">
                  <th scope="row" className="py-2 pr-4 font-normal">
                    {termName(h)}
                    {h.inherited_from_code && (
                      <Link href={`/course/${h.inherited_from_code}`} className="ml-2 label-mono text-link underline">
                        as {h.inherited_from_code}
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
                        {few ? <span className="text-muted-foreground">Too few</span> : (fixed(h.avg_grade) ?? <span className="text-muted-foreground">—</span>)}
                      </td>
                      <td className="py-2 pr-4 text-right">{few ? <span className="text-muted-foreground">Too few</span> : h.fail_pct != null ? `${fixed(h.fail_pct, 0)}%` : none}</td>
                      <td className="py-2 pr-4 text-right">{h.students?.toLocaleString("en") ?? none}</td>
                    </>
                  )}
                  <td className="py-2 pr-4 text-right">{fixed(h.rating) ?? none}</td>
                  <td className="py-2 text-right">{h.votes?.toLocaleString("en") ?? none}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

const QUESTIONS: ["learning" | "motivation" | "feedback" | "workload", string, string, [string, string]][] = [
  ["learning", "Learning", "I have learned a lot from this course", ["Strongly disagree", "Strongly agree"]],
  ["motivation", "Motivation", "The course motivated me to work with the material", ["Strongly disagree", "Strongly agree"]],
  ["feedback", "Feedback", "I received useful feedback during the course", ["Strongly disagree", "Strongly agree"]],
  ["workload", "Workload", "Time spent compared with the ECTS (3 = as expected)", ["Much less", "Much more"]],
];

/** CRS-05: the distribution of answers per question, its average, and a warning below 10 responses. */
function Evaluations({ ev }: { ev: Schemas["EvalInfo"] }) {
  const rows = QUESTIONS.map(([key, label, question, ends]) => ({ key, label, question, ends, m: ev[key], counts: ev.answer_counts[key] }));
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
                  {fixed(m.average)}
                  <span className="text-body font-medium text-muted-foreground"> / 5</span>
                </p>
              )}
            </div>
            <p className="text-caption font-normal text-muted-foreground">{question}</p>
            {m.average == null ? (
              <p className="mt-3 text-caption font-normal text-muted-foreground">No data</p>
            ) : (
              <>
                {counts && <Answers counts={counts} ends={ends} label={label} />}
                <div className="mt-2">
                  <SampleSize n={m.votes} small={m.votes < FEW_VOTES} />
                  {m.votes < FEW_VOTES && (
                    <p className="text-caption font-normal text-muted-foreground">Fewer than {FEW_VOTES} responses: read with care.</p>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {ev.overworked_pct != null && totalVotes >= FEW_VOTES && (
        <p className="mt-6 text-caption font-normal text-muted-foreground">
          {fixed(ev.overworked_pct, 0)}% said the course took much more time than its ECTS suggest.
        </p>
      )}
    </>
  );
}

/** Five bars for answers 1–5, with counts (and shares from MIN_SHARE_N responses) in text. */
function Answers({ counts, ends, label }: { counts: number[]; ends: [string, string]; label: string }) {
  const n = counts.reduce((s, x) => s + x, 0);
  const max = Math.max(1, ...counts);
  const pct = percentShares(counts);
  const shares = n >= MIN_SHARE_N;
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
        <table>
          <caption>{label}: answers from 1 ({ends[0]}) to 5 ({ends[1]})</caption>
          <tbody>
            {counts.map((x, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                <td>{plural(x, "response", "responses")}</td>
                {shares && <td>{shareLabel(x, pct[i])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function OfficialText({ fields }: { fields: [string, string | null | undefined][] }) {
  const present = fields.filter(([, html]) => plainText(html));
  if (present.length === 0) return null;
  return (
    <Section id="official" title="Official course description">
      <div className="flex flex-col gap-8">
        {present.map(([heading, html]) => (
          <div key={heading}>
            <h3 className="label-mono text-muted-foreground">{heading}</h3>
            <SafeHtml html={html} className="mt-2 [overflow-wrap:anywhere]" />
          </div>
        ))}
      </div>
      <p className="mt-6 text-caption font-normal text-muted-foreground">From kurser.dtu.dk, in the language DTU provides.</p>
    </Section>
  );
}

/** CRS-12: schema.org Course. `<` is escaped so scraped text can't close the script element. */
function JsonLd({ course: c }: { course: Course }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: title(c),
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
