import type { Metadata } from "next";
import type { ReactNode } from "react";
import { courseMenuStrings } from "@/components/course-menu-strings";
import { Banner } from "@/components/banner";
import { Signal } from "@/components/signal";
import { buttonVariants } from "@/components/ui/button-variants";
import { api, ApiError, getLimits } from "@/lib/api/client";
import { isWeak } from "@/lib/discover";
import { fill } from "@/lib/format";
import { count, type FindStrings, type I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { changed, chipsOf, waysOut } from "@/lib/search-filters";
import { type Known, readKnownState, readState, searchHref, type SearchState } from "@/lib/search-params";
import { alternates, pageMetadata } from "@/lib/seo";
import { AssistantIsland } from "@/components/assistant-island";
import { CompareBarIsland } from "@/components/compare-bar-island";
import { SkipLink } from "@/components/skip-link";
import { Cards } from "./cards";
import { confirmTeacher, countCourses, filterGroups, firstWord, type Found, leftOut, openTimes, popular, search, similar, speechOf } from "./data";
import { SearchField } from "./field";
import { FilterColumn } from "./filters";
import { BasketHead, ListHead, OffLink } from "./head";
import { BadFilter, CourseList, LeftOut, Results, Unlocked } from "./list";
import { SearchLive } from "./live";

/** "02451 and 02456", "these 3 courses" */
const likeTitle = (codes: string[], f: FindStrings) =>
  codes.length > 2 ? fill(f.moreLikeMany, { n: codes.length }) : fill(f.moreLike, { codes: codes.length === 2 ? fill(f.and, { a: codes[0], b: codes[1] }) : codes[0] });

export async function generateMetadata({ searchParams }: PageProps<"/search">): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const state = readState(await searchParams);
  const q = state.q?.[0];
  // The bare page is the one indexable address (sitemap, canonical); every query and filter combination stays out (robots.txt too).
  if (Object.keys(state).length === 0) return pageMetadata(locale, "/search", t.find.title, t.find.description);
  const title = state.like ? likeTitle(state.like, t.find) : q ? fill(t.find.metaQuery, { q }) : t.find.title;
  return { title, robots: { index: false }, alternates: alternates(locale, "/search") };
}

/** Asks for the courses. An address the API does not accept (an old cursor) is asked again without its page, then with the words alone. */
async function find(state: SearchState): Promise<{ state: SearchState; bad: number; res: Awaited<ReturnType<typeof search>> }> {
  const plain = Object.fromEntries(Object.entries(state).filter(([k]) => k === "q"));
  for (const [tried, bad] of [[state, 0], [changed(state, {}), 0], [plain, 1]] as const) {
    try {
      return { state: tried, bad, res: await search(tried) };
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 422)) throw err;
    }
  }
  return { state: {}, bad: 1, res: await search({}) };
}

/**
 * Find courses (SRCH-01…08) and courses like these (REC-01, REC-08), on one page: /discover and /browse come here. The whole
 * search is in the address (SRCH-07): the words, the filters, `like` and `not`. The server draws the page; it is a plain
 * form and links, so it works without scripts, and SearchLive makes it live.
 */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const i18n = await getI18n();
  const sp = await searchParams;
  // 503 / unreachable throws: error.tsx, with a 5xx the CDN won't cache.
  const [info, limits] = await Promise.all([api.datasetInfo(), getLimits()]);
  const { state, bad } = readKnownState(sp, info as Known);
  const { t, parts } = i18n;
  const f = t.find;
  const base = { s: f, sorting: t.sorting, menu: courseMenuStrings(i18n), parts, times: openTimes(info) };

  if (state.like) {
    const data = { ...base, groups: filterGroups(info, i18n), speech: speechOf(i18n, limits, null) };
    return <Basket state={state} bad={bad} data={data} i18n={i18n} />;
  }

  const found = await find(state);
  const { res } = found;
  const speech = speechOf(i18n, limits, await confirmTeacher(found.state, res.items));
  const data = { ...base, state: found.state, total: res.total, groups: filterGroups(info, i18n, res.facet_counts), speech };
  const badFilters = Math.max(bad, found.bad);
  const q = found.state.q?.[0];

  if (res.total > 0) {
    return (
      <Page data={{ ...data, heading: count(res.total, t.units.course, i18n.locale) }} bad={badFilters} i18n={i18n}>
        <ListHead />
        <Columns>
          <Results>
            <List state={found.state} items={res.items} next={res.next_cursor} i18n={i18n} />
          </Results>
        </Columns>
      </Page>
    );
  }

  const chips = chipsOf(found.state, data.groups, speech);
  const ways = chips.length ? await waysOut(chips, (off) => countCourses(changed(found.state, off)), f.speech) : [];
  if (ways.length > 0 || !q) {
    return (
      <Page data={{ ...data, heading: f.none }} bad={badFilters} i18n={i18n}>
        <ListHead />
        <Columns>
          <Results>
            <Nothing ways={ways} i18n={i18n} />
          </Results>
        </Columns>
      </Page>
    );
  }

  const [word, courses] = await Promise.all([firstWord(q), popular()]);
  return (
    <Page data={{ ...data, heading: fill(f.noMatch, { q }) }} bad={badFilters} i18n={i18n}>
      <div className="flex flex-col gap-8 pt-4 lg:gap-12 lg:pt-6">
        <div className="flex flex-col items-start gap-2">
          <h1 id="list-title" tabIndex={-1} className="text-section outline-none [overflow-wrap:anywhere]">
            {fill(f.noMatch, { q })}
          </h1>
          <p className="text-body text-muted-foreground">{f.noMatchHint}</p>
          {word && (
            <a href={parts.base + searchHref({ q: [word] })} className={`${buttonVariants({ variant: "secondary" })} mt-2.5 max-w-full max-lg:border-primary max-lg:bg-primary max-lg:text-primary-foreground`}>
              <span className="truncate">{fill(f.searchFor, { word })}</span>
            </a>
          )}
        </div>
        {courses.length > 0 && (
          <section aria-labelledby="popular" id="results" tabIndex={-1} className="@container/list flex flex-col gap-3 outline-none lg:gap-5">
            <h2 id="popular" className="text-card-title">
              {f.popular}
            </h2>
            <ul className="grid gap-3 lg:gap-5 @min-[37.5rem]/list:grid-cols-2 @min-[78rem]/list:grid-cols-4">
              <Cards items={courses} i18n={i18n} named />
            </ul>
          </section>
        )}
      </div>
    </Page>
  );
}

type Data = Omit<Parameters<typeof SearchLive>[0], "children">;

function Page({ data, bad, i18n, children }: { data: Data; bad: number; i18n: I18n; children: ReactNode }) {
  const { t, parts, tag } = i18n;
  const f = t.find;
  return (
    <>
      {/* Without scripts all filters are open, and what only works with them is not there. `hidden` is important in Tailwind's base layer, and there only the same layer can win. */}
      <noscript>
        <style>{"@layer base{[data-nojs][data-nojs]{display:block!important}}[data-js]{display:none!important}"}</style>
      </noscript>
      <SearchLive {...data}>
        <div className="mx-auto flex w-full max-w-[calc(var(--container-content)+2*var(--gutter))] flex-col gap-4 px-(--gutter) pt-4 pb-6 lg:gap-6 lg:pt-7 lg:pb-(--page-end)">
          <SearchField label={t.searchWindow.title} placeholder={t.searchWindow.placeholder} placeholderShort={t.searchWindow.placeholderShort} clear={t.searchWindow.clearField} />
          <SkipLink to="results" className="sr-only rounded-md text-detail text-link underline focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center">
            {f.skipFilters}
          </SkipLink>
          <BadFilter key={searchHref(data.state)} n={bad} />
          {children}
        </div>
        <CompareBarIsland s={t.compareBar} prefix={parts.base} tag={tag} />
      </SearchLive>
      {/* Outside the search form: the panel has its own. */}
      <AssistantIsland s={t.assistant} locale={i18n.locale} />
    </>
  );
}

/** `flush`: the parent has the right distance already. */
const Columns = ({ flush, children }: { flush?: boolean; children: ReactNode }) => (
  <div className={`flex flex-col gap-4 lg:flex-row lg:gap-5 ${flush ? "" : "lg:-mt-1"}`}>
    <FilterColumn />
    {children}
  </div>
);

function List({ state, items, next, i18n }: { state: SearchState; items: Found; next: string | null | undefined; i18n: I18n }) {
  return (
    <CourseList key={searchHref(state, { cursor: state.cursor ?? [] })} count={items.length} next={next ?? null}>
      <Cards items={items} i18n={i18n} named />
    </CourseList>
  );
}

/** The filters leave no course: which one to take away, and how many courses that gives (SRCH-05). */
function Nothing({ ways, i18n }: { ways: Awaited<ReturnType<typeof waysOut>>; i18n: I18n }) {
  const { t, href } = i18n;
  const f = t.find;
  const look = `${buttonVariants({ variant: "secondary" })} w-full h-auto! min-h-12.5 py-2 lg:min-h-(--control-md) whitespace-normal!`;
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-4 lg:p-8">
      <h2 className="text-section">{f.nothing}</h2>
      <p className="text-body text-muted-foreground">{f.nothingHint}</p>
      <ul className="flex flex-col gap-3 pt-2.5 lg:max-w-100">
        {ways.map((w) => (
          <li key={w.label}>
            <OffLink off={w.off} className={look}>
              {`${w.label}: ${count(w.total, t.units.course, i18n.locale)}`}
            </OffLink>
          </li>
        ))}
        {ways.length === 0 && (
          <li>
            <a href={href("/search")} className={look}>
              {f.allCourses}
            </a>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Courses like the ones on the list (REC-01, REC-08): the closest ten, what the list opens up, and what was hidden or left out. */
async function Basket({ state, bad, data, i18n }: { state: SearchState; bad: number; data: Omit<Data, "state" | "total" | "heading">; i18n: I18n }) {
  const { t, parts } = i18n;
  const f = t.find;
  const heading = likeTitle(state.like, f);
  const page = (total: number, children: ReactNode, filters = false) => (
    <Page data={{ ...data, state, total, heading }} bad={bad} i18n={i18n}>
      <BasketHead add={t.searchWindow} filters={filters} />
      <div className="flex flex-col gap-4 lg:-mt-1 lg:gap-5">{children}</div>
    </Page>
  );
  // A list of unknown codes (422) is a list with nothing in it, not a fault of the page.
  const res = await similar(state)
    .catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 422 && state.cursor) return similar(changed(state, {}));
      throw err;
    })
    .catch((err: unknown) => {
      if (err instanceof ApiError && (err.status === 422 || err.status === 503)) return err;
      throw err;
    });
  if (res instanceof ApiError) {
    if (res.status === 422) return page(0, <LeftOut codes={await leftOut(state.like)} />);
    return page(
      0,
      <div role="alert" className="flex flex-col items-center gap-2 pt-8 pb-16 text-center lg:pt-0 lg:pb-32">
        <Signal kind="problem" />
        <h2 className="text-section text-balance">{f.unavailable}</h2>
        <p className="text-body text-muted-foreground">{f.unavailableHint}</p>
        <a href={parts.base + searchHref(state)} className={`${buttonVariants({ variant: "secondary" })} mt-2.5`}>
          {f.tryAgain}
        </a>
      </div>,
    );
  }

  const not = state.not ?? [];
  const opened = (res.prereqs_unlocked?.courses ?? []).filter((c) => c.mandatory_met && !not.includes(c.code)).map(({ code, via }) => ({ code, via }));
  const ignored = res.basket_ignored.length ? await leftOut(res.basket_ignored.map((c) => c.code)) : [];
  const weak = !state.cursor && res.items.length > 0 && isWeak(res.items[0].score);
  const chips = res.items.length === 0 ? chipsOf(state, data.groups, data.speech) : [];
  const ways = chips.length ? await waysOut(chips, (off) => countCourses(changed(state, off)), f.speech) : [];
  return page(
    res.total,
    <>
      {ignored.length > 0 && <LeftOut codes={ignored} />}
      {weak && <Banner title={f.weak}>{f.weakHint}</Banner>}
      <Unlocked key={`${state.like.join()}-${not.join()}`} courses={opened} />
      <Columns flush>
        <Results>{res.items.length ? <List state={state} items={res.items} next={res.next_cursor} i18n={i18n} /> : <Nothing ways={ways} i18n={i18n} />}</Results>
      </Columns>
    </>,
    true,
  );
}
