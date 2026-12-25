"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";

/**
 * "Skip to content" and the like (UX-01): the focus and the page go to the element with the id `to` (it needs a `tabIndex`),
 * and the address stays. The step the browser would add to its history has no state of Next's: Back would come to it and
 * change the address only, not the page. Before and without scripts it is a plain link.
 */
export function SkipLink({ to, ...props }: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  const press = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's business
    e.preventDefault();
    const place = document.getElementById(to);
    place?.focus({ preventScroll: true });
    place?.scrollIntoView();
  };
  return <a {...props} href={`#${to}`} onClick={press} />;
}
