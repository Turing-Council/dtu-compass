"use client";

import dynamic from "next/dynamic";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { AssistantStrings } from "@/components/assistant-launcher";
import type { Programme } from "@/lib/programme";

const Planner = dynamic(() => import("./planner"), { ssr: false, loading: () => null });

/**
 * The planner is the heaviest client code on the site. It loads as its own chunk after the page shell and only in
 * the browser (plans live in localStorage, so there is nothing to render on the server): the route's first-load JS
 * stays inside the PERF-03 budget (scripts/check-bundle.mjs) and the heading paints at once. Until the planner has
 * read the plans, a skeleton of its header card and first semesters holds the space (T15, server-rendered, no JS), and
 * the planner fades in over it in the same commit that removes it: never a blank frame.
 */
export function PlanLoader({ s, w, a, locale, mode, programmes = [] }: { s: Record<string, string>; w: Record<string, string>; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes?: Programme[] }) {
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  // A WAAPI fade with no fill, not a class: once it ends nothing stays applied, so the planner's fixed and sticky parts
  // (the assistant dock, the phone bar) are not left inside an opacity stacking context. Opacity only: fine under reduced motion.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ready) box.current?.animate?.({ opacity: [0, 1] }, { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }, [ready]);
  return (
    <>
      <noscript>
        <p className="mt-6 rounded-md border border-dashed px-4 py-3">{s.noscript}</p>
      </noscript>
      {!ready && (
        <div className="mt-6 min-h-[60vh]">
          <p className="sr-only" aria-live="polite">
            {s.loading}
          </p>
          <div aria-hidden className="glass flex items-center gap-8 rounded-lg border p-5 max-md:p-4 md:p-8">
            <div className="skeleton size-32 shrink-0 rounded-full max-md:hidden" />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="skeleton h-3 w-24 max-md:hidden" />
              <div className="skeleton h-9 w-3/5 max-md:h-7" />
              <div className="skeleton h-8 w-72 max-w-full" />
            </div>
          </div>
          <div aria-hidden className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="skeleton h-48 rounded-lg" />
            <div className="skeleton h-48 rounded-lg max-md:hidden" />
          </div>
        </div>
      )}
      <div ref={box}>
        <Planner s={s} w={w} a={a} locale={locale} mode={mode} programmes={programmes} onReady={onReady} />
      </div>
    </>
  );
}
