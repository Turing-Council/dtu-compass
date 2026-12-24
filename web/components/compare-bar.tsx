"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { keepCompared, toggleCompared, useCompared } from "@/components/use-compared";
import { MAX_COMPARE } from "@/lib/compare";
import { countText, fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";

export type CompareBarProps = { s: Dict["compareBar"]; /** "/da" or "". */ prefix: string; tag: string };

const CROSS = "tactile-sm inline-flex shrink-0 items-center justify-center rounded-md hover:bg-card";
const GO = `${buttonVariants({ variant: "dark" })} max-lg:h-(--control-md) aria-disabled:cursor-default aria-disabled:border-muted aria-disabled:bg-muted aria-disabled:text-muted-foreground aria-disabled:opacity-100 aria-disabled:[--press-scale:1]`;

/**
 * The courses picked to compare, floating at the bottom of the window (PLAN-11, CRS-08): their codes, how much room is
 * left and the way to /compare. From 1024 px each code can be taken out and a cross empties it; on a phone the codes are
 * words that open the comparison. It says every change to a screen reader, so it is on the page also while it is empty.
 * Pages load it with components/compare-bar-island.tsx.
 */
export function CompareBar({ s, prefix, tag }: CompareBarProps) {
  const codes = useCompared();
  const hint = useId();
  const box = useRef<HTMLElement | null>(null);
  const [said, setSaid] = useState("");
  const before = useRef(codes);
  useEffect(() => {
    const added = codes.find((c) => !before.current.includes(c));
    const gone = before.current.find((c) => !codes.includes(c));
    before.current = codes;
    if (added || gone) setSaid(fill(added ? s.added : s.removed, { code: added ?? gone!, n: codes.length }));
  }, [codes, s]);

  // Messages and the assistant's button stand above the bar, and the end of the page stays free (globals.css).
  const measure = useCallback((el: HTMLElement | null) => {
    box.current = el;
    if (!el) return;
    const root = document.documentElement;
    const tell = () => root.style.setProperty("--bottom-bar", `${Math.round(innerHeight - el.getBoundingClientRect().top)}px`);
    const watch = new ResizeObserver(tell);
    watch.observe(el);
    addEventListener("resize", tell);
    return () => {
      watch.disconnect();
      removeEventListener("resize", tell);
      root.style.removeProperty("--bottom-bar");
    };
  }, []);

  /** The page's list, when the bar or its crosses are gone. */
  const toList = () => (document.getElementById("list-title") ?? document.getElementById("main"))?.focus({ preventScroll: true });
  const take = (code: string, i: number) => {
    if (!toggleCompared(code, s)) return;
    requestAnimationFrame(() => {
      const crosses = box.current?.isConnected ? box.current.querySelectorAll<HTMLElement>("[data-take]") : null;
      if (crosses?.length) crosses[Math.min(i, crosses.length - 1)].focus({ preventScroll: true });
      else toList();
    });
  };

  const n = codes.length;
  const href = `${prefix}/compare?c=${codes.join(",")}`;
  const room = n >= MAX_COMPARE ? s.most : n === 1 ? s.oneMore : fill(s.room, { n: MAX_COMPARE - n });
  return (
    <>
      <p role="status" className="sr-only">
        {said}
      </p>
      {n > 0 && (
        <section
          ref={measure}
          data-compare-bar=""
          aria-label={s.title}
          className="fixed inset-x-4 bottom-[calc(var(--tab-bar)+1rem)] z-40 mx-auto flex max-w-160 items-center gap-3 rounded-xl border border-border-float bg-card p-2.5 pl-4 shadow-high lg:bottom-6 lg:w-fit lg:max-w-[calc(100%-2rem)] lg:rounded-2xl lg:p-3 lg:pl-5 print:hidden"
        >
          <p className="text-body font-semibold max-lg:hidden">{s.title}</p>
          <ul className="flex gap-3 max-lg:hidden">
            {codes.map((code, i) => (
              <li key={code} className="flex h-10 items-center rounded-md bg-muted pr-0.5 pl-3 text-detail font-semibold tabular-nums">
                {code}
                <button type="button" data-take="" aria-label={fill(s.remove, { code })} onClick={() => take(code, i)} className={`${CROSS} size-9`}>
                  <X aria-hidden strokeWidth={1.75} className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <div className="relative min-w-0 flex-1 lg:flex-none">
            <p className="text-detail font-semibold tabular-nums lg:hidden">{codes.join(", ")}</p>
            <p id={hint} className="text-small text-muted-foreground lg:pr-3 lg:pl-1 lg:text-detail lg:whitespace-nowrap">
              {room}
            </p>
            {/* On a phone the codes open the comparison, where a course is taken out. */}
            <Link prefetch={false} href={href} className="absolute inset-0 rounded-xs lg:hidden">
              <span className="sr-only">
                {s.title} {codes.join(", ")}
              </span>
            </Link>
          </div>
          {n > 1 ? (
            <Link prefetch={false} href={href} className={GO}>
              <span className="max-lg:hidden">{countText(n, s.go, tag)}</span>
              <span className="lg:hidden">{fill(s.short, { n })}</span>
            </Link>
          ) : (
            // One course is nothing to compare: the button is there, and the words beside it say why it does nothing.
            <button type="button" aria-disabled="true" aria-describedby={hint} className={GO}>
              {s.title}
            </button>
          )}
          <button
            type="button"
            aria-label={s.clear}
            onClick={() => {
              if (keepCompared([], s)) toList();
            }}
            className="tactile-sm inline-flex size-10 shrink-0 items-center justify-center rounded-md hover:bg-muted max-lg:hidden"
          >
            <X aria-hidden strokeWidth={1.75} className="size-5" />
          </button>
        </section>
      )}
    </>
  );
}
