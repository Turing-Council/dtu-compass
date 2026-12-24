import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/link-pending";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, type Course, getThresholds } from "@/lib/api/client";
import { readCodes } from "@/lib/compare";
import { ects } from "@/lib/format";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { BeforeYouStart, title, titlesFor } from "../course/[code]/before-you-start";
import { AtAGlance, Week } from "../course/[code]/course-glance";

// Static class names, so Tailwind sees them.
const LARGE: Record<number, string> = { 1: "", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  // Every code list is a new URL: not indexed, like /search.
  return { title: t.compare.title, robots: { index: false }, alternates: alternates(locale, "/compare") };
}

/** Side-by-side comparison of 2 to 4 courses (PLAN-11): one get_courses(detail=full) call, same for everyone, never cached per user. */
export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const i18n = await getI18n();
  const { t, locale, tag, href, label } = i18n;
  const c18 = t.course;
  const x18 = t.compare;
  const { codes, invalid, extra } = readCodes(await searchParams);

  let courses: Course[] = [];
  let missing: string[] = [];
  if (codes.length >= 1) {
    try {
      const res = await api.getCourses({ codes, detail: "full" });
      courses = codes.flatMap((code) => res.courses.find((c) => c.code === code) ?? []); // the order the visitor asked for
      missing = codes.filter((code) => !courses.some((c) => c.code === code));
    } catch (e) {
      // get_courses answers 404 course_not_found when none of the codes exist; anything else is a 5xx.
      if (!(e instanceof ApiError && e.status === 404 && e.body?.code === "course_not_found")) throw e;
      missing = codes;
    }
  }
  const [thresholds, titles] =
    courses.length >= 1
      ? await Promise.all([getThresholds(), titlesFor(courses.flatMap((c) => (c.prerequisites ?? []).flatMap((g) => g.any_of)), locale)])
      : [null, new Map<string, string>()];

  const notes = [
    extra > 0 && x18.tooMany(extra),
    invalid.length > 0 && x18.invalid(invalid.slice(0, 5).join(", ") + (invalid.length > 5 ? "…" : "")),
    missing.length > 0 && x18.notFound(missing.join(", ")),
  ].filter(Boolean);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <h1 className="text-h2">{x18.title}</h1>
      <form action={href("/compare")} method="get" className="mt-4 flex max-w-3xl gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{x18.label}</span>
          <Input type="text" name="c" defaultValue={codes.join(", ")} placeholder={x18.placeholder} autoComplete="off" spellCheck={false} aria-describedby="compare-hint" className="h-14 rounded-lg text-body" />
        </label>
        <Button type="submit" size="lg" className="h-14 px-6">
          {x18.button}
        </Button>
      </form>
      <p id="compare-hint" className="mt-2 text-caption font-normal text-muted-foreground">
        {codes.length === 1 ? x18.tooFew : x18.hint}
      </p>
      {notes.length > 0 && (
        <div role="status" className="glass mt-4 max-w-2xl rounded-lg border px-4 py-3">
          {notes.map((n) => (
            <p key={String(n)}>{n}</p>
          ))}
        </div>
      )}

      {thresholds && (
        // One column per course; they stack on phones. shortcut: rows aren't aligned across columns, so a longer
        // column pushes the next section down only in its own column; upgrade to a table or subgrid if that reads badly.
        <ul className={`mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-2 ${LARGE[courses.length]}`}>
          {courses.map((c) => (
            <li key={c.code} aria-label={x18.column(c.code)} className="flex min-w-0 flex-col gap-4">
              {/* T2: each course is on the page once (readCodes drops repeats), so its chip and title can morph into its page. */}
              <header className="glass relative rounded-lg border p-5">
                <p className="flex flex-wrap items-center gap-2">
                  <CourseTransition code={c.code} part="code">
                    <span className="label-mono rounded-md border bg-muted px-1.5 py-0.5">{c.code}</span>
                  </CourseTransition>
                  <span className="label-mono text-muted-foreground">{c.academic_year}</span>
                </p>
                <h2 className="mt-3 text-h2 text-balance [overflow-wrap:anywhere]">
                  <Link href={href(`/course/${c.code}`)} transitionTypes={[TO_COURSE]} className="group">
                    <CourseTransition code={c.code} part="title">
                      <span className="inline-block group-hover:underline">{title(c, locale)}</span>
                    </CourseTransition>
                    <LinkPending />
                  </Link>
                </h2>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-muted-foreground">
                  {c.ects != null && <Badge variant="neutral">{ects(c.ects, tag)} ECTS</Badge>}
                  {c.languages.map(label).join(", ")}
                </p>
              </header>
              <AtAGlance c={c} i18n={i18n} thresholds={thresholds} idPrefix={`${c.code}-`} className={courses.length > 2 ? "grid grid-cols-2 gap-3 lg:grid-cols-1" : "grid grid-cols-2 gap-3"} />
              <Block title={c18.week}>
                <Week c={c} i18n={i18n} />
              </Block>
              <Block title={c18.before}>
                <BeforeYouStart c={c} titles={titles} i18n={i18n} />
              </Block>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass min-w-0 rounded-lg border p-5">
      <h3 className="label-mono mb-3 text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}
