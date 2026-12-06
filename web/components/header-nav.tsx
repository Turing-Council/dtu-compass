"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SearchIcon } from "lucide-react";

const unprefixed = (path: string) => path.replace(/^\/da(?=\/|$)/, "") || "/";

/**
 * Header nav with an underline under the current section (aria-current, so not colour alone). A client component
 * only because layouts persist across soft navigation, so the current path has to come from the router.
 * Phones: its own row under the mark and controls, scrolling sideways if it must. The padding cancelled by a
 * negative margin leaves room for the focus ring, which overflow would otherwise clip.
 */
export function HeaderNav({ label, items }: { label: string; items: { href: string; text: string }[] }) {
  const path = unprefixed(usePathname() || "/");
  return (
    <nav aria-label={label} className="order-last -m-1.5 flex basis-[calc(100%+0.75rem)] gap-4 p-1.5 max-sm:overflow-x-auto sm:order-none sm:basis-auto sm:gap-6">
      {items.map(({ href, text }) => {
        const base = unprefixed(href);
        const current = path === base || path.startsWith(`${base}/`);
        return (
          <a
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className="relative inline-flex min-h-8 shrink-0 items-center text-caption text-muted-foreground transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:scale-x-0 after:rounded-full after:bg-foreground after:transition-transform hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:after:scale-x-100"
          >
            {text}
          </a>
        );
      })}
    </nav>
  );
}

const SEARCH = 'main input[name="q"]';

/** Focuses the page's own course search (home hero, /search); false when the page has none. */
function focusSearch() {
  const q = document.querySelector<HTMLInputElement>(SEARCH);
  if (!q) return false;
  q.focus();
  q.select();
  return true;
}

/** Typing somewhere else (the assistant box, a form field): leave Ctrl/⌘+K to it (e.g. macOS Ctrl+K kills to line end). */
function typingElsewhere(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || t.matches("input, textarea, select")) && !t.matches(SEARCH);
}

const noSubscribe = () => () => {};
const keyHint = () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");

/**
 * "Command ⌘K" pill: ⌘K / Ctrl+K or a click focuses the page's search field, or opens /search when the page has
 * none. A plain link underneath, so it still goes to /search without JS. The key hint follows the platform; the
 * server renders none, so hydration matches.
 */
export function CommandPill({ href, text, label }: { href: string; text: string; label: string }) {
  const router = useRouter();
  const hint = useSyncExternalStore(noSubscribe, keyHint, () => null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || typingElsewhere(e.target)) return;
      e.preventDefault();
      if (!focusSearch()) router.push(href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [href, router]);
  return (
    <a
      href={href}
      aria-keyshortcuts="Meta+K Control+K"
      onClick={(e) => {
        if (focusSearch()) e.preventDefault();
      }}
      className="glass inline-flex size-9 shrink-0 items-center justify-center gap-2 rounded-full border border-border-strong text-caption text-muted-foreground transition-colors hover:bg-glass-hover hover:text-foreground lg:w-auto lg:pr-1.5 lg:pl-3"
    >
      <SearchIcon aria-hidden className="size-4 shrink-0" />
      <span className="hidden lg:inline">{text}</span>
      {hint && (
        <kbd aria-hidden className="hidden rounded-full border px-2 py-0.5 font-mono text-label lg:inline">
          {hint}
        </kbd>
      )}
      <span className="sr-only">{label}</span>
    </a>
  );
}
