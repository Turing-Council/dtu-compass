"use client";

import { usePathname, useSearchParams } from "next/navigation";

/**
 * Language switch: a plain link to the same page in the other language (`/da` prefix or none), so it works
 * without JS and is a full page load (the <html lang> is set by the server). It's a client component only
 * because layouts persist across soft navigation, so the current path has to come from the router. A click
 * remembers the choice in localStorage; the head script in theme-script.ts applies it on later visits.
 * Kept free of i18n.ts imports so the dictionaries stay out of the client bundle.
 */
export function LocaleSwitch({ to, text, label }: { to: "en" | "da"; text: string; label: string }) {
  const path = (usePathname() || "/").replace(/^\/da(?=\/|$)/, "") || "/";
  const search = useSearchParams().toString();
  const href = (to === "da" ? (path === "/" ? "/da" : `/da${path}`) : path) + (search ? `?${search}` : "");
  return (
    <a
      href={href}
      lang={to}
      hrefLang={to}
      aria-label={label}
      onClick={() => {
        try {
          localStorage.setItem("locale", to);
        } catch {
          // Storage blocked: the switch still works, it just isn't remembered.
        }
      }}
      className="hit-pad -m-1 rounded-md p-1 text-caption underline-offset-4 hover:underline"
    >
      {text}
    </a>
  );
}
