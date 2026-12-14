"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import type { AssistantStrings } from "@/components/assistant-launcher";
import type { Programme } from "@/lib/programme";

const Planner = dynamic(() => import("./planner"), { ssr: false, loading: () => null });

/**
 * The planner is the heaviest client code on the site. It loads as its own chunk after the page shell and only in
 * the browser (plans live in localStorage, so there is nothing to render on the server): the route's first-load JS
 * stays inside the PERF-03 budget (scripts/check-bundle.mjs) and the heading paints at once. Until the planner has
 * read the plans, a "Loading" line holds the space so the footer doesn't jump.
 */
export function PlanLoader({ s, a, locale, mode, programmes = [] }: { s: Record<string, string>; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes?: Programme[] }) {
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  return (
    <>
      <noscript>
        <p className="mt-6 rounded-md border border-dashed px-4 py-3">{s.noscript}</p>
      </noscript>
      {!ready && (
        <p className="mt-6 min-h-[60vh] text-muted-foreground" aria-live="polite">
          {s.loading}
        </p>
      )}
      <Planner s={s} a={a} locale={locale} mode={mode} programmes={programmes} onReady={onReady} />
    </>
  );
}
