"use client";

import { type AnchorHTMLAttributes, createContext, type MouseEvent, type ReactNode, use, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CourseMenuStrings } from "@/components/course-menu-strings";
import type { Dict, FindStrings, PartLabels } from "@/lib/i18n";
import type { Group, Speech } from "@/lib/search-filters";
import { readState, searchHref, type SearchState } from "@/lib/search-params";

/** What the server knows about the page, for its client parts. Plain data. */
export type PageData = {
  s: FindStrings;
  /** The words of the sort menu and of the menu on a card. */
  sorting: Dict["sorting"];
  menu: CourseMenuStrings;
  parts: PartLabels;
  /** The search the page shows, as the address says it. */
  state: SearchState;
  /** The choices of the filter column. */
  groups: Group[];
  speech: Speech;
  /** Times of the week with teaching: three times, five days. */
  times: boolean[][];
  /** How many courses the search found. */
  total: number;
  /** The title over the list; it is also said when the list changes. */
  heading: string;
};

type Change = (state: SearchState) => SearchState;
type Live = PageData & {
  /** The search the student wants: `state`, or already the next one while its courses load. */
  view: SearchState;
  /** Changes the search. `then` runs when the new courses are on the page. */
  change: (make: Change, options?: { scroll?: boolean; then?: () => void }) => void;
  /** The same for a change that has to ask the server first. The last one asked wins. */
  changeAfter: (ask: () => Promise<Change>) => void;
  /** The courses take longer than 0.3 seconds. */
  slow: boolean;
};

const Context = createContext<Live | null>(null);
export const useLive = () => use(Context)!;

const SLOW_MS = 300;

/**
 * The live part of /search (SRCH-01, SRCH-07). The address holds the whole search and the server draws it; a change
 * here goes to the address through the router, so nothing reloads and Back works. What was pressed shows at once.
 */
export function SearchLive({ children, ...data }: PageData & { children: ReactNode }) {
  const { state, parts } = data;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [view, show] = useOptimistic(state);
  const [slow, setSlow] = useState(false);
  // Two quick changes: the second builds on the first, before that one is on the page.
  const latest = useRef(state);
  const asked = useRef(0);
  const after = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (pending) return;
    latest.current = state;
    after.current?.();
    after.current = null;
  }, [state, pending]);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [pending]);

  const value = useMemo((): Omit<Live, keyof PageData | "view" | "slow"> => {
    const go = (make: Change, scroll = false) => {
      const next = readState(make(latest.current));
      const href = searchHref(next);
      if (href === searchHref(latest.current)) return;
      latest.current = next;
      start(() => {
        show(next);
        router.push(parts.base + href, { scroll });
      });
    };
    return {
      change(make, options) {
        after.current = options?.then ?? null;
        go(make, options?.scroll);
      },
      changeAfter(ask) {
        const id = ++asked.current;
        start(async () => {
          const make = await ask();
          if (id === asked.current) go(make);
        });
      },
    };
  }, [parts.base, router, show]);

  return <Context value={{ ...data, ...value, view, slow }}>{children}</Context>;
}

/** A link that changes the search on the page. Its address is real: it works without scripts and in a new tab. */
export function ChangeLink({ make, then, onPress, ...props }: { make: Change; then?: () => void; onPress?: () => void } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  const { view, change, parts } = useLive();
  const press = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onPress?.();
    change(make, { then });
  };
  return <a {...props} href={parts.base + searchHref(readState(make(view)))} onClick={press} />;
}
