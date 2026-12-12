"use client";

import { usePathname } from "next/navigation";
import { type ComponentType, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { buttonVariants } from "@/components/ui/button-variants";
import { track } from "@/lib/events";
import type { Dict } from "@/lib/i18n";
import { clearStep, endTour, goTo, onStepPage, readStep, shouldWelcome, STEPS, stepPath } from "@/lib/tour";
import type { TourProps } from "./tour";

export type TourStrings = Dict["tour"];

/**
 * Goes to step `n`. On this page it returns the step; on another route it loads that page, where this island picks the
 * step up from sessionStorage, and returns null. A full page load keeps it simple: every step's page renders as usual.
 */
function go(n: number, course: string, prefix: string): number | null {
  const step = goTo(sessionStorage, n);
  track("tour_step", { n: step + 1 });
  if (onStepPage(step, course, location.pathname)) return step;
  location.assign(prefix + stepPath(STEPS[step], course));
  return null;
}

/**
 * The tour's entry (I-6): a small, skippable welcome on a first visit, the running tour (its code loads only then), and
 * replay from any link to `/search#tour` (footer, /help): a plain link, so a click before this island has loaded still
 * lands on a page that starts the tour. `course` is the demo course, `prefix` the locale's path prefix ("" or "/da").
 */
export default function TourWelcome({ s, course, prefix }: { s: TourStrings; course: string; prefix: string }) {
  const [step, setStep] = useState<number | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [Tour, setTour] = useState<ComponentType<TourProps> | null>(null);
  const [lift, setLift] = useState(0);
  const pathname = usePathname(); // changes on a client-side navigation, where this island stays mounted

  useEffect(() => {
    const fromHash = () => {
      if (location.hash !== "#tour") return;
      history.replaceState(history.state, "", location.pathname + location.search);
      track("tour_start");
      setWelcome(false);
      setStep(go(0, course, prefix));
    };
    /* eslint-disable react-hooks/set-state-in-effect -- storage is readable only after hydration */
    setStep(readStep(sessionStorage));
    setWelcome(shouldWelcome(localStorage, sessionStorage));
    fromHash();
    /* eslint-enable react-hooks/set-state-in-effect */
    addEventListener("hashchange", fromHash); // the link clicked on /search itself
    return () => removeEventListener("hashchange", fromHash);
  }, [course, prefix]);

  useEffect(() => {
    // Off the step's page (the student followed a link mid-tour): the tour ends quietly, nothing remembered.
    if (step === null || onStepPage(step, course, location.pathname)) return;
    clearStep(sessionStorage);
    setStep(null); // eslint-disable-line react-hooks/set-state-in-effect -- the page is known only in the browser
  }, [step, course, pathname]);

  useEffect(() => {
    if (!welcome) return;
    // Above the assistant dock when the page has one; the dock is put in <body> once /api/auth/me answers, maybe later.
    const measure = () => setLift(document.getElementById("assistant-dock")?.offsetHeight ?? 0);
    measure();
    const watch = new MutationObserver(measure);
    watch.observe(document.body, { childList: true });
    return () => watch.disconnect();
  }, [welcome]);

  useEffect(() => {
    // A failed download (offline, a new deploy) just leaves the tour hidden; the next page load retries.
    if (step !== null && !Tour) void import("./tour").then((m) => setTour(() => m.default), () => {});
  }, [step, Tour]);

  const end = (how: "done" | "skipped") => {
    endTour(localStorage, sessionStorage, how);
    track(how === "done" ? "tour_finish" : "tour_skip", { n: (step ?? -1) + 1 });
    setStep(null);
    setWelcome(false);
  };

  if (step !== null) return Tour && onStepPage(step, course, pathname) && <Tour s={s} step={step} onGo={(n) => setStep(go(n, course, prefix))} onEnd={end} />;
  if (!welcome) return null;
  // In <body>, so it follows the theme (the footer is always dark).
  return createPortal(
    <section
      aria-labelledby="tour-welcome"
      style={{ bottom: lift + 16 }}
      className="fixed inset-x-4 z-50 rounded-lg border border-border-strong bg-popover p-4 text-popover-foreground shadow-[0_8px_24px_var(--focus-shadow)] sm:right-auto sm:max-w-sm"
    >
      <p id="tour-welcome" className="text-caption">
        {s.welcome}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`${prefix}/search#tour`} className={buttonVariants()}>
          {s.take}
        </a>
        <button type="button" className={buttonVariants({ variant: "ghost" })} onClick={() => end("skipped")}>
          {s.noThanks}
        </button>
      </div>
    </section>,
    document.body,
  );
}
