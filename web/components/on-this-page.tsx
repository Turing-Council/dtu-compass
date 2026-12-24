"use client";

import { type ReactNode, useEffect, useState } from "react";
import { LinkField } from "@/components/link-field";
import { currentPart } from "@/lib/on-this-page";

export type Part = { id: string; title: string };

/** The part that is being read: the last heading above the upper third of the window. */
function useCurrent(parts: readonly Part[]) {
  const [current, setCurrent] = useState(parts[0]?.id);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const tops = parts.map((p) => document.getElementById(p.id)?.getBoundingClientRect().top ?? Infinity);
      // A line or two before the end is the end: the text grows a little when its font arrives.
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 48;
      setCurrent(parts[currentPart(tops, innerHeight / 3, atEnd)]?.id);
    };
    const later = () => (frame ||= requestAnimationFrame(look));
    later();
    addEventListener("scroll", later, { passive: true });
    addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", later);
      removeEventListener("resize", later);
    };
  }, [parts]);
  return current;
}

/**
 * The parts of a long text as real links. On a computer the list stands beside the text, stays in view and marks the part you
 * read (`aria-current`). Below 1024 px it is a field that opens the same links in a sheet (`LinkField`).
 */
export function OnThisPage({ parts, title, named, ...field }: { parts: readonly Part[]; title: string; /** The field has the title above it and the part you read in it. */ named?: boolean; closeLabel: string; box: string; arrow: ReactNode }) {
  const current = useCurrent(parts);
  return (
    <div className="lg:w-55 lg:shrink-0 print:hidden">
      <nav aria-label={title} className="sticky top-[calc(var(--header-height)+1.5rem)] flex max-h-[calc(100dvh-var(--header-height)-3rem)] flex-col gap-1 overflow-y-auto max-lg:hidden">
        <p aria-hidden className="text-small font-semibold text-muted-foreground">
          {title}
        </p>
        <ul className="flex flex-col gap-1">
          {parts.map((p) => (
            <li key={p.id}>
              <a
                href={`#${p.id}`}
                aria-current={p.id === current ? "location" : undefined}
                className="flex min-h-8 items-center border-l-2 px-3 py-1.5 text-detail text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:-outline-offset-2 aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-link"
              >
                {p.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="max-w-reading lg:hidden">
        <LinkField label={named ? title : undefined} value={(named && parts.find((p) => p.id === current)?.title) || title} title={title} links={parts.map((p) => ({ href: `#${p.id}`, label: p.title, current: p.id === current }))} current="location" {...field} />
      </div>
    </div>
  );
}
