"use client";

import dynamic from "next/dynamic";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { AssistantStrings } from "@/components/assistant-launcher";
import { PAGE_BODY } from "@/components/page-body";
import { Skeleton } from "@/components/skeleton";
import type { Programme } from "@/lib/programme";

const Planner = dynamic(() => import("./planner"), { ssr: false, loading: () => null });

/**
 * The planner is the heaviest client code on the site. It loads as its own chunk after the page shell and only in
 * the browser (plans live in localStorage, so there is nothing to render on the server): the route's first-load JS
 * stays inside the PERF-03 budget (scripts/check-bundle.mjs). Until the planner has read the plans, the shape of its head
 * and its semesters holds the space (server-rendered, no JS, only seen when it takes longer than 300 ms), and the planner
 * fades in over it in the same commit that removes it: never a blank frame. The footer waits for that too
 * (`data-loading-page`, app/globals.css), so it does not jump.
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
        <p className={PAGE_BODY}>{s.noscript}</p>
      </noscript>
      {!ready && (
        <div data-loading-page className="min-h-[60vh]">
          <p className="sr-only" role="status">
            {s.loadingPlan}
          </p>
          {mode === "import" ? (
            <div className={PAGE_BODY}>
              <h1 className="text-title">{w.importPlan}</h1>
            </div>
          ) : (
            <>
              <h1 className="sr-only">{w.plannerTitle}</h1>
              <div className="border-b bg-card">
                <Skeleton of="plan-head" className="mx-auto w-full max-w-360 px-(--gutter)" />
              </div>
              <div className="mx-auto grid w-full max-w-360 gap-4 px-(--gutter) pt-4 lg:grid-cols-2 lg:pt-6 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} of="semester" className={i ? "max-lg:hidden" : ""} />
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <div ref={box}>
        <Planner s={s} w={w} a={a} locale={locale} mode={mode} programmes={programmes} onReady={onReady} />
      </div>
    </>
  );
}
