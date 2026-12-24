import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CourseRow } from "@/components/course-row";
import { InfoPopover } from "@/components/info-popover";
import { MetricTile } from "@/components/metric-tile";
import { SafeHtml } from "@/components/safe-html";
import { shareText } from "@/components/split-bar";
import { TextLink } from "@/components/ui/text-link";
import type { Course, Recommendation } from "@/lib/api/client";
import { afterCourse, answersOf, answerTerms, beforeCourse, bigLine, isNewCourse, peopleGraded, resultsOf, total } from "@/lib/course";
import { countText, fill } from "@/lib/format";
import { gradeView, percentShares } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";
import { textLang } from "@/lib/text-lang";
import type { Thresholds } from "@/lib/thresholds";
import { AveragesByTerm } from "./averages-by-term";
import { Card, Quote } from "./card";
import { CourseLinkCard } from "./course-link-card";
import { examForms, hasExam, Teaching } from "./facts";
import { answered, Answers, AnswersSpan, GradesCard, WorkloadCard } from "./number-cards";
import { Go } from "./prerequisites";

type Shared = { c: Course; i18n: I18n; thresholds: Thresholds; limits: readonly MetricLimits[] };

const METRICS = ["avg_grade", "pass_pct", "workload", "rating"] as const;

/** The four numbers of a course. Value, how many people are behind it, and why there is none (CAT-11). */
function numbers({ c, thresholds }: Pick<Shared, "c" | "thresholds">) {
  const g = c.stats?.grade;
  const ev = c.stats?.evaluations;
  const view = g ? gradeView({ ...g, students: peopleGraded(c.stats?.history ?? [], g.students) }, thresholds.minShareN) : "none";
  const { graded, signUps } = resultsOf(c.stats?.history ?? []);
  const few = (n: number | null | undefined) => (n && n < thresholds.minShareN ? ("few" as const) : undefined);
  // The rating is an average over three questions, so its votes are counted three times: the people are the ones who answered most.
  const raters = answered(c.stats?.history ?? []) || (ev?.rating.votes ? Math.round(ev.rating.votes / 3) : 0);
  return {
    avg_grade: { value: g?.avg_grade ?? null, sample: g?.students ?? null, count: graded || (g?.students ?? null), view },
    pass_pct: { value: g?.pass_pct ?? null, sample: g?.students ?? null, count: signUps || (g?.students ?? null), view },
    // Light, Normal, Heavy or Small sample as on a card: by everybody who answered. The number shown is the one of this question.
    workload: { value: ev?.workload.average ?? null, sample: raters || null, count: ev?.workload.votes ?? null, view: few(ev?.workload.votes) },
    rating: { value: ev?.rating.average ?? null, sample: raters || null, count: raters || null, view: few(raters) },
  };
}

function Tiles({ c, i18n, thresholds, limits }: Shared) {
  const { t, parts } = i18n;
  const w = t.coursePage;
  const all = numbers({ c, thresholds });
  return (
    <section aria-label={t.course.glance} className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3 lg:max-xl:grid-cols-2 xl:grid-cols-4 xl:gap-4">
      {METRICS.map((metric) => (
        <MetricTile
          key={metric}
          metric={metric}
          {...all[metric]}
          late={!isNewCourse(c)}
          limits={limits}
          labels={parts}
          info={
            <InfoPopover id={`info-${metric}`} label={parts.metrics[metric]} aria={fill(w.what, { name: parts.metrics[metric] })}>
              <p>{w.explain[metric]}</p>
              <p className="mt-2">{w.whatHigh[metric]}</p>
              <TextLink prefetch={false} href={i18n.href("/methodology#levels")} size="sm" endIcon={<ArrowRightIcon aria-hidden strokeWidth={1.75} />} className="mt-3">
                {w.how}
              </TextLink>
            </InfoPopover>
          }
        />
      ))}
    </section>
  );
}

/** One line that says how the course differs from the rest of DTU. Nothing when it does not, or when too few people are behind it. */
function BigLine({ c, i18n, thresholds, limits }: Shared) {
  const w = i18n.t.coursePage;
  const all = numbers({ c, thresholds });
  const usable = (view: string | undefined) => view === undefined || view === "shown" || view === "pass_fail";
  const levels = Object.fromEntries(METRICS.map((m) => [m, usable(all[m].view) ? level(limits, m, all[m].value, all[m].sample) : null])) as Parameters<typeof bigLine>[0];
  const isNew = isNewCourse(c);
  const lines = bigLine(levels).map((key) => w.line[key]);
  if (!isNew && lines.length === 0) return null;
  return <p className="max-w-[43.75rem] py-2 font-heading text-section lg:py-3">{isNew ? w.lineNew : lines.join(" ")}</p>;
}

/** The overview: the numbers, where they come from, and a short look at the other tabs. `links` are the tabs' addresses. */
export function OverviewTab({ term, base, links, fits, similar, ...shared }: Shared & { term?: string; base: string; links: Record<"evaluations" | "prerequisites" | "official", string>; fits: ReactNode; similar: ReactNode }) {
  const { c, i18n, thresholds, limits } = shared;
  const { t, tag, locale } = i18n;
  const w = t.coursePage;
  const history = c.stats?.history ?? [];
  const asked = answerTerms(history);
  const n = answered(asked);
  const learning = answersOf(asked, "learning");
  const shares = learning && total(learning) >= thresholds.minShareN ? percentShares(learning) : null;
  const before = beforeCourse(c).codes.length;
  const opens = afterCourse(c);
  const after = opens.required.length + opens.recommended.length;
  const exam = [examForms(c, i18n), c.aids && w.aidsShort[c.aids]].filter(Boolean).join(", ");
  return (
    <>
      <Tiles {...shared} />
      <BigLine {...shared} />
      {c.text?.highlighted_untrusted?.split(/<[^>]*>|&nbsp;/).some((s) => s.trim()) && (
        <Card id="notice" title={w.notice}>
          <Quote from={w.dtuWords} lang={textLang(c.text.highlighted_untrusted, locale)}>
            <SafeHtml html={c.text.highlighted_untrusted} className="max-w-none" />
          </Quote>
        </Card>
      )}
      <GradesCard c={c} term={term} base={base} i18n={i18n} thresholds={thresholds} />
      <WorkloadCard {...shared} terms={asked} />
      <Card id="teaching" title={w.teaching} className="lg:hidden">
        <Teaching c={c} i18n={i18n} />
      </Card>
      {fits}
      <CourseLinkCard title={w.fits} href={links.prerequisites}>
        {before && after ? fill(w.beforeAfter, { n: before, m: after }) : before ? fill(w.before, { n: before }) : after ? fill(w.after, { n: after }) : w.tabs.prerequisites}
      </CourseLinkCard>
      {n >= thresholds.minShareN && (
        <>
          <Card id="say" title={w.say} className="max-lg:hidden" side={<Go href={links.evaluations}>{w.allAnswers}</Go>}>
            <Answers terms={asked} i18n={i18n} thresholds={thresholds} />
            <AnswersSpan n={n} terms={asked} i18n={i18n} />
          </Card>
          <CourseLinkCard title={w.say} href={links.evaluations}>
            {shares && learning ? fill(w.learned, { share: shareText(learning[3] + learning[4], shares[3] + shares[4], locale) }) : countText(n, i18n.parts.answers, tag)}
          </CourseLinkCard>
        </>
      )}
      <AveragesByTerm history={history} minStudents={thresholds.minShareN} usual={limits.find((l) => l.metric === "avg_grade")?.usual ?? null} i18n={i18n} />
      {(hasExam(c) || (c.teachers?.length ?? 0) > 0) && (
        <CourseLinkCard title={w.examTeachers} href={links.official}>
          {exam || w.tabsShort.official}
        </CourseLinkCard>
      )}
      {similar}
    </>
  );
}

/** Similar courses (CRS-09), from the similarity of DTU's texts. Those that overlap with this course are no alternative. */
export function similarOnes(items: readonly Recommendation[], c: Course): Recommendation[] {
  return items.filter((x) => x.code !== c.code && !c.point_lock_codes.includes(x.code)).slice(0, 4);
}

export function SimilarCard({ items, code, i18n, thresholds, limits }: { items: readonly Recommendation[]; code: string } & Omit<Shared, "c">) {
  const w = i18n.t.coursePage;
  const href = i18n.href(`/search?like=${code}`);
  return (
    <Card id="similar" title={w.similar} className="handoff max-lg:hidden" side={<Go href={href}>{w.moreLike}</Go>}>
      <ul className="[&>li]:rounded-md [&>li]:border-0">
        {items.map((s) => (
          <CourseRow key={s.code} c={s} limits={limits} minStudents={thresholds.minShareN} labels={i18n.parts} transitionName />
        ))}
      </ul>
    </Card>
  );
}
