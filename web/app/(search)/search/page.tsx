import type { Metadata } from "next";
import Link from "next/link";
import { SearchIcon, SparklesIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AutoSubmit } from "@/components/auto-submit";
import { AskAssistant } from "@/components/ask-assistant";
import { CourseCard } from "@/components/course-card";
import { deptName, FilterFields } from "@/components/filters";
import { KeyHint } from "@/components/header-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, type CourseHit, type DatasetInfo, getThresholds, type SearchQuery } from "@/lib/api/client";
import { periodLabel } from "@/lib/format";
import { plural } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { AssistantIsland } from "./assistant-island";
import {
  activeFilters,
  FILTERS,
  readState,
  type SearchState,
  searchHref,
  SORTS,
  toQuery,
  without,
} from "@/lib/search-params";

const PAGE_SIZE = 25; // SRCH-08: never more than 50 per page

export async function generateMetadata({ searchParams }: PageProps<"/search">): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const q = readState(await searchParams).q?.[0];
  return { title: q ? t.searchPage.metaQuery(q) : t.searchPage.title, robots: { index: false }, alternates: alternates(locale, "/search") };
}

const search = (state: SearchState, limit = PAGE_SIZE) => api.searchCourses(toQuery(state, limit) as SearchQuery);

/**
 * Course search (SRCH-01/05/07/08). A plain GET form: every filter, the sort and the page cursor live in
 * the URL, and it works without client JS (one Search button submits everything); with JS, AutoSubmit
 * applies filter and sort changes immediately.
 */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const i18n = await getI18n();
  const { t, tag, href } = i18n;
  const s18 = t.searchPage;
  const state = readState(await searchParams);
  // 503 / unreachable throws: the route's error boundary answers with a 5xx the CDN won't cache.
  const [info, thresholds, result] = await Promise.all([
    api.datasetInfo(),
    getThresholds(),
    search(state).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 422) return e; // bad filter values or a malformed cursor
      throw e;
    }),
  ]);
  // Show the teacher's name from the URL only when the API confirms it (no spoofed "Taught by ...").
  const tname = await confirmTeacher(state, result instanceof ApiError ? [] : result.items);
  const active = activeFilters(state);
  const counts = result instanceof ApiError ? undefined : (result.facet_counts ?? undefined);

  return (
    <>
    <form id="search-form" action={href("/search")} method="get" role="search" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-10">
      <h1 className="text-h2">{s18.title}</h1>
      <div className="mt-4 flex max-w-3xl gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{s18.queryLabel}</span>
          <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-4 z-10 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            name="q"
            defaultValue={state.q?.[0]}
            placeholder={s18.queryPlaceholder}
            autoComplete="off"
            enterKeyHint="search"
            className="h-14 rounded-lg pl-12 text-body sm:pr-20"
          />
          <KeyHint className="pointer-events-none absolute top-1/2 right-3 z-10 hidden -translate-y-1/2 rounded-md border px-2 py-0.5 font-mono text-label text-muted-foreground sm:block" />
        </label>
        <Button type="submit" size="lg" className="h-14 px-6">
          {t.search.button}
        </Button>
      </div>
      {state.teacher && <input type="hidden" name="teacher" value={state.teacher[0]} />}
      {tname && <input type="hidden" name="tname" value={tname} />}

      {active.length > 0 && (
        <ul aria-label={s18.activeFilters} className="mt-4 flex flex-wrap items-center gap-2">
          {active.map(([key, value]) => (
            <li key={`${key}=${value}`}>
              <Link
                href={href(searchHref(key === "teacher" ? { ...without(state, key), tname: [] } : without(state, key, value)))}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-strong px-3 text-caption hover:bg-glass-hover"
              >
                {chipLabel(key, value, info, tname, i18n)}
                <span aria-hidden className="text-muted-foreground">×</span>
                <span className="sr-only">{s18.remove}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href={href(searchHref({ q: state.q ?? [] }, {}))} className="text-caption text-link underline">
              {s18.clearAll}
            </Link>
          </li>
        </ul>
      )}

      <div className="mt-6 flex flex-col gap-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
        {/* Filters come first in the DOM and tab order. Phones get a disclosure at the top; wide screens
            show it open as a rail (globals.css, .filters-disclosure). */}
        <details className="filters-disclosure glass min-w-0 self-start rounded-lg border px-4">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between font-medium">
            {s18.filters}
            {active.length ? s18.active(active.length) : ""}
            <span aria-hidden className="text-muted-foreground">+</span>
          </summary>
          <div id="filters">
            <FilterFields info={info} state={state} counts={counts} i18n={i18n} />
            <noscript>
              <p className="border-t py-4 text-caption font-normal text-muted-foreground">{s18.pressSearch}</p>
            </noscript>
          </div>
        </details>

        <section aria-labelledby="results-heading" className="min-w-0">
          <AskAssistant
            href={href("/connect")}
            studentHref={href("/plan")}
            className="glass group mb-6 flex items-start gap-4 rounded-lg border border-glow/40 p-4 shadow-[0_0_32px_-12px_var(--glow)] transition-colors hover:border-glow/70 hover:bg-glass-hover"
          >
            <SparklesIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span className="min-w-0">
              <span className="block font-semibold">{s18.ask.title}</span>
              <span className="mt-0.5 block text-caption font-normal text-muted-foreground">{s18.ask.text}</span>
            </span>
          </AskAssistant>
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b pb-3">
            <h2 id="results-heading" className="font-medium" aria-live="polite">
              {result instanceof ApiError ? s18.noResults : plural(result.total, t.units.course[0], t.units.course[1], tag)}
            </h2>
            <div className="flex flex-wrap items-end gap-2">
              <Select
                name="sort"
                label={s18.sortBy}
                value={state.sort?.[0]}
                fallback="relevance"
                options={Object.keys(SORTS).map((k): [string, string] => [k, s18.sorts[k] ?? k])}
              />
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
              <ol className="mt-4 grid gap-3 xl:grid-cols-2">
                {result.items.map((c) => (
                  <CourseCard key={c.code} c={c} i18n={i18n} thresholds={thresholds} />
                ))}
              </ol>
              <nav aria-label={s18.pages} className="mt-6 flex flex-wrap items-center gap-6 text-caption">
                <span className="text-muted-foreground">
                  {s18.showing(result.items.length.toLocaleString(tag), result.total.toLocaleString(tag))}
                </span>
                {state.cursor && (
                  <Link href={href(searchHref(state))} className="inline-flex min-h-11 items-center text-link underline">
                    {s18.first}
                  </Link>
                )}
                {result.next_cursor && (
                  <Link href={href(searchHref(state, { cursor: [result.next_cursor] }))} className="inline-flex min-h-11 items-center text-link underline" rel="next">
                    {s18.next(PAGE_SIZE)}
                  </Link>
                )}
              </nav>
            </>
          )}
        </section>
      </div>
      <AutoSubmit formId="search-form" />
    </form>
    {/* Outside the form: the panel has its own form and is not part of the search landmark. */}
    <AssistantIsland s={t.assistant} locale={i18n.locale} />
    </>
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
  if (key === "ects_min") return s.ectsGte(value);
  if (key === "ects_max") return s.ectsLte(value);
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
  const options: [string, SearchState][] = activeFilters(state)
    .slice(0, 8)
    .map(([key, value]) => [
      chipLabel(key, value, info, null, i18n),
      key === "teacher" ? { ...without(state, key), tname: [] } : without(state, key, value),
    ]);
  if (state.q && options.length) options.push([s18.searchWords(state.q[0]), without(state, "q")]);
  const totals = await Promise.all(options.map(([, s]) => search(s, 1).then((r) => r.total, () => 0)));
  const ways = options.map(([label, s], i) => ({ label, href: href(searchHref(s)), total: totals[i] })).filter((w) => w.total > 0);
  return (
    <Notice>
      <p className="font-medium text-foreground">{s18.zeroTitle}</p>
      {ways.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {ways.map((w) => (
            <li key={w.href}>
              <Link href={w.href} className="text-link underline">
                {s18.removeWay} {w.label}
              </Link>{" "}
              → {plural(w.total, t.units.course[0], t.units.course[1], tag)}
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

/** `fallback` is the value when the URL has none; AutoSubmit keeps it out of the URL (data-default). */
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
        className="glass h-9 rounded-full border border-border-strong px-3 text-caption text-foreground"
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

