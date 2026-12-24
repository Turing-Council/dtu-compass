import { ChevronLeftIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Banner } from "@/components/banner";
import { CourseCode } from "@/components/course-code";
import { CourseTransition } from "@/components/motion/view-transition";
import { Badge } from "@/components/ui/badge";
import { TextLink } from "@/components/ui/text-link";
import { WhenTag } from "@/components/when-tag";
import type { Course } from "@/lib/api/client";
import { joined, yearText } from "@/lib/course";
import { COURSE_TABS, coursePath, type CourseTab } from "@/lib/course-path";
import { ects, fill } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { keepEnd, pick } from "./course-info";
import { CourseTabs } from "./course-tabs";
import { OutLink } from "./facts";
import { Overlap } from "./my-plan";
import { TermMenu } from "./term-menu";

/**
 * The top of a course page, the same on every tab: the code, the year, the name, what it is, what you can do with it, a
 * message when something is out of the ordinary, and the tabs. `year` only when it is not the newest one.
 */
export function CourseHead({ c, tab, year, actions, i18n }: { c: Course; tab: CourseTab; year?: string; actions: ReactNode; i18n: I18n }) {
  const { t, tag, href, label, locale, parts } = i18n;
  const w = t.coursePage;
  const years = c.available_years ?? [];
  const title = pick(locale, c.title_en, c.title_da) ?? c.code;
  // DTU repeats the Danish title as the English one when there is none: read it as Danish.
  const lang = locale === "da" ? (c.title_da ? undefined : "en") : !c.title_en || c.title_en === c.title_da ? "da" : undefined;
  const successors = c.replaced_by ?? [];
  const openLink = (to: string, text: string) => (
    <TextLink prefetch={false} href={to} size="sm">
      {text}
    </TextLink>
  );
  return (
    <header className="border-b bg-card">
      <div className="mx-auto w-full max-w-[calc(var(--container-content)+2*var(--gutter))] px-(--gutter) pt-2 lg:pt-6">
        <TextLink prefetch={false} href={href("/search")} size="sm" startIcon={<ChevronLeftIcon aria-hidden strokeWidth={1.75} />} className="mb-5 flex w-fit max-lg:hidden">
          {w.back}
        </TextLink>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* T2: the code and the title of the card you pressed move here (Link transitionTypes={[TO_COURSE]} on the card). */}
          <CourseTransition code={c.code} part="code">
            <CourseCode code={c.code} className="lg:px-3 lg:py-1.5 lg:text-body" />
          </CourseTransition>
          {years.length > 1 ? (
            <TermMenu
              look="text"
              text={yearText(c.academic_year)}
              aria={fill(w.year.aria, { year: yearText(c.academic_year) })}
              title={w.year.title}
              closeLabel={w.close}
              loading={w.loading}
              links={years.map((y, i) => ({ href: href(coursePath(c.code, tab, i === 0 ? undefined : y)), label: yearText(y), end: i === 0 && !c.discontinued ? w.year.now : undefined, current: y === c.academic_year }))}
            />
          ) : (
            <span className="text-detail font-semibold text-muted-foreground tabular-nums">{yearText(c.academic_year)}</span>
          )}
        </div>
        <CourseTransition code={c.code} part="title">
          <h1 lang={lang} className="mt-3 w-fit max-w-[52rem] font-heading text-title hyphens-manual [overflow-wrap:anywhere]">
            {keepEnd(title)}
          </h1>
        </CourseTransition>
        <div className="mt-2.5 flex items-end justify-between gap-6 lg:mt-3">
          {/* 29rem: room for the three buttons with their longest words ("In your plan"), so that a press on one moves nothing. */}
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 lg:max-w-[calc(100%-29rem)] lg:gap-2">
            {c.ects != null && <Badge>{ects(c.ects, tag)} ECTS</Badge>}
            {c.levels.map((x) => (
              <Badge key={x}>{label(x)}</Badge>
            ))}
            {c.languages.map((x) => (
              <Badge key={x}>{label(x)}</Badge>
            ))}
            {c.offered_periods.length > 0 && <WhenTag course={c} labels={parts} />}
            <OutLink href={c.links.kurser_url} newTab={w.newTab} className="max-lg:hidden">
              {w.officialPage}
            </OutLink>
          </div>
          {actions}
        </div>
        <div className="mt-4 flex flex-col gap-3 empty:hidden lg:mt-5">
          {c.discontinued ? (
            <Banner
              tone="warning"
              title={w.gone.title}
              action={successors.length > 0 && <span className="flex flex-wrap gap-x-5">{successors.map((code) => <span key={code}>{openLink(href(`/course/${code}`), fill(w.gone.action, { code }))}</span>)}</span>}
            >
              {successors.length > 0 && fill(successors.length > 1 ? w.gone.byMany : w.gone.by, { code: successors[0], codes: joined(successors, w.teachingWords.and) })}
            </Banner>
          ) : (
            year && (
              <Banner title={fill(w.older.title, { year: yearText(year) })} action={openLink(href(coursePath(c.code, tab)), fill(w.older.action, { year: yearText(years[0] ?? "") }))}>
                {w.older.text}
              </Banner>
            )
          )}
          {!c.discontinued && c.point_lock_codes.length > 0 && <Overlap code={c.code} overlaps={c.point_lock_codes} compareHref={href("/compare")} s={w.overlap} />}
        </div>
        <div className="mt-2 lg:mt-3">
          <CourseTabs
            label={w.tabsLabel}
            loading={w.loading}
            tabs={COURSE_TABS.map((key) => ({ key, href: href(coursePath(c.code, key, year)), text: w.tabs[key], short: w.tabsShort[key], current: key === tab }))}
          />
        </div>
      </div>
    </header>
  );
}
