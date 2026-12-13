"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { MenuIcon, SearchIcon, XIcon } from "lucide-react";
import type { PaletteStrings } from "./command-palette";

const unprefixed = (path: string) => path.replace(/^\/da(?=\/|$)/, "") || "/";

/**
 * Header nav with an underline under the current section (aria-current, so not colour alone). A client component
 * only because layouts persist across soft navigation, so the current path has to come from the router.
 * Below lg: a column in the HeaderMenu panel. The padding cancelled by a negative margin leaves room for the focus ring.
 */
export function HeaderNav({ label, items }: { label: string; items: { href: string; text: string }[] }) {
  const path = unprefixed(usePathname() || "/");
  return (
    <nav aria-label={label} className="-m-1.5 flex gap-6 p-1.5 max-lg:flex-col max-lg:gap-1">
      {items.map(({ href, text }) => {
        const base = unprefixed(href);
        const current = path === base || path.startsWith(`${base}/`);
        return (
          <a
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className="relative inline-flex min-h-8 shrink-0 max-lg:min-h-11 max-lg:self-start items-center text-caption text-muted-foreground transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:scale-x-0 after:rounded-full after:bg-foreground after:transition-transform hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:after:scale-x-100"
          >
            {text}
          </a>
        );
      })}
    </nav>
  );
}

/**
 * Below lg (phones, tablets, 200 % zoom): `menu` (the nav, language and theme) folds behind a burger button placed after `controls`, and
 * opens as a panel under the header; Escape, a click outside or a soft navigation closes it. From lg up the button
 * is gone and the panel is `display: contents`, so its children sit in the header row as before.
 */
export function HeaderMenu({ label, menu, controls }: { label: string; menu: ReactNode; controls: ReactNode }) {
  const path = usePathname();
  // The path it was opened on: navigating elsewhere closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const setOpen = (v: boolean) => setOpenOn(v ? path : null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  return (
    <>
      <div
        ref={panel}
        id="site-menu"
        className={`lg:contents ${open ? "absolute inset-x-0 top-full z-40 flex flex-col gap-3 border-b bg-background px-4 pt-3 pb-4 shadow-lg sm:px-6" : "max-lg:hidden"}`}
      >
        {menu}
      </div>
      <div className="ml-auto flex items-center gap-2.5 whitespace-nowrap sm:gap-4 lg:-ml-4">
        {controls}
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls="site-menu"
          aria-label={label}
          onClick={() => setOpen(!open)}
          className="-mr-2 inline-flex size-10 items-center justify-center rounded-md transition-colors hover:bg-accent lg:hidden [&_svg]:size-5"
        >
          {open ? <XIcon aria-hidden /> : <MenuIcon aria-hidden />}
        </button>
      </div>
    </>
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
  return hint && <kbd aria-hidden className={className}>{hint}</kbd>;
}

// Its own chunk, fetched the first time the palette opens, so no route's first-load JS grows (PERF-03).
const Palette = dynamic(() => import("./command-palette"), { ssr: false });

/**
 * "Command ⌘K" pill: ⌘K / Ctrl+K or a click opens the search palette, a modal over the page. A plain link
 * underneath, so without JS it still goes to /search.
 */
export function CommandPill({ href, text, label, palette }: { href: string; text: string; label: string; palette: PaletteStrings }) {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || typingElsewhere(e.target)) return;
      e.preventDefault();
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
        onClick={(e) => {
          e.preventDefault();
          setLoaded(true);
          setOpen(true);
        }}
        className="glass inline-flex size-9 shrink-0 items-center justify-center gap-2 rounded-full border border-border-strong text-caption text-muted-foreground transition-colors hover:bg-glass-hover hover:text-foreground lg:w-auto lg:pr-1.5 lg:pl-3"
      >
        <SearchIcon aria-hidden className="size-4 shrink-0" />
        <span className="hidden lg:inline">{text}</span>
        <KeyHint className="hidden rounded-full border px-2 py-0.5 font-mono text-label lg:inline" />
        <span className="sr-only">{label}</span>
      </a>
      {loaded && <Palette open={open} onOpenChange={setOpen} action={href} s={palette} />}
    </>
  );
}
