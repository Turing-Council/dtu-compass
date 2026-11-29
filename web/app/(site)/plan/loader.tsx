"use client";

import dynamic from "next/dynamic";

/**
 * The planner is the heaviest client code on the site. It loads as its own chunk after the page shell and only in
 * the browser (plans live in localStorage, so there is nothing to render on the server): the route's first-load JS
 * stays inside the PERF-03 budget (scripts/check-bundle.mjs) and the heading paints at once.
 */
export function PlanLoader({ s, locale, mode }: { s: Record<string, string>; locale: "en" | "da"; mode: "plan" | "import" }) {
  return (
    <>
      <noscript>
        <p className="mt-6 rounded-md border border-dashed px-4 py-3">{s.noscript}</p>
      </noscript>
      <Planner s={s} locale={locale} mode={mode} />
    </>
  );
}

const Planner = dynamic(() => import("./planner"), {
  ssr: false,
  loading: () => (
    <p className="mt-6 text-muted-foreground" aria-live="polite">
      …
    </p>
  ),
});
