"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeftIcon, BookmarkIcon, SearchIcon } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { savedCount, subscribeSaved } from "@/lib/saved-count";
import { backOf, ownSearch, type Section, SECTION_PATH, sectionOf } from "@/lib/nav";
import type { PaletteOrigin, SearchStrings } from "./command-palette";

// Client components only because layouts persist across soft navigation, so the current path has to come from the router.
const usePath = () => usePathname() || "/";

/**
 * The header's links from 1024 px, with a line under the section you are in (aria-current, so not colour alone).
 * `prefix`: "/da" on the Danish site.
 */
export function HeaderNav({ label, items, prefix }: { label: string; items: { section: Section; text: string }[]; prefix: string }) {
  const here = sectionOf(usePath());
  return (
    <nav aria-label={label} className="ml-8 hidden gap-7 lg:flex">
      {items.map(({ section, text }) => (
        <a
          key={section}
          href={prefix + SECTION_PATH[section]}
          aria-current={section === here ? "page" : undefined}
          className="relative inline-flex h-(--header-height) shrink-0 items-center font-medium text-muted-foreground transition-colors outline-offset-[-0.75rem] hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
        >
          {text}
          {/* A real element, not ::after, so the current one can carry the view-transition name: the line glides
              to the new section across the (hard) navigation (docs/design/view-transitions.md). */}
          {section === here && <span aria-hidden className="vt-nav-current absolute inset-x-0 bottom-0 h-[3px] bg-primary" />}
        </a>
      ))}
    </nav>
  );
}

/** Start of the header: the logo. Below 1024 px a page one step down (a course, the plan import) shows a way back instead. */
export function HeaderStart({ children, prefix, back, names }: { children: ReactNode; prefix: string; back: string; names: { courses: string; plan: string } }) {
  const up = backOf(usePath());
  return (
    <>
      {up && (
        <a href={prefix + SECTION_PATH[up]} className="-ml-1 inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-md pr-2 text-button text-link lg:hidden">
          <ArrowLeftIcon aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
          <span className="sr-only">{back} </span>
          <span className="truncate">{names[up]}</span>
        </a>
      )}
      <div className={up ? "max-lg:hidden" : "contents"}>{children}</div>
    </>
  );
}

/** Saved courses with their number, from 1024 px (below, the tab bar has the link). The number is this browser's, so it comes after hydration. */
export function SavedLink({ prefix, text, units }: { prefix: string; text: string; units: readonly [string, string] }) {
  const n = useSyncExternalStore(subscribeSaved, savedCount, () => 0);
  const here = sectionOf(usePath()) === "saved";
  return (
    <a
      href={prefix + SECTION_PATH.saved}
      aria-current={here ? "page" : undefined}
      className="tactile hidden h-10 shrink-0 items-center gap-1.5 rounded-md px-2 text-detail font-semibold hover:bg-muted aria-[current=page]:bg-muted lg:inline-flex"
    >
      <BookmarkIcon aria-hidden strokeWidth={1.75} className={`size-5 ${here ? "fill-current" : ""}`} />
      {text}
      {n > 0 && (
        <span className="font-medium text-muted-foreground tabular-nums">
          {n}
          <span className="sr-only"> {units[n === 1 ? 0 : 1]}</span>
        </span>
      )}
    </a>
  );
}

const SEARCH = 'main input[name="q"]';

/** Typing somewhere else (the assistant box, a text field; not checkboxes or buttons): leave Ctrl/⌘+K to it (e.g. macOS Ctrl+K kills to line end). */
function typingElsewhere(t: EventTarget | null) {
  const typing = "textarea, select, input:not([type]), input:is([type=text], [type=search], [type=email], [type=url], [type=tel], [type=password], [type=number])";
  return t instanceof HTMLElement && (t.isContentEditable || t.matches(typing)) && !t.matches(SEARCH);
}

const noSubscribe = () => () => {};
const keyHint = () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");

/** The platform's shortcut as a keycap (⌘K or Ctrl K). Renders nothing on the server, so hydration matches. */
export function KeyHint({ className }: { className?: string }) {
  const hint = useSyncExternalStore(noSubscribe, keyHint, () => null);
  return hint && <Kbd aria-hidden className={className}>{hint}</Kbd>;
}

// Its own chunk, fetched when the pointer reaches the pill (or it gets focus) or else on first open, so no route's
// first-load JS grows (PERF-03) and the first click doesn't wait for it (Doherty, T10).
const Palette = dynamic(() => import("./command-palette"), { ssr: false });
const prefetch = () => void import("./command-palette").catch(() => {});

/**
 * Search in the header: from 1024 px it looks like a field below it is an icon; neither on
 * the home page and the results, which have a field of their own. ⌘K / Ctrl+K, on every page, or a click opens the search window over the page. A plain link
 * underneath, so without JS it still goes to /search. Opened with the pointer the window grows out of the field; opened
 * from the keyboard (the shortcut, or Enter) it appears at once (DESIGN.md: frequent, keyboard).
 */
export function SearchButton({ href, text, prefix, s }: { href: string; text: string; prefix: string; s: SearchStrings }) {
  const own = ownSearch(usePath());
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<PaletteOrigin>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || typingElsewhere(e.target)) return;
      e.preventDefault();
      setOrigin(null);
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <a
        href={href}
        aria-keyshortcuts="Meta+K Control+K"
        aria-haspopup="dialog"
        onPointerEnter={prefetch}
        onFocus={prefetch}
        onClick={(e) => {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          // detail 0: Enter on the focused pill.
          setOrigin(e.detail > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null);
          setLoaded(true);
          setOpen(true);
        }}
        className={`tactile inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted lg:h-10 lg:w-75 lg:min-w-0 lg:shrink lg:justify-start lg:gap-2 lg:border lg:border-input lg:bg-field lg:pr-2 lg:pl-3 lg:text-detail lg:text-muted-foreground ${own ? "hidden!" : ""}`}
      >
        <SearchIcon aria-hidden strokeWidth={1.75} className="size-6 shrink-0 lg:size-4" />
        <span className="max-lg:sr-only lg:min-w-0 lg:flex-1 lg:truncate">{text}</span>
        <KeyHint />
      </a>
      {loaded && <Palette open={open} onOpenChange={setOpen} origin={origin} prefix={prefix} s={s} />}
    </>
  );
}
