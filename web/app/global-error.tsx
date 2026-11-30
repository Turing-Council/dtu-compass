"use client";

import { useEffect, useSyncExternalStore } from "react";
import "./globals.css";
import { reportError } from "@/lib/report-error";

// Replaces the root layout when it throws, so it brings its own document. It is part of every route's first-load JS
// (PERF-03), so the text is minimal and not <Unavailable>; no inline script or style (CSP, ADR-002).
const TEXT = {
  en: { h1: "The course catalogue is not available right now", retry: "Try again" },
  da: { h1: "Kursuskataloget er ikke tilgængeligt lige nu", retry: "Prøv igen" },
};

const noop = () => () => {};

export default function GlobalError({ error }: { error: unknown }) {
  useEffect(() => reportError(error), [error]);
  // The URL prefix is the language (lib/i18n-server.ts); the server render has no window and is English.
  const lang = useSyncExternalStore(noop, () => (/^\/da(\/|$)/.test(location.pathname) ? "da" : "en"), () => "en" as const);
  const t = TEXT[lang];
  return (
    <html lang={lang} suppressHydrationWarning>
      <body className="px-4 py-14">
        <title>{`${t.h1} · DTU Compass`}</title>
        <h1 className="text-h1">{t.h1}</h1>
        <a href="" className="mt-6 inline-block text-link underline">
          {t.retry}
        </a>
      </body>
    </html>
  );
}
