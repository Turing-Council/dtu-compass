"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Toaster } from "@/components/toast";
import { buttonVariants } from "@/components/ui/button-variants";
import { MAX_COMPARE, readCompareHere, readTray, setCompareHere, subscribeCompare } from "@/lib/compare";
import { countText, fill } from "@/lib/format";
import { useLive } from "./live";

/** The courses picked to compare in this browser; follows every change on the page and in other tabs. */
export function useCompared(): string[] {
  const raw = useSyncExternalStore(subscribeCompare, readCompareHere, () => null);
  return useMemo(() => readTray(raw), [raw]);
}

/** What stands at the bottom of the window: the messages, and the courses picked to compare (up to four, CRS-08). */
export function BottomBars() {
  const { s, parts } = useLive();
  const codes = useCompared();
  const t = s.compare;
  const box = useRef<HTMLElement>(null);
  const [said, setSaid] = useState("");
  const before = useRef(codes);
  useEffect(() => {
    const [added] = codes.filter((c) => !before.current.includes(c));
    const [gone] = before.current.filter((c) => !codes.includes(c));
    before.current = codes;
    if (added || gone) setSaid(fill(added ? t.added : t.removed, { code: added ?? gone, n: codes.length }));
  }, [codes, t]);

  // Messages stand above the bar, and the end of the page is not under it.
  const some = codes.length > 0;
  useEffect(() => {
    const root = document.documentElement;
    const footer = document.querySelector<HTMLElement>("footer");
    const measure = () => {
      const h = box.current?.offsetHeight ?? 0;
      root.style.setProperty("--bottom-bar", h ? `calc(var(--tab-bar) + ${h + (matchMedia("(width >= 64rem)").matches ? 24 : 16)}px)` : "var(--tab-bar)");
      if (footer) footer.style.paddingBottom = h ? `calc(var(--dock-room, 0px) + ${h + 32}px)` : "";
    };
    measure();
    addEventListener("resize", measure);
    return () => {
      removeEventListener("resize", measure);
      root.style.removeProperty("--bottom-bar");
      if (footer) footer.style.paddingBottom = "";
    };
  }, [some]);

  const href = `${parts.base}/compare?c=${codes.join(",")}`;
  const full = codes.length >= MAX_COMPARE;
  const room = full ? t.full : fill(t.room, { n: MAX_COMPARE - codes.length });
  const take = (code: string, i: number) => {
    setCompareHere(codes.filter((c) => c !== code));
    requestAnimationFrame(() => {
      const crosses = box.current?.querySelectorAll<HTMLElement>("[data-take]");
      (crosses?.[Math.min(i, crosses.length - 1)] ?? document.getElementById("list-title"))?.focus({ preventScroll: true });
    });
  };
  const cross = "inline-flex size-9 items-center justify-center rounded-md hover:bg-muted";
  return (
    <>
      <Toaster label={s.messages} />
      <p role="status" className="sr-only">
        {said}
      </p>
      {some && (
        <section ref={box} aria-label={t.title} className="fixed inset-x-(--gutter) bottom-[calc(var(--tab-bar)+1rem)] z-40 mx-auto flex items-center gap-3 rounded-xl border border-border-float bg-popover p-3 pl-4 text-popover-foreground shadow-high max-lg:max-w-160 lg:bottom-6 lg:w-fit lg:pl-5 print:hidden">
          <h2 className="text-button max-lg:sr-only">{t.title}</h2>
          <ul className="flex gap-2 max-lg:hidden">
            {codes.map((code, i) => (
              <li key={code} className="flex h-10 items-center rounded-md border border-input pl-3 text-detail font-semibold tabular-nums">
                {code}
                <button type="button" data-take="" aria-label={fill(t.remove, { code })} onClick={() => take(code, i)} className={cross}>
                  <X aria-hidden strokeWidth={1.75} className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          {/* On a phone the codes open the comparison, where courses are taken out. */}
          <a href={href} className="flex min-w-0 flex-1 flex-col rounded-xs lg:hidden">
            <span className="sr-only">{t.title} </span>
            <span className="truncate text-detail font-semibold tabular-nums">{codes.join(", ")}</span>
            <span className="text-small text-muted-foreground">{room}</span>
          </a>
          <p className="px-1 text-detail whitespace-nowrap text-muted-foreground max-lg:hidden">{room}</p>
          <a href={href} className={buttonVariants({ variant: "dark" })}>
            <span className="lg:hidden">{fill(t.short, { n: codes.length })}</span>
            <span className="max-lg:hidden">{countText(codes.length, t.button, parts.tag)}</span>
          </a>
          <button
            type="button"
            aria-label={t.clear}
            onClick={() => {
              setCompareHere([]);
              document.getElementById("list-title")?.focus({ preventScroll: true });
            }}
            className={`${cross} size-10 max-lg:hidden`}
          >
            <X aria-hidden strokeWidth={1.75} className="size-5" />
          </button>
        </section>
      )}
    </>
  );
}
