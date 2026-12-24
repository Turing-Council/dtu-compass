"use client";

import { ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, type ReactNode, startTransition, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Banner } from "@/components/banner";
import { CompareBarIsland } from "@/components/compare-bar-island";
import type { CourseMenuStrings } from "@/components/course-menu-strings";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/skeleton";
import { SortMenu } from "@/components/sort-menu";
import { toast } from "@/components/toast";
import { buttonVariants } from "@/components/ui/button-variants";
import { useCompared } from "@/components/use-compared";
import { useSaved } from "@/components/use-saved";
import { countText, fill } from "@/lib/format";
import { sortName } from "@/lib/search-filters";
import type { Dict, Locale, PartLabels } from "@/lib/i18n";
import { canKeep, parseSaved, putBackSavedHere, readSaved, setSavedHere } from "@/lib/saved";
import { readSort, type SavedOrder, type SavedSort, sortQuery, sortSaved } from "@/lib/saved-sort";
import { savedCards, type SavedCard } from "./actions";
import { Cards, type CardContext } from "./card-actions";

type Props = {
  s: Dict["savedPage"];
  /** The sort menu's words, with "Last saved" among the names. */
  sorting: Dict["sorting"];
  bar: Dict["compareBar"];
  menu: CourseMenuStrings;
  labels: CardContext["labels"];
  prefix: string;
  locale: Locale;
  tag: PartLabels["tag"];
  /** The page's title, drawn on the server: with the sentence under it, and without (nothing can be kept). */
  head: { full: ReactNode; bare: ReactNode };
};

/** "Find courses like these" starts from at most this many courses, the ones saved last. */
const LIKE = 20;
const GRID = "grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-5 xl:grid-cols-4";
const LINK_BUTTON = "hit-pad text-detail font-semibold text-link underline-offset-4 hover:underline";

const never = () => () => {};
/** False on the server and in the first render: the list is in the browser, so nothing is said about it before. */
const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);

export function SavedList({ s, sorting, bar, menu, labels, prefix, locale, tag, head }: Props) {
  const inBrowser = useInBrowser();
  const saved = useSaved();
  const tray = useCompared();
  const order = readSort(useSearchParams());
  const [cards, setCards] = useState<ReadonlyMap<string, SavedCard>>(new Map());
  const [unknown, setUnknown] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [said, setSaid] = useState("");
  const page = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(saved);
  const focusNext = useRef<string | null>(null);

  const test = () => setBlocked(!canKeep(() => localStorage));
  useEffect(test, []); // eslint-disable-line react-hooks/set-state-in-effect -- only the browser can tell

  const missing = saved.filter((c) => !cards.has(c) && !unknown.has(c)).join();
  const load = (codes: string) =>
    savedCards(codes.split(","))
      .catch(() => null)
      .then((res) => {
        setFailed(!res);
        if (!res) return false;
        // A transition: a card can need code that is still on its way, and without one the whole page would hide until it
        // is there, the title with the focus on it too.
        startTransition(() => {
          setCards((old) => new Map([...old, ...res.cards.map((c): [string, SavedCard] => [c.code, c])]));
          setUnknown((old) => new Set([...old, ...res.unknown]));
        });
        return true;
      });
  useEffect(() => {
    if (missing) void load(missing);
  }, [missing]);

  const items = useMemo(() => sortSaved(saved.flatMap((c) => cards.get(c) ?? []), order, locale), [saved, cards, order.sort, order.reversed, locale]); // eslint-disable-line react-hooks/exhaustive-deps -- `order` is its two parts
  const gone = saved.filter((c) => unknown.has(c));
  const count = saved.length - gone.length;

  // What was saved before the press that is being handled: Undo puts a course back where it was.
  useEffect(() => {
    before.current = saved;
  }, [saved]);
  const toTitle = () => page.current?.querySelector("h1")?.focus();
  // After a card left, the focus goes to the bookmark of the next one, or to the page's title when it was the last (the
  // menu that was pressed gives it back first). The same for a card that Undo brought back.
  useEffect(() => {
    const next = focusNext.current;
    if (next === null) return;
    focusNext.current = null;
    const timer = setTimeout(() => (next ? list.current?.querySelector<HTMLElement>(`[data-bookmark="${next}"] button`)?.focus() : toTitle()), 50);
    return () => clearTimeout(timer);
  }, [items]);

  const notSaved = () => toast({ kind: "problem", text: `${s.blocked}. ${s.blockedText}` });

  function remove(code: string) {
    const at = before.current.indexOf(code);
    const i = items.findIndex((c) => c.code === code);
    focusNext.current = (items[i + 1] ?? items[i - 1])?.code ?? "";
    // The bookmark has removed it already; the menu has not.
    if (parseSaved(readSaved(() => localStorage)).codes.includes(code) && !setSavedHere(code, false)) return notSaved();
    const undo = () => {
      if (!putBackSavedHere(code, Math.max(at, 0))) return notSaved();
      focusNext.current = code;
    };
    toast({ kind: "done", text: fill(s.removed, { code }), action: { label: s.undo, onClick: undo } });
  }

  function sort(next: SavedOrder) {
    window.history.replaceState(null, "", window.location.pathname + sortQuery(next));
    const by = sortName(next.sort, next.reversed, sorting.names);
    setSaid(fill(countText(count, s.sorted, tag), { order: by.charAt(0).toLocaleLowerCase(tag) + by.slice(1) }));
  }

  const context: CardContext = { s, menu, labels, prefix, tag, tray, onRemoved: remove, onNotSaved: notSaved };
  const browse = (
    <Link href={`${prefix}/search`} className={buttonVariants()}>
      {s.browse}
    </Link>
  );
  const nothing = inBrowser && saved.length === 0;
  const showList = inBrowser && saved.length > 0;
  const loading = !inBrowser || (showList && items.length === 0 && !failed && count > 0);
  // No card could be loaded: nothing to sort, and no menu to point at.
  const bare = failed && items.length === 0;

  return (
    <Cards value={context}>
      <div ref={page} className={`mx-auto flex w-full max-w-360 flex-col px-(--gutter) pt-4 pb-6 lg:pt-7 lg:pb-(--page-end) ${nothing || blocked ? "gap-8" : "gap-4 lg:gap-5"}`}>
        {blocked && !showList ? head.bare : head.full}

        {blocked && (
          <Banner
            tone="problem"
            role="alert"
            title={s.blocked}
            action={
              <button type="button" onClick={test} className={LINK_BUTTON}>
                {s.tryAgain}
              </button>
            }
          >
            {s.blockedText}
          </Banner>
        )}
        {blocked && !showList && (
          <EmptyState title={s.lookAround} actions={browse}>
            {s.lookAroundText}
          </EmptyState>
        )}
        {!blocked && nothing && (
          <EmptyState title={s.nothing} actions={browse}>
            {s.nothingText}
          </EmptyState>
        )}

        {gone.length > 0 && (
          <Banner
            tone="warning"
            role="status"
            title={gone.length === 1 ? fill(s.unknown, { code: gone[0] }) : fill(s.unknownMany, { codes: gone.slice(0, -1).join(", "), last: gone[gone.length - 1] })}
            action={
              <button type="button" onClick={() => gone.forEach((c) => setSavedHere(c, false) || notSaved())} className={LINK_BUTTON}>
                {s.unknownRemove}
              </button>
            }
          >
            {s.unknownText}
          </Banner>
        )}
        {showList && failed && missing !== "" && (
          <Banner
            tone="problem"
            role="alert"
            title={s.failed}
            action={
              <button
                type="button"
                onClick={() => {
                  setFailed(false);
                  // The button is gone with the message: the title takes the focus when the cards are here.
                  void load(missing).then((ok) => ok && toTitle());
                }}
                className={LINK_BUTTON}
              >
                {s.tryAgain}
              </button>
            }
          >
            {s.failedText}
          </Banner>
        )}

        {((showList && count > 0) || !inBrowser) && (
          <>
            <div className="flex min-h-11 items-center justify-between gap-3 lg:min-h-10">
              <h2 className="font-heading text-card-title lg:text-section">{inBrowser ? countText(count, s.count, tag) : ""}</h2>
              {inBrowser && !bare && (
                <div className="flex items-center gap-2">
                  <span className="text-detail text-muted-foreground max-lg:hidden">{sorting.by}</span>
                  <SortMenu
                    s={sorting}
                    closeLabel={s.close}
                    base={prefix}
                    own="saved"
                    sort={order.sort}
                    reversed={order.reversed}
                    // "Best match" is offered only for words, and this list has none.
                    onPick={(key, reversed) => sort({ sort: key as SavedSort, reversed })}
                  />
                </div>
              )}
            </div>
            {loading ? (
              <div aria-busy="true" className={GRID}>
                <p role="status" className="sr-only">
                  {s.loading}
                </p>
                {Array.from({ length: inBrowser ? Math.min(count, 8) : 4 }, (_, i) => (
                  <Skeleton key={i} of="course-card" />
                ))}
              </div>
            ) : (
              <ul ref={list} className={GRID}>
                {items.map((c) => (
                  <Fragment key={c.code}>{c.card}</Fragment>
                ))}
              </ul>
            )}
            <FindLike text={s.findLike} prefix={prefix} className="h-(--control-lg) lg:hidden" />
            {!bare && <p className="text-detail text-muted-foreground max-lg:hidden">{s.howTo}</p>}
          </>
        )}

        <p aria-live="polite" className="sr-only">
          {said}
        </p>
      </div>
      <CompareBarIsland s={bar} prefix={prefix} tag={tag} />
    </Cards>
  );
}

/** "Find courses like these", from the courses saved last. Nothing without any. */
export function FindLike({ text, prefix, className }: { text: string; prefix: string; className: string }) {
  const codes = useSaved().slice(0, LIKE);
  if (codes.length === 0) return null;
  return (
    <Link prefetch={false} href={`${prefix}/search?${codes.map((c) => `like=${c}`).join("&")}`} className={`${buttonVariants({ variant: "secondary" })} ${className}`}>
      <ThumbsUp aria-hidden strokeWidth={1.75} />
      {text}
    </Link>
  );
}
