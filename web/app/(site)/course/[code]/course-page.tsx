import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import sanitizeHtml from "sanitize-html";
import { InfoPopover } from "@/components/info-popover";
import { MetricTile } from "@/components/metric-tile";
import { SafeHtml } from "@/components/safe-html";
import { SampleSize } from "@/components/sample-size";
import { Badge } from "@/components/ui/badge";
import { WeekGrid } from "@/components/week-grid";
import { Unavailable } from "@/components/unavailable";
import { api, ApiError, type Course, isUnavailable, type Schemas } from "@/lib/api/client";
import { ects, examPeriod, fixed, initials, periodLabel, termLabel } from "@/lib/format";
import { plural } from "@/lib/grades";

const FEW_VOTES = 10; // CRS-05: warn below this many evaluation responses

/** One request, many readers: the page and its metadata share this lookup. */
export const loadCourse = cache(async (code: string, year?: string): Promise<Course> => {
  try {
    const res = await api.getCourses({ codes: [code], detail: "full", academic_year: year });
    return res.courses[0] ?? notFound();
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 422)) notFound();
    throw e;
  }
});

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

const plain = (html: string | null | undefined) =>
  html ? sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, " ").trim() : "";

const title = (c: Course) => c.title_en ?? c.title_da ?? c.code;

export async function courseMetadata(code: string, year?: string): Promise<Metadata> {
  let c: Course;
  try {
    c = await loadCourse(code, year);
  } catch (e) {
    if (isUnavailable(e)) return { title: code, robots: { index: false } };
    throw e;
  }
  const facts = [ects(c.ects) && `${ects(c.ects)} ECTS`, c.levels.join("/"), c.languages.join(", ")].filter(Boolean).join(", ");
  const about = plain(c.text?.description_untrusted);
  const description = `Grades, evaluations and prerequisites for DTU course ${c.code} ${title(c)} (${facts}).${about ? ` ${about}` : ""}`;
  return {
    title: `${c.code} ${title(c)}${year ? ` (${year})` : ""}`,
    description: description.length > 160 ? `${description.slice(0, 157).trimEnd()}…` : description,
    alternates: { canonical: year ? `/course/${c.code}/${year}` : `/course/${c.code}` },
    openGraph: { title: `${c.code} ${title(c)}`, type: "website" },
  };
}

/**
 * The course page (CRS-01…12), server-rendered with no client JS of its own: metric explanations are
 * native popovers and the charts are plain HTML/SVG. `year` selects a historical offering.
 */
export async function CoursePage({ code, year }: { code: string; year?: string }) {
  let c: Course;
  try {
    c = await loadCourse(code, year);
  } catch (e) {
    if (isUnavailable(e)) return <Unavailable />;
    throw e;
  }
  const groups = c.prerequisites ?? [];
  const titles = await titlesFor([
    ...groups.flatMap((g) => g.any_of),
    ...(c.unlocks ?? []).map((u) => u.code),
    ...(c.replaced_by ?? []),
    ...c.previous_codes,
    ...c.point_lock_codes,
  ]);
  const stats = c.stats;
  const history = [...(stats?.history ?? [])].reverse(); // newest first
  const latestGraded = history.find((h) => h.grade_state === "ok" && !h.inherited_from_code);
  const inherited = [...new Set(history.flatMap((h) => (h.inherited_from_code ? [h.inherited_from_code] : [])))];
  // Predecessor codes whose grades are pooled into the headline numbers (CAT-17).
  const inheritedGrades = [
    ...new Set(history.flatMap((h) => (h.inherited_from_code && h.grade_state === "ok" ? [h.inherited_from_code] : []))),
  ];
  // Seasons the week grid already names; the period line lists only the rest (January, June, ...).
  const gridPeriods = new Set<string>(c.slots.map((s) => (s.startsWith("E") ? "autumn" : s.startsWith("F") ? "spring" : "")));
  const otherPeriods = c.offered_periods.filter((p) => !gridPeriods.has(p));
  const text = c.text;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <JsonLd course={c} />

      {/* Header: identity, facts, year switcher */}
      <header>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="label-mono">{c.code}</span>
          <span className="label-mono text-muted-foreground">{c.academic_year}</span>
          {c.discontinued && <Badge variant="warning">Discontinued</Badge>}
        </p>
        <h1 className="mt-2 text-h1 text-balance">{title(c)}</h1>
        {c.title_da && c.title_da !== c.title_en && (
          <p lang="da" className="mt-1 text-muted-foreground">
            {c.title_da}
          </p>
        )}
        <ul aria-label="Course facts" className="mt-4 flex flex-wrap gap-2">
          {c.ects != null && (
            <li>
              <Badge variant="outline">{ects(c.ects)} ECTS</Badge>
            </li>
          )}
          {c.levels.map((l) => (
            <li key={l}>
              <Badge variant="outline">{l}</Badge>
            </li>
          ))}
          {c.languages.map((l) => (
            <li key={l}>
              <Badge variant="outline">{l}</Badge>
            </li>
          ))}
          {c.campus && (
            <li>
              <Badge variant="outline">{c.campus}</Badge>
            </li>
          )}
        </ul>

        {c.discontinued && (c.replaced_by?.length ?? 0) > 0 && (
          <p className="mt-6 rounded-md border px-4 py-3">
            This course is no longer offered. Replaced by{" "}
            <ChipList codes={c.replaced_by ?? []} titles={titles} inline />.
          </p>
        )}
        {text?.highlighted_untrusted && plain(text.highlighted_untrusted) && (
          <div className="mt-6 rounded-md border px-4 py-3">
            <p className="label-mono mb-1 text-muted-foreground">Notice from DTU</p>
            <SafeHtml html={text.highlighted_untrusted} />
          </div>
        )}

        <dl className="mt-8 grid gap-x-8 gap-y-6 border-t pt-6 sm:grid-cols-2 lg:grid-cols-[auto_1fr_1fr]">
          <div className="sm:row-span-2">
            <dt className="label-mono text-muted-foreground">Schedule</dt>
            <dd className="mt-2">
              {otherPeriods.length > 0 && <p>{otherPeriods.map(periodLabel).join(", ")}</p>}
              {c.slots.length > 0 ? (
                <WeekGrid slots={c.slots} className="mt-2" />
              ) : (
                c.offered_periods.length === 0 && <p className="text-muted-foreground">Schedule not published</p>
              )}
            </dd>
          </div>
          <Fact label="Exam">
            {c.exam_forms.length ? c.exam_forms.join(", ") : null}
            {c.exam_slot && <span className="block text-caption text-muted-foreground">Exam slot {c.exam_slot}</span>}
          </Fact>
          <Fact label="Aids">{c.aids}</Fact>
          <Fact label="Grading">{c.grading_scale}</Fact>
          <Fact label="Duration">{c.duration_weeks ? plural(c.duration_weeks, "week", "weeks") : null}</Fact>
          <Fact label="Department">{c.department_name ?? c.department_code}</Fact>
        </dl>

        {(c.available_years?.length ?? 0) > 1 && (
          <nav aria-label="Other years" className="mt-6 flex flex-wrap items-center gap-2">
            <span className="label-mono text-muted-foreground">Year</span>
            {c.available_years!.map((y, i) => {
              const href = i === 0 ? `/course/${c.code}` : `/course/${c.code}/${y}`;
              const current = y === c.academic_year;
              return (
                <Badge
                  key={y}
                  variant={current ? "default" : "outline"}
                  render={<Link href={href} aria-current={current ? "page" : undefined} />}
                  className="h-7 px-2"
                >
                  {y}
                </Badge>
              );
            })}
          </nav>
        )}
      </header>

      {/* At a glance (CRS-02, UX-05) */}
      <Section id="glance" title="At a glance">
        <AtAGlance c={c} inherited={inheritedGrades} />
      </Section>

      <Section id="grades" title="Grades by term" note={inherited.length > 0 ? `Includes terms of the predecessor ${inherited.join(", ")}` : undefined}>
        {history.length === 0 ? (
          <Empty>No exam results published yet (new course or no exam data).</Empty>
        ) : (
          <HistoryTable history={history} passFailOnly={!!stats?.grade.pass_fail_only} />
        )}
      </Section>

      <Section id="evaluations" title="What students said">
        {stats ? <Evaluations ev={stats.evaluations} /> : <Empty>No evaluations yet.</Empty>}
      </Section>

      {(groups.length > 0 || (c.prerequisite_hints?.length ?? 0) > 0 || (c.unlocks?.length ?? 0) > 0 || c.point_lock_codes.length > 0) && (
        <Section id="prerequisites" title="Prerequisites">
          <Prerequisites c={c} titles={titles} />
        </Section>
      )}

      {(c.teachers?.length ?? 0) > 0 && (
        <Section id="teachers" title="Teachers">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.teachers!.map((t) => (
              <li key={t.person_id} className="flex items-center gap-3">
                <span aria-hidden className="label-mono flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                  {initials(t.name)}
                </span>
                <div className="min-w-0">
                  <p className="font-medium">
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
                    <Link
                      href={`/search?${new URLSearchParams({ teacher: t.person_id, tname: t.name })}`}
                      className="text-link underline"
                    >
                      Their courses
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
            <a href={`https://kurser.dtu.dk/course/${c.academic_year}/${c.code}`} className="text-link underline">
              Official course page on kurser.dtu.dk
            </a>
          </li>
          {latestGraded && examPeriod(latestGraded.term) && (
            <li>
              <a href={`https://karakterer.dtu.dk/Histogram/1/${c.code}/${examPeriod(latestGraded.term)}`} className="text-link underline">
                Grades for {termLabel(latestGraded.term)} on karakterer.dtu.dk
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

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`} className="mt-12 border-t pt-6">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        {note && <p className="text-caption font-normal text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || (Array.isArray(children) && children.every((x) => !x));
  if (empty) return null;
  return (
    <div>
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd className="mt-2">{children}</dd>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-6 text-caption font-normal text-muted-foreground">{children}</p>;
}

const WORKLOAD_WORDS = ["Much lower than expected", "Lower than expected", "As expected", "Higher than expected", "Much higher than expected"];

function AtAGlance({ c, inherited }: { c: Course; inherited: string[] }) {
  const g = c.stats?.grade;
  const ev = c.stats?.evaluations;
  const hidden = g?.state === "hidden";
  const students = { one: "student", other: "students" };
  const asOld = inherited.length ? <span className="text-muted-foreground">Includes terms as {inherited.join(", ")}</span> : undefined;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        id="rating"
        label="Rating"
        explain="Average answer to “Overall, I think the course is good” in DTU's course evaluations, from 1 (strongly disagree) to 5 (strongly agree), over every evaluated term."
      >
        <MetricTile className="h-full" label="Rating" value={fixed(ev?.rating.average)} unit="/ 5" sampleSize={ev?.rating.votes ?? null} />
      </Tile>
      <Tile
        id="workload"
        label="Workload"
        explain="Average answer to “The time I spent on the course was…”, from 1 (much less than expected for the ECTS) to 5 (much more). 3 means as expected."
      >
        <MetricTile
          className="h-full"
          label="Workload"
          value={fixed(ev?.workload.average)}
          unit="/ 5"
          sampleSize={ev?.workload.votes ?? null}
          detail={ev?.workload.average != null ? WORKLOAD_WORDS[Math.min(4, Math.max(0, Math.round(ev.workload.average) - 1))] : undefined}
        />
      </Tile>
      <Tile
        id="pass"
        label="Pass rate"
        explain="Share of graded students who passed (02 or better, or “passed”), over every term with published grades. Students who didn't show up are not counted. Source: karakterer.dtu.dk."
      >
        <MetricTile
          className="h-full"
          label="Pass rate"
          value={hidden ? null : fixed(g?.pass_pct, 0)}
          unit="%"
          missing={hidden ? "hidden" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={students}
          detail={asOld}
        />
      </Tile>
      <Tile
        id="avg"
        label="Average grade"
        explain="Mean grade on the 7-step scale (−3 to 12) of graded students, over every term with published grades. Not shown for pass/fail courses. Source: karakterer.dtu.dk."
      >
        <MetricTile
          className="h-full"
          label="Average grade"
          value={hidden || g?.pass_fail_only ? null : fixed(g?.avg_grade)}
          missing={hidden ? "hidden" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={students}
          detail={asOld}
        />
      </Tile>
    </div>
  );
}

function Tile({ id, label, explain, children }: { id: string; label: string; explain: string; children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <div className="absolute top-2.5 right-2.5">
        <InfoPopover id={`info-${id}`} label={label}>
          <p>{explain}</p>
        </InfoPopover>
      </div>
    </div>
  );
}

function HistoryTable({ history, passFailOnly }: { history: Schemas["TermHistory"][]; passFailOnly: boolean }) {
  const none = <span className="text-muted-foreground">No data</span>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left tabular-nums">
        <caption className="sr-only">Grades and evaluations per exam term, newest first</caption>
        <thead className="label-mono text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 pr-4 font-medium">Term</th>
            {!passFailOnly && <th scope="col" className="py-2 pr-4 text-right font-medium">Avg grade</th>}
            <th scope="col" className="py-2 pr-4 text-right font-medium">Fail rate</th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">Students</th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">Rating</th>
            <th scope="col" className="py-2 text-right font-medium">Responses</th>
          </tr>
        </thead>
        <tbody>
          {history.map((h) => {
            const hidden = h.grade_state === "hidden";
            const grades = hidden ? (
              <span className="text-muted-foreground">Hidden by DTU (3 or fewer students)</span>
            ) : h.grade_state === "no_data" ? (
              none
            ) : null;
            return (
              <tr key={h.term} className="border-b">
                <th scope="row" className="py-2 pr-4 font-normal">
                  {termLabel(h.term)}
                  {h.inherited_from_code && (
                    <Link href={`/course/${h.inherited_from_code}`} className="ml-2 label-mono text-link underline">
                      as {h.inherited_from_code}
                    </Link>
                  )}
                </th>
                {grades ? (
                  <td colSpan={passFailOnly ? 2 : 3} className="py-2 pr-4 text-right text-caption font-normal">
                    {grades}
                  </td>
                ) : (
                  <>
                    {!passFailOnly && <td className="py-2 pr-4 text-right">{fixed(h.avg_grade) ?? none}</td>}
                    <td className="py-2 pr-4 text-right">{h.fail_pct != null ? `${fixed(h.fail_pct, 0)}%` : none}</td>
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
  );
}

const QUESTIONS: [keyof Schemas["EvalInfo"], string, string][] = [
  ["learning", "Learning", "I have learned a lot from this course"],
  ["motivation", "Motivation", "The course motivated me to work with the material"],
  ["feedback", "Feedback", "I received useful feedback during the course"],
  ["workload", "Workload", "Time spent compared with the ECTS (3 = as expected)"],
];

/** CRS-05: average and share of 4–5 answers per question on the 1–5 scale, with a warning below 10 responses. */
function Evaluations({ ev }: { ev: Schemas["EvalInfo"] }) {
  const rows = QUESTIONS.map(([key, label, question]) => ({ key, label, question, m: ev[key] as Schemas["EvalMetric"] }));
  if (rows.every((r) => r.m.average == null)) return <Empty>No evaluation results published yet.</Empty>;
  return (
    <>
      <ul className="flex flex-col divide-y border-y">
        {rows.map(({ key, label, question, m }) => (
          <li key={key} className="grid gap-2 py-4 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
            <div>
              <p className="font-medium">{label}</p>
              <p className="text-caption font-normal text-muted-foreground">{question}</p>
            </div>
            {m.average == null ? (
              <p className="text-caption font-normal text-muted-foreground">No data</p>
            ) : (
              <Scale average={m.average} label={label} share={key === "workload" ? null : m.share_4_5_pct} />
            )}
            <div className="sm:text-right">
              {m.votes > 0 && <SampleSize n={m.votes} small={m.votes < FEW_VOTES} />}
              {m.votes > 0 && m.votes < FEW_VOTES && (
                <p className="text-caption font-normal text-muted-foreground">Fewer than {FEW_VOTES} responses: read with care</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {ev.overworked_pct != null && (
        <p className="mt-4 text-caption font-normal text-muted-foreground">
          {fixed(ev.overworked_pct, 0)}% said the course took much more time than its ECTS suggest.
        </p>
      )}
    </>
  );
}

/** Position of an average on the 1–5 answer scale, with the number in text (UX-01). */
function Scale({ average, label, share }: { average: number; label: string; share: number | null | undefined }) {
  const pos = ((average - 1) / 4) * 100;
  return (
    <div className="flex items-center gap-4">
      <span className="w-12 text-h2 font-semibold tabular-nums">{fixed(average)}</span>
      <div className="min-w-0 flex-1">
        <div aria-hidden className="relative h-2 rounded-full bg-chart-track">
          <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-chart-bar" style={{ left: `${pos}%` }} />
        </div>
        <div aria-hidden className="mt-1 flex justify-between font-mono text-label text-muted-foreground">
          <span>1</span>
          <span>5</span>
        </div>
        <span className="sr-only">
          {label}: {fixed(average)} out of 5
        </span>
      </div>
      {/* Always present so every row's track has the same length. */}
      <span className="w-24 text-right text-caption font-normal text-muted-foreground">
        {share != null && `${fixed(share, 0)}% answered 4–5`}
      </span>
    </div>
  );
}

const KINDS: Record<string, string> = { mandatory: "Required", academic: "Expected knowledge", recommended: "Recommended" };

function Prerequisites({ c, titles }: { c: Course; titles: Map<string, string> }) {
  const groups = c.prerequisites ?? [];
  const unlocks = c.unlocks ?? [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
      <div className="flex flex-col gap-5">
        {groups.length === 0 && (c.prerequisite_hints?.length ?? 0) === 0 && (
          <p className="text-muted-foreground">No prerequisites listed.</p>
        )}
        {groups.map((g, i) => (
          <div key={i}>
            <p className="label-mono text-muted-foreground">
              {KINDS[g.kind] ?? g.kind}
              {g.any_of.length > 1 && " · one of"}
            </p>
            <ChipList codes={g.any_of} titles={titles} />
          </div>
        ))}
        {(c.prerequisite_hints ?? []).map((h, i) => (
          <div key={`h${i}`}>
            <p className="label-mono text-muted-foreground">{KINDS[h.kind] ?? h.kind}</p>
            {/* Scraped text, shown as plain text only. */}
            <p className="mt-1 max-w-prose">{h.text_untrusted}</p>
          </div>
        ))}
        {c.point_lock_codes.length > 0 && (
          <div>
            <p className="label-mono text-muted-foreground">No credit together with</p>
            <ChipList codes={c.point_lock_codes} titles={titles} />
          </div>
        )}
      </div>
      {unlocks.length > 0 && (
        <div>
          <p className="label-mono text-muted-foreground">Leads to · courses that list this one</p>
          <ChipList codes={unlocks.map((u) => u.code)} titles={titles} />
        </div>
      )}
    </div>
  );
}

function ChipList({ codes, titles, inline }: { codes: string[]; titles: Map<string, string>; inline?: boolean }) {
  const chips = codes.map((code) => {
    const t = titles.get(code);
    return (
      <Link
        key={code}
        href={`/course/${code}`}
        className="inline-flex max-w-full items-baseline gap-2 rounded-sm border px-2.5 py-1 text-caption hover:bg-accent"
      >
        <span className="label-mono">{code}</span>
        {t && <span className="min-w-0 truncate font-normal">{t}</span>}
      </Link>
    );
  });
  if (inline) return <>{chips}</>;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {chips.map((chip, i) => (
        <li key={codes[i]} className="max-w-full">
          {chip}
        </li>
      ))}
    </ul>
  );
}

function OfficialText({ fields }: { fields: [string, string | null | undefined][] }) {
  const present = fields.filter(([, html]) => plain(html));
  if (present.length === 0) return null;
  return (
    <Section id="official" title="Official course description">
      <div className="flex flex-col gap-8">
        {present.map(([heading, html]) => (
          <div key={heading}>
            <h3 className="label-mono text-muted-foreground">{heading}</h3>
            <SafeHtml html={html} className="mt-2" />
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
    description: plain(c.text?.description_untrusted).slice(0, 500) || undefined,
    inLanguage: c.languages,
    numberOfCredits: c.ects ?? undefined,
    provider: { "@type": "CollegeOrUniversity", name: "Technical University of Denmark", sameAs: "https://www.dtu.dk" },
    url: `https://kurser.dtu.dk/course/${c.code}`,
  };
  return (
    <script
      type="application/ld+json"
      // JSON of our own object with < escaped; no HTML is interpreted.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
