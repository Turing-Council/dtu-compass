"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { MAX_COMPARE } from "@/lib/compare";
import { countText, fill } from "@/lib/format";
import type { Unit } from "@/lib/i18n";

export type TrayStrings = { label: string; room: Unit; go: Unit; goShort: string; remove: string; clear: string };

/**
 * The courses chosen to compare, floating at the bottom: the codes (each can be taken out), how much room is left, the
 * button to /compare, and a cross that empties it. A phone shows the codes as words and the button. The search page's
 * compare bar (components/compare-bar.tsx) will take this place.
 */
export function CompareTray({ codes, s, prefix, tag, onRemove, onClear }: { codes: string[]; s: TrayStrings; prefix: string; tag: string; onRemove: (code: string) => void; onClear: () => void }) {
  const bar = useRef<HTMLElement>(null);
  // Messages stand above whatever is fixed at the bottom (components/toast.tsx).
  useEffect(() => {
    const el = bar.current;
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

  const room = MAX_COMPARE - codes.length;
  return (
    <section
      ref={bar}
      data-compare-bar=""
      aria-label={s.label}
      className="fixed inset-x-4 bottom-[calc(var(--tab-bar)+0.5rem)] z-40 flex items-center gap-3 rounded-2xl border border-border-float bg-card py-3 pr-3 pl-5 shadow-mid lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:-translate-x-1/2 lg:pl-5 print:hidden"
    >
      <p className="text-body font-semibold max-lg:hidden">{s.label}</p>
      <ul className="flex gap-3 max-lg:hidden">
        {codes.map((code) => (
          <li key={code} className="flex items-center rounded-md bg-muted pr-0.5 pl-3 text-detail font-semibold tabular-nums">
            {code}
            <button type="button" aria-label={fill(s.remove, { code })} onClick={() => onRemove(code)} className="tactile-sm inline-flex size-9 items-center justify-center rounded-md hover:bg-card">
              <X aria-hidden strokeWidth={1.75} className="size-5" />
            </button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 flex-1 lg:flex-none">
        <p className="truncate text-detail font-semibold tabular-nums lg:hidden">{codes.join(", ")}</p>
        {room > 0 && <p className="text-detail text-muted-foreground lg:px-1">{countText(room, s.room, tag)}</p>}
      </div>
      <Link prefetch={false} href={`${prefix}/compare?c=${codes.join(",")}`} className={`${buttonVariants({ variant: "dark" })} max-lg:h-(--control-md)`}>
        <span className="max-lg:hidden">{countText(codes.length, s.go, tag)}</span>
        <span className="lg:hidden">{fill(s.goShort, { n: codes.length })}</span>
      </Link>
      <button type="button" aria-label={s.clear} onClick={onClear} className="tactile-sm inline-flex size-10 items-center justify-center rounded-md hover:bg-muted max-lg:hidden">
        <X aria-hidden strokeWidth={1.75} className="size-5" />
      </button>
    </section>
  );
}
