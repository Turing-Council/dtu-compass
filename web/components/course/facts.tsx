import { ArrowUpRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { WeekGrid, WeekSlot } from "@/components/week-grid";
import type { Course } from "@/lib/api/client";
import { fill } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { courseWeeks, joined, teachingText } from "@/lib/course";

// The facts of a course: when and where, the exam, the teachers, where it all comes from. On a computer they stand beside
// every tab (CourseFacts); on a phone each one is a card on the tab it belongs to.

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The week with the course in it, and the same in words: "Tuesday 13–17, slot F4A. 13 weeks, February to May, Lyngby campus." */
export function Teaching({ c, i18n }: { c: Course; i18n: I18n }) {
  const { t, label } = i18n;
  const words = t.coursePage;
  const weeks = courseWeeks(c);
  const campus = c.campus === "Other" ? null : c.campus && label(c.campus);
  return (
    <div className="flex flex-col gap-3">
      {weeks.map((w, i) => {
        const season = w.season === "E" ? t.periods.autumn : t.periods.spring;
        const caption = weeks.length === 1 ? null : w.option ? (w.season ? fill(words.weekOption, { season, n: w.option[0], total: w.option[1] }) : null) : season;
        return (
          <WeekGrid
            key={i}
            days={t.days}
            caption={caption ?? <span className="sr-only">{words.teaching}</span>}
            evening={w.cells.some((x) => x.half === 2)}
            className={`-mx-1 -mb-1 w-[calc(100%+0.5rem)] max-lg:[&_td>div]:min-h-11 ${caption ? "" : "-mt-2"}`}
            slot={(day, half) => {
              const hit = w.cells.find((x) => x.day === day && x.half === half);
              return hit ? (
                <WeekSlot kind="course" className={hit.codes.length > 1 ? "text-center leading-[1.15]" : undefined}>
                  {joined(hit.codes, (c.span_periods ?? 1) > 1 ? words.teachingWords.and : words.teachingWords.or)}
                </WeekSlot>
              ) : (
                <WeekSlot kind="free" />
              );
            }}
          />
        );
      })}
      <p className="text-detail text-muted-foreground">{teachingText({ ...c, campus }, { ...words.teachingWords, periods: t.periods, periodsIn: t.parts.periodsIn })}</p>
    </div>
  );
}

/** A name and what it is. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 text-detail">
      <dt className="w-26 shrink-0 text-muted-foreground">{name}</dt>
      <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const Rows = ({ children }: { children: ReactNode }) => <dl className="flex flex-col gap-3">{children}</dl>;

/** "Written and report" */
export function examForms(c: Pick<Course, "exam_forms">, { t }: I18n): string | null {
  const w = t.coursePage;
  return c.exam_forms.length ? upper(joined(c.exam_forms.map((f) => w.examForms[f] ?? f), w.teachingWords.and)) : null;
}

export const hasExam = (c: Course) => c.exam_forms.length > 0 || !!c.aids || !!c.grading_scale;

/** How you are examined. What DTU does not say is left out (CAT-11). */
export function ExamRows({ c, i18n }: { c: Course; i18n: I18n }) {
  const w = i18n.t.coursePage;
  const grading = [c.grading_scale && (w.scales[c.grading_scale] ?? c.grading_scale), c.examiner && (w.examiners[c.examiner] ?? c.examiner)].filter(Boolean).join(", ");
  return (
    <Rows>
      {examForms(c, i18n) && <Fact name={w.form}>{examForms(c, i18n)}</Fact>}
      {c.aids && <Fact name={w.aids}>{w.aidsWords[c.aids] ?? c.aids}</Fact>}
      {grading && <Fact name={w.grading}>{upper(grading)}</Fact>}
    </Rows>
  );
}

/** The teachers, each a link to the courses they give. */
export function TeacherRows({ c, i18n }: { c: Course; i18n: I18n }) {
  const w = i18n.t.coursePage;
  const list = c.teachers ?? [];
  const names = (role: "main" | "co") => list.filter((x) => (x.role === "main") === (role === "main"));
  return (
    <Rows>
      {(["main", "co"] as const).map(
        (role) =>
          names(role).length > 0 && (
            <Fact key={role} name={role === "main" ? w.responsible : w.with}>
              <span className="flex flex-wrap gap-x-3 gap-y-1">
                {names(role).map((x) => (
                  <Link key={x.person_id} prefetch={false} href={i18n.href(`/search?${new URLSearchParams({ teacher: x.person_id, tname: x.name })}`)} className="hit-pad rounded-xs font-semibold text-link underline-offset-4 hover:underline">
                    {x.name}
                  </Link>
                ))}
              </span>
            </Fact>
          ),
      )}
    </Rows>
  );
}

const EVALUATIONS = "https://evaluering.dtu.dk/CourseSearch";

/** DTU's own pages the numbers and texts come from. */
export function SourceLinks({ c, i18n }: { c: Course; i18n: I18n }) {
  const w = i18n.t.coursePage;
  const links = [c.links.kurser_url, c.links.grades_url, EVALUATIONS].filter((x): x is string => !!x);
  return (
    <ul className="flex flex-col gap-3 max-lg:gap-6">
      {links.map((url) => (
        <li key={url} className="flex">
          <OutLink href={url} newTab={w.newTab}>
            {new URL(url).hostname}
          </OutLink>
        </li>
      ))}
    </ul>
  );
}

/** A link to one of DTU's own pages, in a new tab. */
export function OutLink({ href, newTab, children, className = "" }: { href: string; newTab: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={`hit-pad inline-flex items-center gap-1 rounded-xs text-detail font-semibold text-link underline-offset-4 hover:underline ${className}`}>
      {children}
      <ArrowUpRightIcon aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
      <span className="sr-only"> ({newTab})</span>
    </a>
  );
}

function Part({ title, big, children }: { title: string; big?: boolean; children: ReactNode }) {
  return (
    <section className={`flex flex-col border-t first:border-t-0 ${big ? "gap-3 p-6" : "gap-4 px-6 pt-5 pb-6"}`}>
      <h2 className={big ? "font-heading text-card-title" : "text-body font-semibold"}>{title}</h2>
      {children}
    </section>
  );
}

/** The card beside every tab, from 1024 px. `report` is the button that opens the report window, `ask` the one that opens the assistant (only for who has it). */
export function CourseFacts({ c, i18n, report, ask }: { c: Course; i18n: I18n; report: ReactNode; ask: ReactNode }) {
  const w = i18n.t.coursePage;
  return (
    <aside aria-label={w.facts} className="self-start overflow-hidden rounded-xl border bg-card max-lg:hidden">
      <Part title={w.teaching} big>
        <Teaching c={c} i18n={i18n} />
      </Part>
      {hasExam(c) && (
        <Part title={w.exam}>
          <ExamRows c={c} i18n={i18n} />
        </Part>
      )}
      {(c.teachers?.length ?? 0) > 0 && (
        <Part title={w.teachers}>
          <TeacherRows c={c} i18n={i18n} />
        </Part>
      )}
      <Part title={w.sources}>
        <SourceLinks c={c} i18n={i18n} />
      </Part>
      <div className="border-t px-6 py-4 text-detail text-muted-foreground">
        {report}
        {ask}
      </div>
    </aside>
  );
}
