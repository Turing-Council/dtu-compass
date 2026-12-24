"use client";

import { type AnchorHTMLAttributes, createContext, type MouseEvent, type ReactNode, use, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dict, FindStrings, PartLabels } from "@/lib/i18n";
import type { Group, Speech } from "@/lib/search-filters";
import { readState, searchHref, type SearchState } from "@/lib/search-params";

/** What the server knows about the page, for its client parts. Plain data. */
export type PageData = {
  s: FindStrings;
  /** The words of the sort menu and of the menu on a card. */
  sorting: Dict["sorting"];
  menu: Dict["courseMenu"];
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
  /** Changes the search. `then` runs when the new courses are on the page. False without a connection: nothing changes. */
  change: (make: Change, options?: { scroll?: boolean; then?: () => void }) => boolean;
  /** The same for a change that has to ask the server first. The last one asked wins. */
  changeAfter: (ask: () => Promise<Change>) => void;
  /** The courses take longer than 0.3 seconds. */
  slow: boolean;
};

const Context = createContext<Live | null>(null);
export const useLive = () => use(Context)!;

const SLOW_MS = 300;

const loadToast = () => import("@/components/toast");
/** Says what went wrong, in the message at the bottom. */
export const sayProblem = (text: string) => void loadToast().then((m) => m.toast({ kind: "problem", text })).catch(() => {});

/**
 * The live part of /search (SRCH-01, SRCH-07). The address holds the whole search and the server draws it; a change
 * here goes to the address through the router, so nothing reloads and Back works. What was pressed shows at once.
 */
export function SearchLive({ children, ...data }: PageData & { children: ReactNode }) {
  const { state, parts, s } = data;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [view, show] = useOptimistic(state);
  const [slow, setSlow] = useState(false);
  // Two quick changes: the second builds on the first, before that one is on the page.
  const latest = useRef(state);
  const asked = useRef(0);
  const after = useRef<(() => void) | null>(null);

  // Fetched with the bar at the bottom, which has it too: without a connection it is too late.
  useEffect(() => void loadToast().catch(() => {}), []);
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
    // Without a connection the router would leave for the address, and the browser's error page would replace this one.
    const online = () => navigator.onLine || (sayProblem(s.offline), false);
    const go = (make: Change, { scroll = false, then }: { scroll?: boolean; then?: () => void } = {}) => {
      const next = readState(make(latest.current));
      const href = searchHref(next);
      if (href === searchHref(latest.current)) return;
      latest.current = next;
      after.current = then ?? null;
      start(() => {
        show(next);
        router.push(parts.base + href, { scroll });
      });
    };
    return {
      change(make, options) {
        if (!online()) return false;
        go(make, options);
        return true;
      },
      changeAfter(ask) {
        if (!online()) return;
        const id = ++asked.current;
        start(async () => {
          const make = await ask();
          if (id === asked.current && online()) go(make);
        });
      },
    };
  }, [parts.base, router, s.offline, show]);

  return <Context value={{ ...data, ...value, view, slow }}>{children}</Context>;
}

/** A link that changes the search on the page. Its address is real: it works without scripts and in a new tab. */
export function ChangeLink({ make, then, onPress, ...props }: { make: Change; then?: () => void; onPress?: () => void } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  const { view, change, parts } = useLive();
  const press = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (change(make, { then })) onPress?.();
  };
  return <a {...props} href={parts.base + searchHref(readState(make(view)))} onClick={press} />;
}
