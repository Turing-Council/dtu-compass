"use client";

import { ArrowUpDown, ChevronDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Banner } from "@/components/banner";
import { CompareTray } from "@/components/compare/compare-tray";
import { type PickStrings, type PlanCourse, PlanPick } from "@/components/compare/plan-pick";
import { usePlanCodes } from "@/components/compare/use-plan";
import { storedTray, useTray, writeTray } from "@/components/compare/use-tray";
import { EmptyState } from "@/components/empty-state";
import { PageHead } from "@/components/page-head";
import { useSaved } from "@/components/save-button";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast";
import { buttonVariants } from "@/components/ui/button-variants";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { addCompare, MAX_COMPARE, readTray } from "@/lib/compare";
import { countText, fill } from "@/lib/format";
import type { Dict, Locale, PartLabels } from "@/lib/i18n";
import { canKeep, parseSaved, putBackSavedHere, readSaved, setSavedHere } from "@/lib/saved";
import { canReverse, readSort, SAVED_SORTS, type SavedOrder, sortQuery, sortSaved } from "@/lib/saved-sort";
import { savedCards, type SavedCard } from "./actions";
import { Cards, type CardContext } from "./card-actions";

type Props = {
  s: Dict["savedPage"];
  pick: PickStrings;
  labels: CardContext["labels"];
  prefix: string;
  locale: Locale;
  tag: PartLabels["tag"];
};

/** "Find courses like these" starts from at most this many courses, the ones saved last. */
const LIKE = 20;
const GRID = "grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-5 xl:grid-cols-4";
const LINK_BUTTON = "hit-pad text-detail font-semibold text-link underline-offset-4 hover:underline";

const never = () => () => {};
/** False on the server and in the first render: the list is in the browser, so nothing is said about it before. */
const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);

export function SavedList({ s, pick, labels, prefix, locale, tag }: Props) {
  const inBrowser = useInBrowser();
  const saved = useSaved();
  const tray = useTray();
  const plan = usePlanCodes();
  const order = readSort(useSearchParams());
  const [cards, setCards] = useState<ReadonlyMap<string, SavedCard>>(new Map());
  const [unknown, setUnknown] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [said, setSaid] = useState("");
  const [picking, setPicking] = useState<PlanCourse | null>(null);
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
        if (!res) return;
        setCards((old) => new Map([...old, ...res.cards.map((c): [string, SavedCard] => [c.code, c])]));
        setUnknown((old) => new Set([...old, ...res.unknown]));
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
  // After a card left, the focus goes to the bookmark of the next one (the menu that was pressed gives it back first).
  useEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const timer = setTimeout(() => list.current?.querySelector<HTMLElement>(`[data-bookmark="${next}"] button`)?.focus(), 50);
    return () => clearTimeout(timer);
  }, [items]);

  const notSaved = () => toast({ kind: "problem", text: `${s.blocked}. ${s.blockedText}` });

  function remove(code: string) {
    const at = before.current.indexOf(code);
    const i = items.findIndex((c) => c.code === code);
    focusNext.current = (items[i + 1] ?? items[i - 1])?.code ?? null;
    // The bookmark has removed it already; the menu has not.
    if (parseSaved(readSaved(() => localStorage)).codes.includes(code) && !setSavedHere(code, false)) return notSaved();
    toast({ kind: "done", text: fill(s.removed, { code }), action: { label: s.undo, onClick: () => void (putBackSavedHere(code, Math.max(at, 0)) || notSaved()) } });
  }

  function compare(code: string) {
    const now = readTray(storedTray());
    if (now.includes(code)) {
      if (!writeTray(now.filter((c) => c !== code))) return notSaved();
      return setSaid(fill(s.tray.removed, { code }));
    }
    const { codes, full } = addCompare(now, code);
    if (full) return toast({ kind: "problem", text: s.tray.full });
    if (!writeTray(codes)) return notSaved();
    setSaid(fill(s.tray.added, { code, n: codes.length, max: MAX_COMPARE }));
  }

  const name = (o: SavedOrder) => s.sorts[o.sort][o.reversed ? 1 : 0];
  function sort(next: SavedOrder) {
    window.history.replaceState(null, "", window.location.pathname + sortQuery(next));
    const by = name(next);
    setSaid(fill(countText(count, s.sorted, tag), { order: by.charAt(0).toLocaleLowerCase(tag) + by.slice(1) }));
  }

  const context: CardContext = { s, labels, prefix, tray, plan, onRemoved: remove, onNotSaved: notSaved, onCompare: compare, onAddToPlan: setPicking };
  const browse = (
    <Link href={`${prefix}/search`} className={buttonVariants()}>
      {s.browse}
    </Link>
  );
  const like = `${prefix}/search?${saved.filter((c) => !unknown.has(c)).slice(0, LIKE).map((c) => `like=${c}`).join("&")}`;
  const findLike = (className: string) =>
    inBrowser &&
    count > 0 && (
      <Link prefetch={false} href={like} className={`${buttonVariants({ variant: "secondary" })} ${className}`}>
        <ThumbsUp aria-hidden strokeWidth={1.75} />
        {s.findLike}
      </Link>
    );
  const nothing = inBrowser && saved.length === 0;
  const showList = inBrowser && saved.length > 0;
  const loading = !inBrowser || (showList && items.length === 0 && !failed && count > 0);

  return (
    <Cards value={context}>
      <div className={`mx-auto flex w-full max-w-360 flex-col px-(--gutter) pt-4 pb-6 lg:pt-7 lg:pb-(--page-end) ${nothing || blocked ? "gap-8" : "gap-4 lg:gap-5"} ${tray.length ? "max-lg:pb-28 lg:pb-32" : ""}`}>
        <PageHead title={s.title} text={blocked && !showList ? undefined : s.intro} className="max-lg:gap-0">
          {findLike("max-lg:hidden")}
        </PageHead>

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
                  void load(missing);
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
              {inBrowser && (
                <div className="flex items-center gap-2">
                  <span className="text-detail text-muted-foreground max-lg:hidden">{s.sortBy}</span>
                  <SortMenu s={s} order={order} onSort={sort} />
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
            {findLike("h-(--control-lg) lg:hidden")}
            <p className="text-detail text-muted-foreground max-lg:hidden">{s.howTo}</p>
          </>
        )}

        <p aria-live="polite" className="sr-only">
          {said}
        </p>
      </div>
      {inBrowser && tray.length > 0 && (
        <CompareTray
          codes={tray}
          s={s.tray}
          prefix={prefix}
          tag={tag}
          onRemove={compare}
          onClear={() => void (writeTray([]) || notSaved())}
        />
      )}
      <PlanPick course={picking} onClose={() => setPicking(null)} s={pick} locale={locale} />
    </Cards>
  );
}

function SortMenu({ s, order, onSort }: { s: Dict["savedPage"]; order: SavedOrder; onSort: (order: SavedOrder) => void }) {
  const current = s.sorts[order.sort][order.reversed ? 1 : 0];
  return (
    <Menu
      title={s.sortBy}
      closeLabel={s.close}
      align="end"
      trigger={
        <button type="button" aria-label={`${s.sortBy}: ${current}`} className={`${buttonVariants({ variant: "secondary" })} max-lg:h-(--control-md) max-lg:px-3 max-lg:text-detail lg:font-medium lg:text-detail lg:px-3.5`}>
          <ArrowUpDown aria-hidden strokeWidth={1.75} className="size-4! lg:hidden" />
          {current}
          <ChevronDown aria-hidden strokeWidth={1.75} className="size-4! max-lg:hidden" />
        </button>
      }
    >
      {SAVED_SORTS.map((key) => {
        const on = key === order.sort;
        return <MenuItem key={key} label={on ? current : s.sorts[key][0]} detail={key === "best_value" ? s.bestValue : undefined} selected={on} onSelect={() => onSort({ sort: key, reversed: false })} />;
      })}
      {canReverse(order.sort) && (
        <>
          <MenuDivider />
          <MenuItem label={s.reverse} onSelect={() => onSort({ sort: order.sort, reversed: !order.reversed })} />
        </>
      )}
    </Menu>
  );
}
