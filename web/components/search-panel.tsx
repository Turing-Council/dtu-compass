"use client";

import { type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { ArrowRightIcon, CheckIcon, HistoryIcon, PlusIcon, SearchIcon, ThumbsUpIcon, XIcon } from "lucide-react";
import { type Quick, quickSearch } from "@/app/(search)/search/actions";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { BASKET_KEY, basketCodes } from "@/lib/explore";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Dict } from "@/lib/i18n";
import { lastSearches, SEARCHES_KEY, withSearch } from "@/lib/last-searches";
import { oneAtATime } from "@/lib/one-at-a-time";

export type SearchStrings = Dict["searchWindow"];

const PAUSE_MS = 250; // as the box on /search: short enough to feel live
const SHAPES_AFTER_MS = 300; // a fast answer shows no loading shapes
const ENTER_WAITS_MS = 2000; // then Enter searches the plain words
const askSearch = oneAtATime(quickSearch);
const fill = (tpl: string, values: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: nothing to show
  }
}
function remember(text: string) {
  if (!text.trim()) return;
  try {
    localStorage.setItem(SEARCHES_KEY, withSearch(stored(SEARCHES_KEY), text));
  } catch {
    // storage blocked: the search still works
  }
}

/**
 * Adding a course to a list: a press gives back its code and opens no page. `has`: the codes that are on the list.
 * `all`: with the courses' numbers and a link to the whole result page, as on Compare.
 */
export type Pick = { has: readonly string[]; onPick: (code: string) => void; all?: boolean };
type Options = { id: string; text: string; setText: (text: string) => void; s: SearchStrings; prefix: string; pick?: Pick; page?: boolean };

/**
 * The search panel: what stands under a search field while you type (SRCH-01). Used by the search window (⌘K) and made
 * for the home page's field too. Load it lazily (PERF-03) and render it only in the browser: it reads localStorage.
 *
 *     const { field, submit, panel } = useSearchPanel({ id, text, setText, s, prefix });
 *     <form action={`${prefix}/search`} onSubmit={submit}><input name="q" value={text} onChange={…} {...field} /></form>
 *     {panel}
 *
 * Focus stays in the field; ↑ ↓ move through the list, Enter opens the marked line, or the whole result page.
 * Nothing typed: last searches (this browser only), "More like" for the basket (REC-07), three examples. Typing: the
 * filters that were read (each can go back to plain words), five courses and a link to all of them. The same words and
 * filters are in that link, so the number is the same on /search.
 * With `pick` it adds a course to a list: only courses, nothing before you type, and Enter takes the first one that is
 * not on the list yet.
 * With `page` it stands in the page under the field, as on the home page: three courses, so the page does not get longer.
 */
export function useSearchPanel({ id, text, setText, s, prefix, pick, page }: Options) {
  const words = text.trim();
  const [before, setBefore] = useState(() => lastSearches(stored(SEARCHES_KEY)));
  const [basket] = useState(() => basketCodes(stored(BASKET_KEY)));
  const [off, setOff] = useState<string[]>([]);
  const [tries, setTries] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; res: Quick | null } | null>(null);
  const [slow, setSlow] = useState("");
  const [active, setActive] = useState(-1);
  const [again, setAgain] = useState("");
  // Adding with a keyboard: the first course not on the list is marked for Enter. A sheet for fingers marks nothing.
  const wide = useMedia(WIDE);
  const latest = useRef("");
  const asked = useRef<{ key: string; answer: ReturnType<typeof askSearch> } | null>(null);
  /** The words Enter was pressed with, while their answer is on its way. */
  const [going, setGoing] = useState(false);
  const leaving = useRef(false);
  /** Adding: the question Enter was pressed on before its answer was there. */
  const entered = useRef("");
  const leave = (on: boolean) => {
    leaving.current = on;
    setGoing(on);
  };
  // Back from the browser's memory of the page: it is not going anywhere now.
  useEffect(() => {
    const back = () => leave(false);
    addEventListener("pageshow", back);
    return () => {
      leaving.current = false; // the window closed, or another page opened: stay there
      entered.current = "";
      removeEventListener("pageshow", back);
    };
  }, []);

  // One question is one key: an answer to an older one is dropped.
  const key = words && JSON.stringify([words, off, tries]);
  const ask = () => {
    if (asked.current?.key !== key) asked.current = { key, answer: askSearch(words, off) };
    return asked.current.answer;
  };
  useEffect(() => {
    latest.current = key;
    if (!key) return;
    const soon = setTimeout(() => {
      if (leaving.current) return;
      void ask().then((res) => res !== undefined && latest.current === key && setAnswer({ key, res }));
    }, PAUSE_MS);
    const wait = setTimeout(() => setSlow(key), PAUSE_MS + SHAPES_AFTER_MS);
    return () => {
      clearTimeout(soon);
      clearTimeout(wait);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- `key` is words, off and tries

  // The marked line belongs to one list: typing or a new answer starts again at the field.
  const list = `${key} ${answer?.key}`;
  if (again !== list) {
    setAgain(list);
    setActive(pick && wide && answer?.key === key ? (answer?.res?.rows.findIndex((r) => !pick.has.includes(r.code)) ?? -1) : -1);
  }

  // In a page there is room for less.
  const rowCount = page ? 3 : 5;
  const heads = (
    <div aria-hidden className="hidden items-center gap-3.5 text-tiny text-muted-foreground lg:flex @max-[29rem]/rows:gap-2.5">
      <span className="w-19">{s.workload}</span>
      <span className="w-24 text-right @max-[29rem]/rows:w-17">{s.average}</span>
    </div>
  );
  const LINE = page ? "gap-2.5 px-4 text-body lg:min-h-9 lg:px-5" : "gap-2.5 px-4 text-body lg:px-5";
  const ready = !!key && answer?.key === key;
  const res = key ? (answer?.res ?? null) : null;
  const failed = ready && !answer?.res;

  // Every line that can be marked, in the order they stand.
  let count = 0;
  const option = (href: string, className: string, children: ReactNode, onPick?: (e: MouseEvent) => void) => {
    const i = count++;
    return (
      <a
        key={`${i} ${href}`}
        id={`${id}-${i}`}
        role="option"
        aria-selected={i === active}
        tabIndex={-1}
        href={prefix + href}
        onClick={onPick}
        className={`relative flex min-h-11 items-center hover:bg-muted aria-selected:bg-muted before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary not-aria-selected:before:hidden ${className}`}
      >
        {children}
      </a>
    );
  };
  // Fills the field instead of leaving the page; a click with ⌘ or Ctrl still opens the page in a new tab.
  const say = (words: string, icon: ReactNode) =>
    option(`/search?q=${encodeURIComponent(words)}`, LINE, [icon, <span key="t" className="min-w-0 truncate">{words}</span>], (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      setText(words);
      document.getElementById(id)?.focus();
    });

  const ICON = "size-4 shrink-0 text-muted-foreground";
  let body: ReactNode;
  if (!key && pick) {
    body = null;
  } else if (!key) {
    const [a, b] = basket;
    // Four lines at most in a page: the last searches and the basket first, the examples fill up.
    const last = page ? before.slice(0, 2) : before;
    const room = page ? 4 - last.length - (basket.length > 0 ? 1 : 0) : undefined;
    const like = !b ? a : basket.length === 2 ? fill(s.and, { a, b }) : fill(s.andMore, { codes: `${a}, ${b}`, n: basket.length - 2 });
    body = (
      <div id={`${id}-list`} role="listbox" aria-label={s.title} className={page ? "py-1" : "py-2"}>
        {(before.length > 0 || basket.length > 0) && (
          <div role="group" aria-label={s.before} className="pb-2">
            {before.length > 0 && <p aria-hidden className="px-4 py-2 text-small font-semibold text-muted-foreground lg:px-5">{s.before}</p>}
            {last.map((b) => say(b, <HistoryIcon key="i" aria-hidden strokeWidth={1.75} className={ICON} />))}
            {basket.length > 0 &&
              option(`/search?${basket.map((c) => `like=${c}`).join("&")}`, LINE, [
                <ThumbsUpIcon key="i" aria-hidden strokeWidth={1.75} className={ICON} />,
                <span key="t" className="min-w-0 truncate">{fill(s.moreLike, { codes: like })}</span>,
              ])}
          </div>
        )}
        <div role="group" aria-label={s.try}>
          <p aria-hidden className="px-4 py-2 text-small font-semibold text-muted-foreground lg:px-5">{s.try}</p>
          {s.examples.filter((x) => !before.includes(x)).slice(0, room && Math.min(room, 3)).map((x) => say(x, <SearchIcon key="i" aria-hidden strokeWidth={1.75} className={ICON} />))}
        </div>
      </div>
    );
  } else if (failed && pick) {
    body = (
      <div className="flex flex-col items-start gap-3 px-4 py-4 lg:px-5">
        <p className="text-muted-foreground">{s.add.failed}</p>
        <button type="button" onClick={() => setTries(tries + 1)} className={BUTTON}>
          {s.again}
        </button>
      </div>
    );
  } else if (ready && res && res.total === 0 && pick) {
    body = <p className="px-4 py-4 text-muted-foreground lg:px-5">{s.add.nothing}</p>;
  } else if (failed) {
    body = (
      <Message title={s.failed} hint={s.failedHint} page={page}>
        <button type="button" onClick={() => setTries(tries + 1)} className={BUTTON}>
          {s.again}
        </button>
      </Message>
    );
  } else if (ready && res && res.total === 0) {
    const look = page ? buttonVariants({}) : BUTTON;
    const { way } = res;
    body = (
      <Message title={fill(s.nothing, { words })} hint={way === "filters" ? s.filtersHint : s.nothingHint} page={page}>
        {way === "filters" ? (
          <a href={prefix + res.more} onClick={() => remember(words)} className={look}>
            {s.toFilters}
          </a>
        ) : (
          way && (
            <button
              type="button"
              onClick={() => {
                setText(way.word);
                document.getElementById(id)?.focus();
              }}
              className={look}
            >
              {fill(s.searchFor, { words: way.word })}
            </button>
          )
        )}
      </Message>
    );
  } else if (pick && res && res.total > 0) {
    // Adding to a list: a press takes the course, and what is on the list says so. `all`: the rows of the result list with
    // their numbers, and all results under them; without it the code, the name, when, and an "Add" button.
    body = (
      <div aria-busy={!ready} className={ready ? "" : "opacity-60 transition-opacity delay-300"}>
        {pick.all && res.chips.length === 0 && <div className="flex justify-end px-5 lg:pt-3">{heads}</div>}
        <ul id={`${id}-list`} role="listbox" aria-label={s.results} className={`max-lg:flex max-lg:flex-col max-lg:gap-2 max-lg:px-4 ${pick.all ? "max-lg:pt-3 lg:py-1" : "max-lg:pb-4 lg:pb-2"}`}>
          {res.rows.map((r) => {
            const i = count++;
            const on = pick.has.includes(r.code);
            const mark = on && (
              <span className="flex shrink-0 items-center gap-1.5 text-small font-semibold text-good-text">
                <CheckIcon aria-hidden strokeWidth={1.75} className="size-4" />
                {pick.all ? s.add.chosen : s.add.onList}
              </span>
            );
            return (
              <li
                key={r.code}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                aria-disabled={on || undefined}
                onClick={on || !ready ? undefined : () => pick.onPick(r.code)}
                className={`group/row relative cursor-pointer items-center before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary not-aria-selected:before:hidden aria-disabled:cursor-default max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:before:hidden max-lg:aria-selected:border-primary lg:min-h-13.5 lg:px-5 lg:py-1.5 lg:not-aria-disabled:hover:bg-muted lg:aria-selected:bg-muted ${pick.all ? `flex min-h-13.5 gap-3.5 max-lg:px-3.5 max-lg:py-2.5 ${on ? "**:data-numbers:hidden" : ""}` : "grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 max-lg:p-3 lg:gap-x-3.5"}`}
              >
                {pick.all ? (
                  <>
                    <div className="flex min-w-0 grow">{r.row}</div>
                    {mark || <Plus className="lg:hidden" />}
                  </>
                ) : (
                  <>
                    <span className="rounded-sm bg-muted px-1.5 py-0.5 text-small font-semibold tabular-nums lg:row-span-2">{r.code}</span>
                    <span className="text-body [overflow-wrap:anywhere] max-lg:order-1 max-lg:col-span-2 max-lg:mt-1 max-lg:font-medium lg:truncate lg:self-end">{r.title}</span>
                    <span className="text-detail text-muted-foreground lg:col-start-2 lg:truncate lg:self-start">
                      {r.short}
                      <span className="max-lg:hidden">{r.when.slice(r.short.length)}</span>
                    </span>
                    <span className="col-start-3 row-span-2 row-start-1">{mark || <Plus word={s.add.add} />}</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {pick.all && (
          <div className="px-4 py-3 lg:border-t lg:px-5">
            <a href={prefix + res.more} onClick={() => remember(words)} className="hit-pad inline-flex items-center gap-1.5 text-button text-link hover:underline">
              {res.total === 1 ? s.showOne : fill(s.showAll, { n: res.total })}
              <ArrowRightIcon aria-hidden strokeWidth={1.75} className="size-4" />
            </a>
          </div>
        )}
      </div>
    );
  } else if (res && res.total > 0) {
    // Also while the next answer is on its way: the last one stays, a step back.
    body = (
      <div aria-busy={!ready} className={ready ? "" : "opacity-60 transition-opacity delay-300"}>
        {!page && <div className="flex justify-end px-5 lg:pt-3">{heads}</div>}
        <div id={`${id}-list`} role="listbox" aria-label={s.results} className="max-lg:flex max-lg:flex-col max-lg:gap-2 max-lg:p-4 max-lg:pt-3">
          {res.rows.slice(0, rowCount).map((r) =>
            option(
              `/course/${r.code}`,
              `min-h-13.5 py-1.5 ${page ? "lg:min-h-12.5 lg:py-1" : ""} max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:px-3.5 max-lg:py-2.5 max-lg:before:hidden max-lg:aria-selected:border-primary lg:px-5`,
              r.row,
              () => remember(words),
            ),
          )}
          {option(
            res.more,
            `gap-1.5 text-button text-link max-lg:justify-center max-lg:rounded-md lg:border-t ${page ? "lg:min-h-9 lg:px-5" : "justify-center lg:mt-2 lg:min-h-12"}`,
            [<span key="t">{res.total === 1 ? s.showOne : fill(s.showAll, { n: res.total })}</span>, <ArrowRightIcon key="i" aria-hidden strokeWidth={1.75} className="size-4" />],
            () => remember(words),
          )}
        </div>
      </div>
    );
  } else if (slow === key && page) {
    body = [0, 1, 2].map((i) => (
      <div key={i} aria-hidden className="flex min-h-13.5 items-center gap-3.5 border-b px-5 last:border-b-0">
        <span className="skeleton h-6 w-14.5" />
        <span className="flex flex-1 flex-col gap-1.5">
          <span className="skeleton h-3.5 w-3/5" />
          <span className="skeleton h-3 w-2/5" />
        </span>
        <span className="skeleton h-5 w-12" />
      </div>
    ));
  } else if (slow === key) {
    body = (
      <div className="flex flex-col gap-3 px-4 py-4 lg:px-5">
        {!page && <p className="text-detail text-muted-foreground">{s.searching}</p>}
        {[0, 1, 2].map((i) => (
          <span key={i} aria-hidden className="skeleton block h-9 w-full" />
        ))}
      </div>
    );
  }

  const chips = res?.chips ?? [];
  const panel = (
    <>
      {/* Said, not only shown: how many, none, or that it failed. */}
      <p aria-live="polite" className="sr-only">
        {failed ? s.failed : ready && res ? (res.total ? fill(s.count[res.total === 1 ? 0 : 1], { n: res.total }) : fill(s.nothing, { words })) : ""}
      </p>
      {!key && !pick && before.length > 0 && (
        // Outside the list (a listbox holds only its lines), drawn on the first heading's line.
        <div className="relative h-0">
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem(SEARCHES_KEY);
              } catch {}
              setBefore([]);
              document.getElementById(id)?.focus();
            }}
            className="hit-pad absolute top-3 right-3 z-10 inline-flex min-h-7 items-center rounded-md px-2 text-small font-semibold text-link hover:underline"
          >
            {s.forget}
            <span className="sr-only"> ({s.before})</span>
          </button>
        </div>
      )}
      {key && (chips.length > 0 || (page && ((res && res.total > 0) || (slow === key && !ready)))) && !failed && (
        <div className={`flex flex-wrap items-center gap-2 px-4 pt-3 text-detail text-muted-foreground lg:bg-background lg:px-5 ${page ? "lg:min-h-11 lg:py-1.5" : "lg:border-b lg:py-2.5"}`}>
          {chips.length > 0 ? s.understood : !res && s.searching}
          {chips.map((c) => (
            <button
              key={`${c.field}:${c.value}`}
              type="button"
              aria-label={fill(s.asWords, { words: c.text })}
              onClick={() => {
                setOff([...off, `${c.field}:${c.value}`]);
                document.getElementById(id)?.focus();
              }}
              className="tactile-sm inline-flex h-11 items-center gap-1.5 rounded-md border border-primary bg-field px-2.5 font-semibold text-link hover:bg-accent lg:h-8"
            >
              {c.text}
              <XIcon aria-hidden strokeWidth={1.75} className="size-4" />
            </button>
          ))}
          {/* In a page, and when adding with numbers, the column heads stand on this line. */}
          {(page ? res?.total !== 0 : pick?.all && (res?.total ?? 0) > 0) && <span className="ml-auto">{heads}</span>}
        </div>
      )}
      {body}
    </>
  );

  return {
    panel,
    /** The best matches of the newest answer (ten at most), best first. */
    codes: res?.codes ?? NONE,
    /** For the `<input>`: the list's keys and names. The caller keeps `value` and `onChange`. */
    field: {
      id,
      role: "combobox",
      "aria-expanded": count > 0,
      "aria-controls": count > 0 ? `${id}-list` : undefined,
      "aria-autocomplete": "list",
      "aria-activedescendant": active >= 0 && active < count ? `${id}-${active}` : undefined,
      onKeyDown: (e: KeyboardEvent) => {
        if (e.nativeEvent.isComposing) return;
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && count > 0) {
          e.preventDefault();
          // -1 is the field itself: past either end the mark goes back there.
          const next = ((active + 1 + (e.key === "ArrowDown" ? 1 : -1) + count + 1) % (count + 1)) - 1;
          setActive(next);
          document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
        } else if (e.key === "Enter" && active >= 0) {
          e.preventDefault();
          document.getElementById(`${id}-${active}`)?.click();
        } else if (e.key === "Enter" && pick && key) {
          // Faster than the answer: the course is taken when it comes, if there is no doubt which one is meant.
          e.preventDefault();
          entered.current = key;
          void ask().then((res) => {
            // Typing on asks another question, and Esc takes this one back.
            if (!res || entered.current !== key || latest.current !== key) return;
            const fit = res.rows.find((r) => r.code === words.toUpperCase()) ?? (res.total === 1 ? res.rows[0] : undefined);
            if (fit && !pick.has.includes(fit.code)) pick.onPick(fit.code);
          });
        } else if (e.key === "Escape") {
          entered.current = "";
        }
      },
    } as const,
    /** Enter waits for the filters that are read from the words: show it on the form's button. */
    going,
    /**
     * For the `<form>`: Enter opens the result page with the filters that are read from the words. Before the answer is here
     * it waits for it, two seconds at most; without one it searches the plain words, as the form does without scripts.
     */
    submit: (e: FormEvent) => {
      if (pick) return e.preventDefault(); // the marked course is added by the field's Enter
      remember(words);
      if (!key || failed) return; // the plain form: /search?q=…
      e.preventDefault();
      if (ready && res) return location.assign(prefix + res.more);
      if (leaving.current) return;
      leave(true);
      const late = new Promise<null>((done) => setTimeout(() => done(null), ENTER_WAITS_MS));
      void Promise.race([ask(), late]).then((found) => leaving.current && location.assign(prefix + (found?.more ?? `/search?${new URLSearchParams({ q: words })}`)));
    },
  };
}

const NONE: string[] = [];
const BUTTON = "tactile inline-flex h-(--control-md) items-center rounded-md border border-input bg-field px-4 text-button hover:bg-muted";

/** The "Add" of a row: the whole row is the button. */
function Plus({ word, className = "" }: { word?: string; className?: string }) {
  return (
    <span aria-hidden className={`flex size-11 shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-card text-button group-hover/row:bg-muted lg:h-9 lg:w-auto lg:px-3.5 ${className}`}>
      <PlusIcon strokeWidth={1.75} className="size-5 lg:size-4" />
      {word && <span className="max-lg:hidden">{word}</span>}
    </span>
  );
}

function Message({ title, hint, page, children }: { title: string; hint: string; page?: boolean; children?: ReactNode }) {
  return (
    <div className={`flex flex-col items-start gap-3 px-4 lg:px-5 ${page ? "py-4" : "py-6"}`}>
      <div className="flex flex-col gap-1">
        <p className="text-section [overflow-wrap:anywhere]">{title}</p>
        <p className="text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}
