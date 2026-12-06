"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { SearchIcon } from "lucide-react";

const unprefixed = (path: string) => path.replace(/^\/da(?=\/|$)/, "") || "/";

/**
 * Header nav with an underline under the current section (aria-current, so not colour alone). A client component
 * only because layouts persist across soft navigation, so the current path has to come from the router.
 * Phones: its own row under the mark and controls.
 */
export function HeaderNav({ label, items }: { label: string; items: { href: string; text: string }[] }) {
  const path = unprefixed(usePathname() || "/");
  return (
    <nav aria-label={label} className="order-last flex basis-full gap-4 overflow-x-auto sm:order-none sm:basis-auto sm:gap-6">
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

/** Focuses the page's own course search (home hero, /search); false when the page has none. */
function focusSearch() {
  const q = document.querySelector<HTMLInputElement>('main input[name="q"]');
  if (!q) return false;
  q.focus();
  q.select();
  return true;
}

/**
 * "Command ⌘K" pill: ⌘K / Ctrl+K or a click focuses the page's search field, or opens /search when the page has
 * none. A plain link underneath, so it still goes to /search without JS.
 */
export function CommandPill({ href, text, label }: { href: string; text: string; label: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (!focusSearch()) location.assign(href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [href]);
  return (
    <a
      href={href}
      aria-keyshortcuts="Meta+K Control+K"
      onClick={(e) => {
        if (focusSearch()) e.preventDefault();
      }}
      className="glass inline-flex size-9 shrink-0 items-center justify-center gap-2 rounded-full border border-border-strong text-caption text-muted-foreground transition-colors hover:border-border-hover hover:bg-glass-hover hover:text-foreground lg:w-auto lg:pr-1.5 lg:pl-3"
    >
      <SearchIcon aria-hidden className="size-4 shrink-0" />
      <span className="hidden lg:inline">{text}</span>
      <kbd aria-hidden className="hidden rounded-full border px-2 py-0.5 font-mono text-label lg:inline">
        ⌘K
      </kbd>
      <span className="sr-only">{label}</span>
    </a>
  );
}
