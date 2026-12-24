"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { inLocale } from "@/lib/nav";

/** Remembers the chosen language in this browser; the head script in theme-script.ts applies it on later visits. */
export function rememberLocale(to: "en" | "da") {
  try {
    localStorage.setItem("locale", to);
  } catch {
    // Storage blocked: the switch still works, it just isn't remembered.
  }
}

/**
 * Language switch in the header from 1024 px (below, it is in the menu): a plain link to the same page in the other
 * language (`/da` prefix or none), so it works without JS and is a full page load (the <html lang> is set by the server).
 * A client component only because layouts persist across soft navigation, so the current path has to come from the router.
 * Kept free of i18n.ts imports so the dictionaries stay out of the client bundle.
 */
export function LocaleSwitch({ to, text, label }: { to: "en" | "da"; text: string; label: string }) {
  const path = usePathname() || "/";
  const search = useSearchParams().toString();
  return (
    <a
      href={inLocale(path, search, to)}
      lang={to}
      hrefLang={to}
      // The name starts with what is seen (WCAG 2.5.3).
      aria-label={`${text}, ${label}`}
      onClick={(e) => {
        e.currentTarget.hash = location.hash; // the same part of the page; the server never sees it
        rememberLocale(to);
      }}
      className="tactile hidden h-10 shrink-0 items-center rounded-md px-2 text-detail font-semibold hover:bg-muted lg:inline-flex"
    >
      {text}
    </a>
  );
}
