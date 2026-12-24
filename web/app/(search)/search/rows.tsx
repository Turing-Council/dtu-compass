import { PlusIcon, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { termName } from "@/app/(site)/plan/shared";
import { CourseCard } from "@/components/course-card";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { IconSwap } from "@/components/motion/icon-swap";
import { LiquidIcon } from "@/components/motion/liquid-icon";
import { buttonVariants } from "@/components/ui/button-variants";
import { api, type CourseHit, type DatasetInfo, getThresholds, type Schemas } from "@/lib/api/client";
import { type Reason, whyLine } from "@/lib/explore";
import { fixed } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { addTerms, defaultStart, period, type Plan } from "@/lib/plan";
import { searchHref, type SearchState } from "@/lib/search-params";
import type { Thresholds } from "@/lib/thresholds";

// Explore's proactive rows (I-4) and the controls on every card. Server components only: the cards never reach the
// client bundle. Each row is a preset of existing tool parameters (AGT-05, documented in search_courses' description),
// says why it is shown, and is left out when the API has nothing for it (CAT-11: no made-up rows).

const ROW = 3;
const MIN_VOTES = 10; // the pool best_value ranks (search_courses' description)

/** The one-line "why" of a course, from its `reasons`. Rating and workload are left out: the card's meters show them. */
export function why(c: CourseHit, i18n: I18n, info: DatasetInfo | null): string {
  const { t, tag, locale } = i18n;
  const lines = new Map(info?.study_lines.map((s) => [s.code, s.name]) ?? []);
  const reasons = ((c.reasons ?? []) as Reason[]).filter((r) => r.kind !== "well_rated" && r.kind !== "light_workload");
  return whyLine(reasons, t.explore.why, {
    num: (v) => fixed(v, 1, tag) ?? String(v),
    count: (n) => n.toLocaleString(tag),
    term: (term) => termName(term, locale),
    line: (code) => lines.get(code) ?? code,
    course: (code) => code,
  });
}

/**
 * + Plan, + Compare, then thumbs up (More like this) and down (Not this) at the row's end: icon links named by the
 * words. No "liked" look: a course in More like this is never in its own results. Plain links underneath: without JS
 * they open the course page and /compare. The island marks + Plan / + Compare done (`data-done`: "+" crossfades to a
 * drawn check, one pulse; "still" for what was already in the plan or tray) and squashes the thumb up as it goes (T1, T20).
 */
export function Actions({ c, i18n, state }: { c: CourseHit; i18n: I18n; state: SearchState }) {
  const { t, href } = i18n;
  const e = t.explore;
  const like = (state.like ?? []).filter((x) => x !== c.code);
  const not = (state.not ?? []).filter((x) => x !== c.code);
  const solid = `${buttonVariants({ variant: "secondary", size: "sm" })} max-sm:h-11`;
  const thumb = `${buttonVariants({ variant: "ghost", size: "icon-sm" })} text-muted-foreground hover:text-foreground max-sm:size-11`;
  return (
    <div role="group" aria-label={e.actionsLabel(c.code)} className="flex flex-wrap items-center gap-2">
      <a href={href(`/course/${c.code}`)} data-plan={c.code} data-periods={c.offered_periods.join(" ")} className={`confirm-host ${solid}`}>
        <IconSwap from={<PlusIcon />} to={<ConfirmCheck className="size-3.5" />} on={false} />
        {e.plan}
      </a>
      <a href={`${href("/compare")}?c=${c.code}`} data-compare={c.code} className={`confirm-host ${solid}`}>
        <IconSwap from={<PlusIcon />} to={<ConfirmCheck className="size-3.5" />} on={false} />
        {e.compare}
      </a>
      <span className="ml-auto flex gap-1">
        <Link prefetch={false} scroll={false} href={href(searchHref({}, { ...state, like: [...like, c.code], not, cursor: [] }))} data-like={c.code} aria-label={e.like} title={e.like} className={`liquid ${thumb}`}>
          <LiquidIcon icon={<ThumbsUp />} filled={<ThumbsUp fill="currentColor" />} />
        </Link>
        <Link prefetch={false} scroll={false} href={href(searchHref({}, { ...state, like, not: [...not, c.code], cursor: [] }))} aria-label={e.not} title={e.not} className={thumb}>
          <ThumbsDown aria-hidden />
        </Link>
      </span>
    </div>
  );
}

export function Card({
  c,
  i18n,
  thresholds,
  state,
  info,
  children,
  transitionName,
}: {
  c: CourseHit;
  i18n: I18n;
  thresholds: Thresholds;
  state: SearchState;
  info: DatasetInfo | null;
  children?: React.ReactNode;
  /** Only Explore's main results list: names must be unique on the page (CourseCard). */
  transitionName?: boolean;
}) {
  const line = why(c, i18n, info);
  return (
    <CourseCard
      c={c}
      limits={info?.metric_limits ?? []}
      minStudents={thresholds.minShareN}
      labels={i18n.parts}
      transitionName={transitionName}
      because={
        (line || children) && (
          <>
            {line && <p>{line}</p>}
            {children}
          </>
        )
      }
      foot={<Actions c={c} i18n={i18n} state={state} />}
    />
  );
}

/** A titled row of up to three cards with the reason it is shown. Phones scroll it sideways (native scroll snap). */
export function Row({ id, title, reason, more, children }: { id: string; title: string; reason: string; more?: { href: string; text: string }; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="text-card-title">
          {title}
        </h2>
        {more && (
          <Link prefetch={false} href={more.href} className="inline-flex min-h-11 items-center text-caption text-link underline">
            {more.text}
          </Link>
        )}
      </div>
      <p className="mt-1 max-w-2xl text-caption text-muted-foreground">{reason}</p>
      <ol className="-mx-1 mt-4 grid gap-3 overscroll-x-contain p-1 md:grid-cols-2 xl:grid-cols-3 max-md:flex max-md:snap-x max-md:snap-mandatory max-md:overflow-x-auto max-md:[&>li]:w-[85%] max-md:[&>li]:max-w-sm max-md:[&>li]:shrink-0 max-md:[&>li]:snap-start">
        {children}
      </ol>
    </section>
  );
}

const keep = (items: CourseHit[], not: string[]) => items.filter((c) => !not.includes(c.code)).slice(0, ROW);

/** "Highly rated, light workload": everyone gets it (sort=best_value among courses with MIN_VOTES responses). */
export async function RatedRow({ i18n, state, info }: { i18n: I18n; state: SearchState; info: DatasetInfo }) {
  const not = state.not ?? [];
  const [res, thresholds] = await Promise.all([
    api.searchCourses({ sort: "best_value", min_votes: MIN_VOTES, limit: ROW + not.length }).catch(() => null),
    getThresholds(),
  ]);
  const items = res ? keep(res.items, not) : [];
  if (items.length === 0) return null;
  const e = i18n.t.explore;
  return (
    <Row id="row-rated" title={e.rated} reason={e.ratedWhy(MIN_VOTES)}>
      {items.map((c) => (
        <Card key={c.code} c={c} i18n={i18n} thresholds={thresholds} state={state} info={info} />
      ))}
    </Row>
  );
}

/**
 * The rows that need this browser's plan or basket (app/(search)/search/actions.tsx): "Fits your plan" (the next two
 * main terms, no clash, prerequisites met), "In your study line" (the plan's programme) and "More like your basket".
 */
export async function PersonalRows({ plan, basket, not }: { plan: Plan | null; basket: string[]; not: string[] }) {
  const i18n = await getI18n();
  const { t, href, locale } = i18n;
  const e = t.explore;
  const first = defaultStart(new Date());
  const terms = [first, addTerms(first, period(first) === "autumn" ? 2 : 4)];
  const line = plan?.programme ?? null;
  const [info, thresholds, fits, inLine, like] = await Promise.all([
    api.datasetInfo().catch(() => null),
    getThresholds(),
    plan
      ? api
          .searchCoursesPost({
            plan_json: plan as Schemas["PlanJsonIn"],
            filter: { fits_terms: terms, prereqs_met: true } as Schemas["CourseFilter"],
            sort: "rating",
            order: "desc",
            mode: "auto",
            limit: ROW + not.length,
          })
          .catch(() => null)
      : null,
    line ? api.searchCourses({ study_lines: [line], sort: "rating", order: "desc", limit: ROW + not.length }).catch(() => null) : null,
    basket.length ? api.recommendCourses({ basket_codes: basket, limit: ROW + not.length }).catch(() => null) : null,
  ]);
  const state: SearchState = not.length ? { not } : {};
  const card = (c: CourseHit) => <Card key={c.code} c={c} i18n={i18n} thresholds={thresholds} state={state} info={info} />;
  const rows = [
    fits && keep(fits.items, not).length > 0 && (
      <Row key="fits" id="row-fits" title={e.fitsPlan} reason={e.fitsPlanWhy(plan?.title || e.client.untitled, terms.map((x) => termName(x, locale)).join(", "))}>
        {keep(fits.items, not).map(card)}
      </Row>
    ),
    line && inLine && keep(inLine.items, not).length > 0 && (
      <Row key="line" id="row-line" title={e.studyLine} reason={e.studyLineWhy(info?.study_lines.find((s) => s.code === line)?.name ?? line)}>
        {keep(inLine.items, not).map(card)}
      </Row>
    ),
    like && keep(like.items, not).length > 0 && (
      <Row key="like" id="row-like" title={e.basket} reason={e.basketWhy(like.basket_used.length)} more={{ href: href(searchHref({}, { like: like.basket_used })), text: e.seeAll }}>
        {keep(like.items, not).map(card)}
      </Row>
    ),
  ].filter(Boolean);
  // handoff (T15): they replace a skeleton of the same size, so they fade in over it instead of snapping.
  return rows.length ? <div className="handoff flex flex-col gap-10">{rows}</div> : null;
}
