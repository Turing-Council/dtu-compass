"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Banner } from "@/components/banner";
import { ListEnd } from "@/components/list-end";
import { Skeleton } from "@/components/skeleton";
import { countText, fill } from "@/lib/format";
import { searchHref } from "@/lib/search-params";
import { moreCourses, unlockedCourses } from "./actions";
import { Announce, BAR_ACTION, HiddenBar, NoteBar } from "./head";
import { useLive } from "./live";

/** The compare bar and the messages: after the page, in their own chunk. When it does not come, only they are missing. */
export const BottomIsland = dynamic(() => import("./compare-bar").then((m) => m.BottomBars).catch(() => () => null), { ssr: false });

/** Cards in one, two or three columns, by the room there is. `CARDS_WIDE` has four across a whole page. */
export const CARDS = "grid gap-3 lg:gap-5 @min-[37.5rem]/list:grid-cols-2 @min-[58.75rem]/list:grid-cols-3";

/** The courses, or their shapes while new ones take longer than 0.3 seconds. The page keeps its place either way. */
export function Results({ children }: { children: ReactNode }) {
  const { slow } = useLive();
  return (
    <section id="results" aria-labelledby="list-title" aria-busy={slow} className="@container/list min-w-0 flex-1 max-lg:w-full">
      {slow ? (
        <div className={CARDS}>
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} of="course-card" className={`animate-none! ${i > 3 ? "max-lg:hidden" : ""}`} />
          ))}
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** The courses added under a list: their cards, and where to go on. */
type More = { parts: { cards: ReactNode; count: number }[]; cursor: string | null };
/**
 * What "Show more" added, for each page of the browser's history: after a course and Back the list is as long as it was,
 * and the browser finds the place again. In memory only: a reload starts with the first courses.
 */
const added = new Map<string, More>();
const KEPT_LISTS = 10;
/** This page of the history and its address: while a new address is drawn, the history still stands at the old page. A browser without `navigation` has the address alone. */
const placeOf = (href: string) => `${(window as { navigation?: { currentEntry?: { key: string } | null } }).navigation?.currentEntry?.key ?? ""} ${href}`;

/**
 * The cards and the end of the list. "Show 24 more" puts the next ones below and moves the focus to the first of them;
 * before and without scripts it is a link to the next page.
 */
export function CourseList({ children, count, next }: { children: ReactNode; count: number; next: string | null }) {
  const { state, total, parts } = useLive();
  const here = searchHref(state, { cursor: state.cursor ?? [] });
  // Empty after a load of the whole page, so the first drawing is the server's.
  const [{ parts: more, cursor }, setMore] = useState<More>(() => (typeof window !== "undefined" && added.get(placeOf(here))) || { parts: [], cursor: next });
  const [status, setStatus] = useState<"ready" | "loading" | "problem">("ready");
  const list = useRef<HTMLUListElement>(null);
  const focus = useRef<number | null>(null);
  useEffect(() => {
    if (focus.current === null) return;
    list.current?.querySelectorAll<HTMLElement>("[data-card-link]")[focus.current]?.focus({ preventScroll: true });
    focus.current = null;
  }, [more]);
  const basket = !!state.like;
  const shown = count + more.reduce((n, m) => n + m.count, 0);
  const load = async () => {
    setStatus("loading");
    const place = placeOf(here);
    const page = await moreCourses(searchHref(state), cursor).catch(() => null);
    if (!page) return setStatus("problem");
    focus.current = shown;
    const longer = { parts: [...more, page], cursor: page.next };
    added.delete(place);
    added.set(place, longer); // the newest is last
    if (added.size > KEPT_LISTS) added.delete(added.keys().next().value!);
    setMore(longer);
    setStatus("ready");
  };
  return (
    <>
      <ul ref={list} className={CARDS}>
        {children}
        {more.map((m) => m.cards)}
      </ul>
      <div className="flex flex-col gap-6 pt-3 lg:pt-6">
        {basket && <HiddenBar />}
        <ListEnd
          shown={shown}
          total={total}
          step={24}
          state={status}
          closest={basket}
          atOnce={more.length === 0}
          later={!!state.cursor}
          href={cursor ? parts.base + searchHref(state, { cursor: [cursor] }) : undefined}
          onMore={cursor ? load : undefined}
          labels={parts}
        />
      </div>
    </>
  );
}

/** How many other courses the ones on the list open the door to, and which (REC-08). They are asked for when "Show them" is pressed. */
export function Unlocked({ courses }: { courses: { code: string; via: string[] }[] }) {
  const { s, state, parts } = useLive();
  const [rows, setRows] = useState<ReactNode>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"ready" | "loading" | "problem">("ready");
  if (courses.length === 0) return null;
  const press = async () => {
    if (open || rows) return setOpen(!open);
    setStatus("loading");
    const got = await unlockedCourses(courses).catch(() => null);
    setStatus(got ? "ready" : "problem");
    setRows(got);
    setOpen(!!got);
  };
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <NoteBar
        action={
          <button type="button" data-js="" aria-expanded={open} disabled={status === "loading"} onClick={press} className={BAR_ACTION}>
            {status === "loading" ? parts.loading : open ? s.hideThem : s.showThem}
          </button>
        }
      >
        {countText(courses.length, state.like?.length === 1 ? s.prereqsOne : s.prereqs, parts.tag)}
        <span role="status" className="block font-normal empty:hidden">
          {status === "problem" ? s.showProblem : null}
        </span>
      </NoteBar>
      {open && <ul className="flex flex-col max-lg:gap-1.5 lg:rounded-xl lg:border lg:bg-card lg:py-2 lg:[&>li]:border-0!">{rows}</ul>}
    </div>
  );
}

/** A filter in the address that does not exist is left out; the address is put right, and the student is told until the next search. */
export function BadFilter({ n }: { n: number }) {
  const { s, state, parts } = useLive();
  const [open, setOpen] = useState(true);
  const { title, one, many } = s.badFilter;
  const href = parts.base + searchHref(state);
  useEffect(() => {
    if (n > 0) history.replaceState(null, "", href);
  }, [n, href]);
  const text = countText(n, title, parts.tag);
  return (
    <>
      <Announce first={n > 0 && open ? text : undefined} />
      {n > 0 && open && (
        <Banner tone="warning" title={text} onClose={() => setOpen(false)} closeLabel={s.closeMessage}>
          {n === 1 ? one : many}
        </Banner>
      )}
    </>
  );
}

/** Codes from the address that the list can't use. */
export function LeftOut({ codes }: { codes: { code: string; unknown: boolean }[] }) {
  const { s } = useLive();
  const [closed, setClosed] = useState<string[]>([]);
  return codes
    .filter((c) => !closed.includes(c.code))
    .map(({ code, unknown }) => <Banner key={code} title={fill(unknown ? s.leftOut : s.leftOutNoText, { code })} onClose={() => setClosed([...closed, code])} closeLabel={s.closeMessage} />);
}
