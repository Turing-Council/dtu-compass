"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";

const PENDING_AFTER = 180; // ms: a fast answer never shows the line (Doherty, guidelines §1.3)

/**
 * The hero search's submit button (T10): the form is a plain GET (a full page load), so once it has been waiting for
 * ~180 ms a thin line sweeps along the bottom of the button until the next page arrives. Back from the bfcache, it is
 * idle again. Reduced motion: the line shows, still. No `cn` (tailwind-merge stays out of first-load JS).
 */
export function SearchSubmit({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    let timer = 0;
    const submit = (e: SubmitEvent) => {
      if (!e.defaultPrevented) timer = window.setTimeout(() => setPending(true), PENDING_AFTER);
    };
    const back = () => {
      clearTimeout(timer);
      setPending(false);
    };
    form.addEventListener("submit", submit);
    addEventListener("pageshow", back);
    return () => {
      back();
      form.removeEventListener("submit", submit);
      removeEventListener("pageshow", back);
    };
  }, []);
  return (
    <button ref={ref} type="submit" aria-busy={pending || undefined} data-pending={pending ? "" : undefined} className={`${buttonVariants({ size: "lg" })} relative h-14! overflow-hidden px-6!`}>
      {children}
      <span aria-hidden className="pointer-events-none absolute inset-x-4 bottom-2 h-0.5 overflow-hidden rounded-full opacity-0 transition-opacity group-data-[pending]/button:opacity-100">
        <span className="block size-full origin-left rounded-full bg-current [scale:0.35_1] group-data-[pending]/button:animate-[pb-sweep_1.1s_var(--ease-out)_infinite] motion-reduce:animate-none motion-reduce:[scale:1] motion-reduce:opacity-60" />
      </span>
    </button>
  );
}
