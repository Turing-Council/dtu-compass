import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, LoaderCircleIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AskAssistant } from "@/components/ask-assistant";
import { deptName, FilterFields } from "@/components/filters";
import { KeyHint } from "@/components/header-nav";
import { LinkPending } from "@/components/link-pending";
import { IconSwap } from "@/components/motion/icon-swap";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { api, ApiError, type CourseHit, type DatasetInfo, getThresholds, type RecommendIn, type SearchQuery } from "@/lib/api/client";
import { isWeak, reasons } from "@/lib/discover";
import { periodLabel } from "@/lib/format";
import { plural } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { alternates, pageMetadata } from "@/lib/seo";
import type { Thresholds } from "@/lib/thresholds";
import { AssistantIsland } from "./assistant-island";
import { ExploreIsland, PersonalRowsIsland } from "./explore-island";
import { Card, RatedRow } from "./rows";
import {
  activeFilters,
  FILTERS,
  readState,
  type SearchState,
  searchHref,
  SORTS,
  toFilter,
  toQuery,
  without,
} from "@/lib/search-params";

const PAGE_SIZE = 25; // SRCH-08: never more than 50 per page
const REC_PAGE = 20; // REC-08

/** No query, no filters, no "More like this": the page opens with the proactive rows ("Not this" still applies to them). */
const isBrowsing = (state: SearchState) => !state.q && activeFilters(state).every(([k]) => k === "not");

export async function generateMetadata({ searchParams }: PageProps<"/search">): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const state = readState(await searchParams);
  const q = state.q?.[0];
  // The bare page is the one indexable Explore URL (sitemap, canonical); every query and filter combination stays out (robots.txt too).
  if (!q && Object.keys(state).length === 0) return pageMetadata(locale, "/search", t.explore.title, t.explore.description);
  return { title: q ? t.searchPage.metaQuery(q) : t.explore.title, robots: { index: false }, alternates: alternates(locale, "/search") };
}

const search = (state: SearchState, limit = PAGE_SIZE) => api.searchCourses(toQuery(state, limit) as SearchQuery);

/**
 * Explore (I-4, D5): search and the recommender on one page, merged from /search and /discover (which redirects here).
 * The whole state is in the URL (SRCH-07): `q`, the filters, `like` (More like this: the recommender's basket, REC-01)
 * and `not` (Not this). With no state it opens with proactive rows. It is a plain GET form with links, so it works
 * without JS; ExploreIsland makes it live (debounced intent box, filters without a page load, + Plan, compare tray).
 */
export default async function ExplorePage({ searchParams }: PageProps<"/search">) {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const s18 = t.searchPage;
  const e = t.explore;
  const state = readState(await searchParams);
  const like = state.like ?? [];
  const not = state.not ?? [];
  // 503 / unreachable throws: the route's error boundary answers with a 5xx the CDN won't cache.
  const [info, thresholds] = await Promise.all([api.datasetInfo(), getThresholds()]);
  const result = like.length
    ? null
    : await search(state).catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 422) return err; // bad filter values or a malformed cursor
        throw err;
      });
  // Show the teacher's name from the URL only when the API confirms it (no spoofed "Taught by ...").
  const tname = result && !(result instanceof ApiError) ? await confirmTeacher(state, result.items) : null;
  const active = activeFilters(state);
  const counts = result && !(result instanceof ApiError) ? (result.facet_counts ?? undefined) : undefined;
  const browsing = isBrowsing(state);

  return (
    <>
      <form id="search-form" action={href("/search")} method="get" role="search" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
        <h1 className="text-h2">{e.title}</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">{e.lead}</p>
        <div data-tour="search" className="mt-6 flex max-w-3xl gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">{e.queryLabel}</span>
            {/* T10: the island turns the glass into a spinner while it reads the words or loads results (data-on). */}
            <IconSwap
              from={<SearchIcon className="size-5" />}
              to={<LoaderCircleIcon className="size-5 motion-safe:[.icon-swap[data-on]_&]:animate-spin" />}
              on={false}
              className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="explore-q"
              type="search"
              name="q"
              defaultValue={state.q?.[0]}
              placeholder={e.placeholder}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={500}
              className="h-14 rounded-lg pl-12 text-body sm:pr-20"
            />
            <KeyHint className="pointer-events-none absolute top-1/2 right-3 z-10 hidden -translate-y-1/2 rounded-md border px-2 py-0.5 font-mono text-label text-muted-foreground sm:block" />
          </label>
          {/* Live with JS (no button needed); without it, this submits the whole form. */}
          <noscript>
            <Button type="submit" size="lg" className="h-14 px-6">
              {t.search.button}
            </Button>
          </noscript>
        </div>
        {state.teacher && <input type="hidden" name="teacher" value={state.teacher[0]} />}
        {tname && <input type="hidden" name="tname" value={tname} />}
        {like.map((c) => (
          <input key={`like-${c}`} type="hidden" name="like" value={c} />
        ))}
        {not.map((c) => (
          <input key={`not-${c}`} type="hidden" name="not" value={c} />
        ))}

        {/* The island's line (what the intent box understood) has its height reserved, so nothing below moves. */}
        <div className="mt-2 min-h-5 max-w-3xl">
          <ExploreIsland s={e.client} locale={i18n.locale} />
        </div>
        <Chips state={state} info={info} tname={tname} i18n={i18n} />
        <a href="#results" className="sr-only rounded-md px-2 py-1 text-caption text-link underline focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center">
          {e.skipResults}
        </a>

        {browsing && (
          <div className="mt-8 flex flex-col gap-10">
            <RatedRow i18n={i18n} state={state} info={info} />
            <PersonalRowsIsland not={not} />
            {/* REC-06: pasting studieplan text is the planner's import; the plan it makes feeds the rows above. */}
            <p className="text-caption text-muted-foreground">
              {e.importPlan}{" "}
              <Link prefetch={false} href={href("/plan")} className="text-link underline">
                {e.importLink}
              </Link>
            </p>
          </div>
        )}

        <div className={`flex flex-col gap-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 ${browsing ? "mt-12 border-t pt-8" : "mt-6"}`}>
          {/* Filters come first in the DOM and tab order. Phones get a disclosure at the top; wide screens
              show it open as a rail (globals.css, .filters-disclosure). */}
          <details className="filters-disclosure group glass min-w-0 self-start rounded-lg border px-4">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between font-medium">
              {s18.filters}
              {active.length ? s18.active(active.length) : ""}
              {/* "+" turns into "×" when open; a keyboard-opened disclosure doesn't animate. */}
              <span aria-hidden className="text-muted-foreground transition-[rotate] duration-150 group-open:rotate-45 group-has-[summary:focus-visible]:transition-none">
                +
              </span>
            </summary>
            <div id="filters">
              <FilterFields info={info} state={state} counts={counts} i18n={i18n} />
              <noscript>
                <p className="border-t py-4 text-caption font-normal text-muted-foreground">{s18.pressSearch}</p>
              </noscript>
            </div>
          </details>

          <section id="results" aria-labelledby="results-heading" className="min-w-0 transition-opacity duration-150 ease-out data-[pending]:opacity-75">
            {like.length ? (
              <Recommendations state={state} i18n={i18n} info={info} thresholds={thresholds} />
            ) : (
              <SearchResults state={state} result={result!} info={info} thresholds={thresholds} i18n={i18n} browsing={browsing} />
            )}
          </section>
        </div>
      </form>
      {/* Outside the form: the panel has its own form and is not part of the search landmark. */}
      <AssistantIsland s={t.assistant} locale={i18n.locale} />
    </>
  );
}

async function SearchResults({
  state,
  result,
  info,
  thresholds,
  i18n,
  browsing,
}: {
  state: SearchState;
  result: Awaited<ReturnType<typeof search>> | ApiError;
  info: DatasetInfo;
  thresholds: Thresholds;
  i18n: I18n;
  browsing: boolean;
}) {
  const { t, tag, href } = i18n;
  const s18 = t.searchPage;
  const not = state.not ?? [];
  const items = result instanceof ApiError ? [] : result.items.filter((c) => !not.includes(c.code));
  const hidden = result instanceof ApiError ? 0 : result.items.length - items.length;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b pb-3">
        <div>
          {browsing && <p className="label-mono text-muted-foreground">{t.explore.allCourses}</p>}
          <h2 id="results-heading" className="text-xl font-semibold tracking-[-0.01em] tabular-nums" aria-live="polite">
            {result instanceof ApiError ? s18.noResults : plural(result.total, t.units.course[0], t.units.course[1], tag)}
          </h2>
          {!browsing && <Ask i18n={i18n} />}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select
            name="sort"
            label={s18.sortBy}
            value={state.sort?.[0]}
            fallback="relevance"
            options={Object.keys(SORTS).map((k): [string, string] => [k, s18.sorts[k] ?? k])}
          />
          {/* Hick (T9): the order means nothing for relevance, so it shows only once a sort is chosen. */}
          {(state.sort || state.order) && (
            <Select
              name="order"
              label={s18.order}
              value={state.order?.[0]}
              fallback=""
              options={[
                ["", s18.orderDefault],
                ["asc", s18.asc],
                ["desc", s18.desc],
              ]}
            />
          )}
        </div>
      </div>

      {result instanceof ApiError ? (
        <Notice>
          {s18.invalid(result.body?.message ?? s18.invalidFallback)}{" "}
          <Link href={href(searchHref({ q: state.q ?? [] }))} className="text-link underline">
            {s18.startOver}
          </Link>
          .
        </Notice>
      ) : result.total === 0 ? (
        <ZeroResults state={state} info={info} i18n={i18n} />
      ) : (
        <>
          {hidden > 0 && <p className="mt-3 text-caption text-muted-foreground">{t.explore.hidden(hidden)}</p>}
          {/* A query's best match leads at full width; the rest sit two to a row. */}
          <ol className={`mt-4 grid gap-3 xl:grid-cols-2 ${state.q && !state.cursor ? "xl:[&>li:first-child]:col-span-2" : ""}`}>
            {items.map((c) => (
              // T2: only this list is named for the card → course morph (the rows above may hold the same codes).
              <Card key={c.code} c={c} i18n={i18n} thresholds={thresholds} state={state} info={info} transitionName />
            ))}
          </ol>
          <nav aria-label={s18.pages} className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t pt-6 text-caption">
            <span className="text-muted-foreground tabular-nums">{s18.showing(result.items.length.toLocaleString(tag), result.total.toLocaleString(tag))}</span>
            <span className="flex flex-wrap gap-3">
              {state.cursor && (
                <Link prefetch={false} href={href(searchHref(state))} className={buttonVariants({ variant: "ghost", size: "lg" })}>
                  {s18.first}
                </Link>
              )}
              {result.next_cursor && (
                <Link prefetch={false} href={href(searchHref(state, { cursor: [result.next_cursor] }))} className={`${buttonVariants({ variant: "secondary", size: "lg" })} relative`} rel="next">
                  {s18.next(PAGE_SIZE)}
                  <ArrowRightIcon aria-hidden className="translate-x-px" />
                  <LinkPending />
                </Link>
              )}
            </span>
          </nav>
        </>
      )}
    </>
  );
}

/** "More like this" (REC-01…05): recommend_courses for the `like` codes, the words in the box and the filters. */
async function Recommendations({ state, i18n, info, thresholds }: { state: SearchState; i18n: I18n; info: DatasetInfo; thresholds: Thresholds }) {
  const { t, tag, href } = i18n;
  const d = t.discover;
  const like = state.like ?? [];
  const not = state.not ?? [];
  const cursor = state.cursor?.[0];
  const inputs = like.length + (state.q?.[0] ? 1 : 0);
  let res;
  try {
    res = await api.recommendCourses({
      basket_codes: like,
      interests_text: state.q?.[0] ?? null,
      filter: toFilter(state) as RecommendIn["filter"],
      limit: REC_PAGE,
      cursor,
    });
  } catch (err) {
    const code = err instanceof ApiError ? err.body?.code : undefined;
    const msg =
      code === "embedding_model_unavailable"
        ? d.noTextModel
        : err instanceof ApiError && err.status === 422
          ? d.invalid(err.body?.message ?? t.searchPage.invalidFallback)
          : code === "embeddings_unavailable"
            ? d.noEmbeddings
            : d.unavailable;
    return (
      <>
        <h2 id="results-heading" className="text-xl font-semibold tracking-[-0.01em]">
          {t.explore.likeResults(like.join(", "))}
        </h2>
        <Notice>{msg}</Notice>
      </>
    );
  }
  const items = res.items.filter((c) => !not.includes(c.code));
  const met = res.prereqs_unlocked.courses.filter((u) => u.mandatory_met);
  return (
    <>
      <div className="border-b pb-3">
        <h2 id="results-heading" className="text-xl font-semibold tracking-[-0.01em]" aria-live="polite">
          {t.explore.likeResults(res.basket_used.join(", ") || d.yourInterests)}
        </h2>
        <p className="mt-1 text-caption text-muted-foreground tabular-nums">
          {plural(res.total, t.units.course[0], t.units.course[1], tag)} · {d.resultsHint}
        </p>
        <Ask i18n={i18n} />
      </div>
      {!cursor && res.items[0] && isWeak(res.items[0].score) && <Notice>{d.weak}</Notice>}
      {res.basket_ignored.length > 0 && <Notice>{d.ignored(res.basket_ignored.map((b) => b.code).join(", "))}</Notice>}
      {!cursor && met.length > 0 && (
        <details className="mt-4 rounded-lg border px-4 py-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">{d.unlocked(met.length)}</summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {met.map((u) => (
              <li key={u.code} className="text-caption">
                <Link prefetch={false} href={href(`/course/${u.code}`)} className="hover:underline">
                  <span className="label-mono mr-2 text-muted-foreground">{u.code}</span>
                  <span className="font-medium [overflow-wrap:anywhere]">{u.title_en ?? u.code}</span>
                </Link>{" "}
                <span className="text-muted-foreground">
                  {d.via} {[...new Set(u.via)].join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {items.length === 0 ? (
        <Notice>{d.zero}</Notice>
      ) : (
        <ol className={`mt-4 grid gap-3 xl:grid-cols-2 ${cursor ? "" : "xl:[&>li:first-child]:col-span-2"}`}>
          {items.map((c) => {
            // REC-04: with more than one input, how much each one pulled this course up.
            const split = inputs > 1 ? reasons(c.breakdown, c.score) : null;
            return (
              <Card key={c.code} c={c} i18n={i18n} thresholds={thresholds} state={state} info={info} transitionName>
                {split && split.top.length > 0 && (
                  <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-caption">
                    {split.top.map((r) => (
                      <li key={r.code ?? "text"}>
                        {d.basedOn(r.code ?? d.yourInterests)} <span className="font-mono text-label text-muted-foreground tabular-nums">{r.pct}%</span>
                      </li>
                    ))}
                    {split.more > 0 && <li className="text-muted-foreground">{d.more(split.more)}</li>}
                  </ul>
                )}
              </Card>
            );
          })}
        </ol>
      )}
      {(res.next_cursor || cursor) && (
        <nav aria-label={t.searchPage.pages} className="mt-6 flex flex-wrap items-center gap-6 text-caption">
          {cursor && (
            <Link prefetch={false} href={href(searchHref(state))} className="inline-flex min-h-11 items-center text-link underline">
              {d.first}
            </Link>
          )}
          {res.next_cursor && (
            <Link prefetch={false} href={href(searchHref(state, { cursor: [res.next_cursor] }))} className="relative inline-flex min-h-11 items-center text-link underline" rel="next">
              {d.next(REC_PAGE)}
              <LinkPending className="inset-x-0 bottom-1" />
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

/** A plain "Ask about these results" link (DESIGN.md): opens the assistant where the page has it, else the connect page. */
function Ask({ i18n }: { i18n: I18n }) {
  return (
    <AskAssistant href={i18n.href("/connect")} studentHref={i18n.href("/plan")} className="mt-1 inline-flex min-h-11 items-center text-caption text-link underline sm:min-h-6">
      {i18n.t.explore.ask}
    </AskAssistant>
  );
}

const EDIT: Record<string, (info: DatasetInfo) => string[]> = {
  rating_min: () => ["3", "3.5", "4", "4.5"],
  workload_max: () => ["2", "2.5", "3", "3.5", "4"],
  period: (info) => info.periods,
  lang: (info) => info.languages,
  level: (info) => info.levels,
};

/**
 * The active filters as chips (SRCH-07): each removes itself (×), and the ones with a short list of values open a menu to
 * change the value in place. Plain links in a <details>: no client code, and they work without JS.
 */
function Chips({ state, info, tname, i18n }: { state: SearchState; info: DatasetInfo; tname: string | null; i18n: I18n }) {
  const { t, href } = i18n;
  const s18 = t.searchPage;
  const active = activeFilters(state);
  const pill = "tactile-sm inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border-strong px-3 text-caption hover:bg-glass-hover sm:pointer-fine:min-h-9";
  if (active.length === 0) return null;
  return (
    <ul aria-label={s18.activeFilters} className="mt-2 flex flex-wrap items-center gap-2">
      {active.map(([key, value]) => {
        const label = chipLabel(key, value, info, tname, i18n);
        const options = EDIT[key]?.(info).filter((v) => v !== value && !(state[key] ?? []).includes(v));
        return (
          <li key={`${key}=${value}`} className="relative flex items-center">
            {options?.length ? (
              <details className="group/chip">
                <summary aria-label={t.explore.changeLabel(label)} className={`${pill} cursor-pointer list-none rounded-r-none border-r-0 pr-2 [&::-webkit-details-marker]:hidden`}>
                  {label}
                  <span aria-hidden className="translate-y-px text-muted-foreground transition-transform duration-150 group-open/chip:rotate-180">
                    ▾
                  </span>
                </summary>
                {/* T17: grows from its chip (top left), 150 ms; opened from the keyboard it just appears. Items 16 − 4 = 12 px (T23). */}
                <ul className="absolute top-full left-0 z-20 mt-1 min-w-40 origin-top-left rounded-lg border bg-popover p-1 text-popover-foreground shadow-float group-open/chip:animate-in group-open/chip:fade-in-0 group-open/chip:zoom-in-95 group-open/chip:duration-150 group-open/chip:ease-out group-has-[>summary:focus-visible]/chip:animate-none">
                  {options.map((v) => (
                    <li key={v}>
                      <Link
                        prefetch={false}
                        scroll={false}
                        href={href(searchHref(state, { [key]: [...(state[key] ?? []).filter((x) => x !== value), v] }))}
                        className="flex min-h-11 items-center rounded-[12px] px-3 text-caption hover:bg-accent"
                      >
                        {chipLabel(key, v, info, tname, i18n)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <Link
              prefetch={false}
              scroll={false}
              href={href(searchHref(key === "teacher" ? { ...without(state, key), tname: [] } : without(state, key, value)))}
              className={options?.length ? `${pill} rounded-l-none pl-2` : pill}
            >
              {!options?.length && label}
              <span aria-hidden className="text-muted-foreground">
                ×
              </span>
              <span className="sr-only">
                {options?.length ? `${label} ` : ""}
                {s18.remove}
              </span>
            </Link>
          </li>
        );
      })}
      {active.length > 0 && (
        <li>
          <Link prefetch={false} scroll={false} href={href(searchHref({ q: state.q ?? [] }, {}))} className="inline-flex min-h-11 items-center px-1 text-caption text-link underline sm:pointer-fine:min-h-9">
            {s18.clearAll}
          </Link>
        </li>
      )}
    </ul>
  );
}

/** The `tname` from the URL if one of the results is taught by that person under that name, else null. */
async function confirmTeacher(state: SearchState, items: CourseHit[]): Promise<string | null> {
  const [id, name] = [state.teacher?.[0], state.tname?.[0]];
  if (!id || !name || items.length === 0) return null;
  try {
    const { courses } = await api.getCourses({ codes: [items[0].code], detail: "full" });
    return courses[0]?.teachers?.some((t) => t.person_id === id && t.name === name) ? name : null;
  } catch {
    return null;
  }
}

function chipLabel(key: string, value: string, info: DatasetInfo, tname: string | null, { t, label }: I18n): string {
  const s = t.searchPage;
  const e = t.explore;
  if (key === "ects_min") return s.ectsGte(value);
  if (key === "ects_max") return s.ectsLte(value);
  if (key === "rating_min") return e.chipRating(value);
  if (key === "workload_max") return e.chipWorkload(value);
  if (key === "like") return `${e.chipLike} ${value}`;
  if (key === "not") return `${e.chipNot} ${value}`;
  if (key === "teacher") return tname ? s.taughtBy(tname) : s.oneTeacher;
  if (key === "dept") return deptName(info, value);
  if (key === "period") return periodLabel(value, t.periods);
  if (key === "xday") return `${s.chipXday} ${t.weekdays[value] ?? value}`;
  const names: Record<string, string> = {
    level: s.chipLevel,
    lang: s.chipLang,
    exam: s.chipExam,
    scale: s.chipScale,
    slot: s.chipSlot,
    xslot: s.chipXslot,
    campus: s.chipCampus,
  };
  return key in FILTERS && names[key] ? `${names[key]}: ${label(value)}` : value;
}

/** SRCH-05: a way out of zero results. Each suggestion drops one filter and says how many courses that gives. */
async function ZeroResults({ state, info, i18n }: { state: SearchState; info: DatasetInfo; i18n: I18n }) {
  const { t, tag, href } = i18n;
  const s18 = t.searchPage;
  const filters: [string, SearchState][] = activeFilters(state)
    .filter(([key]) => key !== "not")
    .slice(0, 8)
    .map(([key, value]) => [
      chipLabel(key, value, info, null, i18n),
      key === "teacher" ? { ...without(state, key), tname: [] } : without(state, key, value),
    ]);
  const words: [string, SearchState][] = state.q && filters.length ? [[s18.searchWords(state.q[0]), without(state, "q")]] : [];
  const options = [...filters, ...words];
  const totals = await Promise.all(options.map(([, s]) => search(s, 1).then((r) => r.total, () => 0)));
  const way = (i: number) => ({ label: options[i][0], href: href(searchHref(options[i][1])), total: totals[i] });
  // Hick (T9): at most three ways out, the filters that give the most courses first; dropping the words only if room is left.
  const ways = filters
    .map((_, i) => way(i))
    .filter((w) => w.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);
  if (ways.length < 3 && words.length && totals[filters.length] > 0) ways.push(way(filters.length));
  return (
    <Notice>
      <p className="font-medium text-foreground">{s18.zeroTitle}</p>
      {ways.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {ways.map((w) => (
            <li key={w.href}>
              <Link prefetch={false} href={w.href} className="text-link underline">
                {s18.removeWay} {w.label}
              </Link>{" "}
              <span className="tabular-nums">→ {plural(w.total, t.units.course[0], t.units.course[1], tag)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2">
          {s18.zeroHint}{" "}
          <Link href={href("/search")} className="text-link underline">
            {s18.browseAll}
          </Link>
          .
        </p>
      )}
    </Notice>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="mt-6 rounded-md border border-dashed px-4 py-6 text-muted-foreground">{children}</div>;
}

/** `fallback` is the value when the URL has none; the island and a no-JS submit keep it out of the URL (data-default). */
function Select({
  name,
  label,
  value,
  fallback,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  fallback: string;
  options: [string, string][];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="label-mono text-muted-foreground">{label}</span>
      <select
        name={name}
        defaultValue={value ?? fallback}
        data-default={fallback}
        className="glass h-11 rounded-full border border-border-strong px-3 text-caption text-foreground sm:pointer-fine:h-9"
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
