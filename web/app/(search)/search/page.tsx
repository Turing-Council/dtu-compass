import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CourseRow, CourseRowHeader } from "@/components/course-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Unavailable } from "@/components/unavailable";
import { api, ApiError, type DatasetInfo, isUnavailable, type SearchQuery } from "@/lib/api/client";
import { periodLabel } from "@/lib/format";
import {
  activeFilters,
  FILTERS,
  type FilterKey,
  readState,
  type SearchState,
  searchHref,
  SORTS,
  toQuery,
  without,
} from "@/lib/search-params";

const PAGE_SIZE = 25; // SRCH-08: never more than 50 per page
const DAY_NAMES: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday" };

export async function generateMetadata({ searchParams }: PageProps<"/search">): Promise<Metadata> {
  const q = readState(await searchParams).q?.[0];
  return { title: q ? `“${q}” · Search` : "Search courses", robots: { index: false } };
}

const search = (state: SearchState, limit = PAGE_SIZE) => api.searchCourses(toQuery(state, limit) as SearchQuery);

/**
 * Course search (SRCH-01/05/07/08). A plain GET form: every filter, the sort and the page cursor live in
 * the URL, and it works without client JS. Filters apply when the form is submitted.
 */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const state = readState(await searchParams);
  let info: DatasetInfo, result: Awaited<ReturnType<typeof search>> | ApiError;
  try {
    [info, result] = await Promise.all([
      api.datasetInfo(),
      search(state).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 422) return e; // bad filter values or a malformed cursor
        throw e;
      }),
    ]);
  } catch (e) {
    if (isUnavailable(e)) return <Unavailable />;
    throw e;
  }
  const active = activeFilters(state);
  const counts = result instanceof ApiError ? undefined : (result.facet_counts ?? undefined);

  return (
    <form action="/search" method="get" role="search" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-10">
      <h1 className="text-h2">Search courses</h1>
      <div className="mt-4 flex max-w-2xl gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Course code, title or topic</span>
          <Input
            type="search"
            name="q"
            defaultValue={state.q?.[0]}
            placeholder="Course code, title or topic"
            autoComplete="off"
            enterKeyHint="search"
            className="h-11 text-body"
          />
        </label>
        <Button type="submit" size="lg" className="h-11 px-5">
          Search
        </Button>
      </div>
      {state.teacher && <input type="hidden" name="teacher" value={state.teacher[0]} />}
      {state.tname && <input type="hidden" name="tname" value={state.tname[0]} />}

      {active.length > 0 && (
        <ul aria-label="Active filters" className="mt-4 flex flex-wrap items-center gap-2">
          {active.map(([key, value]) => (
            <li key={`${key}=${value}`}>
              <Link
                href={searchHref(key === "teacher" ? { ...without(state, key), tname: [] } : without(state, key, value))}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-caption hover:bg-accent"
              >
                {chipLabel(key, value, info, state)}
                <span aria-hidden className="text-muted-foreground">×</span>
                <span className="sr-only">(remove)</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href={searchHref({ q: state.q ?? [] }, {})} className="text-caption text-link underline">
              Clear all
            </Link>
          </li>
        </ul>
      )}

      <div className="mt-8 flex flex-col gap-10 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
        <section aria-labelledby="results-heading" className="min-w-0 lg:col-start-2 lg:row-start-1">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b pb-3">
            <div className="flex w-full items-baseline justify-between gap-4 sm:w-auto">
              <h2 id="results-heading" className="font-medium" aria-live="polite">
                {result instanceof ApiError ? "No results" : `${result.total.toLocaleString("en")} ${result.total === 1 ? "course" : "courses"}`}
              </h2>
              <a href="#filters" className="text-caption text-link underline lg:hidden">
                Filters{active.length ? ` (${active.length})` : ""}
              </a>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Select name="sort" label="Sort by" value={state.sort?.[0] ?? "relevance"} options={Object.entries(SORTS)} />
              <Select
                name="order"
                label="Order"
                value={state.order?.[0] ?? ""}
                options={[
                  ["", "Default"],
                  ["asc", "Ascending"],
                  ["desc", "Descending"],
                ]}
              />
              <Button type="submit" variant="outline">
                Apply
              </Button>
            </div>
          </div>

          {result instanceof ApiError ? (
            <Notice>
              Some of these filters are not valid ({result.body?.message ?? "invalid input"}).{" "}
              <Link href={searchHref({ q: state.q ?? [] })} className="text-link underline">
                Start over with just the search words
              </Link>
              .
            </Notice>
          ) : result.total === 0 ? (
            <ZeroResults state={state} info={info} />
          ) : (
            <>
              <div className="mt-4">
                <CourseRowHeader />
                <ol>
                  {result.items.map((c) => (
                    <CourseRow key={c.code} c={c} />
                  ))}
                </ol>
              </div>
              <nav aria-label="Pages" className="mt-6 flex flex-wrap gap-6 text-caption">
                {state.cursor && (
                  <Link href={searchHref(state)} className="text-link underline">
                    First page
                  </Link>
                )}
                {result.next_cursor && (
                  <Link href={searchHref(state, { cursor: [result.next_cursor] })} className="text-link underline" rel="next">
                    Next {PAGE_SIZE} courses
                  </Link>
                )}
              </nav>
            </>
          )}
        </section>

        <aside id="filters" aria-label="Filters" className="scroll-mt-4 lg:col-start-1 lg:row-start-1">
          <Facet title="Level" field="level" values={info.levels} state={state} counts={counts} />
          <Facet title="Language" field="lang" values={info.languages} state={state} counts={counts} />
          <Facet title="Period" field="period" values={info.periods} state={state} counts={counts} label={periodLabel} />
          <fieldset className="border-t py-4">
            <legend className="label-mono float-left mb-3 w-full text-muted-foreground">ECTS</legend>
            <div className="clear-left flex items-center gap-2">
              <NumberInput name="ects_min" label="Minimum ECTS" value={state.ects_min?.[0]} placeholder="Min" />
              <span aria-hidden className="text-muted-foreground">–</span>
              <NumberInput name="ects_max" label="Maximum ECTS" value={state.ects_max?.[0]} placeholder="Max" />
            </div>
          </fieldset>
          <Facet
            title="Department"
            field="dept"
            values={info.departments.map((d) => d.code)}
            state={state}
            counts={counts}
            label={(code) => deptName(info, code)}
            scroll
          />
          <details
            className="border-t py-4"
            open={["exam", "scale", "slot", "xday"].some((k) => state[k])}
          >
            <summary className="cursor-pointer list-none font-medium">
              More filters
            </summary>
            <Facet title="Exam form" field="exam" values={info.exam_forms} state={state} counts={counts} />
            <Facet title="Grading scale" field="scale" values={info.grading_scales} state={state} counts={counts} />
            <Facet title="Has slot" field="slot" values={info.slots} state={state} counts={counts} columns />
            <Facet
              title="Not on these days"
              field="xday"
              values={info.weekdays.filter((d) => d in DAY_NAMES)}
              state={state}
              label={(d) => DAY_NAMES[d]}
            />
          </details>
          <div className="border-t py-4">
            <Button type="submit" className="w-full">
              Show results
            </Button>
          </div>
        </aside>
      </div>
    </form>
  );
}

function deptName(info: DatasetInfo, code: string) {
  const name = info.departments.find((d) => d.code === code)?.name;
  return name ? `${code} ${name}` : code;
}

function chipLabel(key: string, value: string, info: DatasetInfo, state: SearchState): string {
  if (key === "ects_min") return `ECTS ≥ ${value}`;
  if (key === "ects_max") return `ECTS ≤ ${value}`;
  if (key === "teacher") return state.tname ? `Taught by ${state.tname[0]}` : "Teacher";
  if (key === "dept") return deptName(info, value);
  if (key === "period") return periodLabel(value);
  if (key === "xday") return `Not on ${DAY_NAMES[value] ?? value}`;
  const f = FILTERS[key as FilterKey];
  return f ? `${f.label}: ${value}` : value;
}

/** SRCH-05: a way out of zero results. Each suggestion drops one filter and says how many courses that gives. */
async function ZeroResults({ state, info }: { state: SearchState; info: DatasetInfo }) {
  const options: [string, SearchState][] = activeFilters(state)
    .slice(0, 8)
    .map(([key, value]) => [
      chipLabel(key, value, info, state),
      key === "teacher" ? { ...without(state, key), tname: [] } : without(state, key, value),
    ]);
  if (state.q && options.length) options.push([`the search words “${state.q[0]}”`, without(state, "q")]);
  const totals = await Promise.all(options.map(([, s]) => search(s, 1).then((r) => r.total, () => 0)));
  const ways = options.map(([label, s], i) => ({ label, href: searchHref(s), total: totals[i] })).filter((w) => w.total > 0);
  return (
    <Notice>
      <p className="font-medium text-foreground">No courses match all of these.</p>
      {ways.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {ways.map((w) => (
            <li key={w.href}>
              <Link href={w.href} className="text-link underline">
                Remove {w.label}
              </Link>{" "}
              → {w.total.toLocaleString("en")} {w.total === 1 ? "course" : "courses"}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2">
          Try fewer or different words, a course code such as 02105, or{" "}
          <Link href="/search" className="text-link underline">
            browse all courses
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

function Facet({
  title,
  field,
  values,
  state,
  counts,
  label = (v) => v,
  scroll,
  columns,
}: {
  title: string;
  field: FilterKey;
  values: string[];
  state: SearchState;
  counts?: Record<string, Record<string, number>>;
  label?: (v: string) => string;
  scroll?: boolean;
  columns?: boolean;
}) {
  if (values.length === 0) return null;
  const chosen = state[field] ?? [];
  const known = counts?.[FILTERS[field].api];
  return (
    <fieldset className="border-t py-4">
      <legend className="label-mono float-left mb-3 w-full text-muted-foreground">{title}</legend>
      <ul
        className={`clear-left flex flex-col gap-1 ${scroll ? "max-h-64 overflow-y-auto pr-1" : ""} ${columns ? "grid grid-cols-4" : ""}`}
      >
        {values.map((v) => {
          const n = known ? (known[v] ?? 0) : null;
          const on = chosen.includes(v);
          return (
            <li key={v}>
              <label className={`flex min-h-8 cursor-pointer items-center gap-2 text-caption ${n === 0 && !on ? "text-muted-foreground" : ""}`}>
                <input type="checkbox" name={field} value={v} defaultChecked={on} className="size-4 accent-primary" />
                <span className={`min-w-0 flex-1 ${columns ? "font-mono" : ""}`}>{label(v)}</span>
                {n !== null && !columns && <span className="font-mono text-label text-muted-foreground tabular-nums">{n}</span>}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value: string; options: [string, string][] }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="label-mono text-muted-foreground">{label}</span>
      <select
        name={name}
        defaultValue={value}
        className="h-9 rounded-md border border-input bg-background px-2 text-caption text-foreground"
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

function NumberInput({ name, label, value, placeholder }: { name: string; label: string; value?: string; placeholder: string }) {
  return (
    <label className="min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <Input type="number" name={name} min={0} step={0.5} inputMode="decimal" defaultValue={value} placeholder={placeholder} className="h-9" />
    </label>
  );
}
