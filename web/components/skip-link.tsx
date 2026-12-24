"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";

/**
 * "Skip to content" (UX-01): the focus and the page go to `#main`, and the address stays. The step the browser would add to
 * its history has no state of Next's: Back would come to it and change the address only, not the page. Before and without
 * scripts it is a plain link.
 */
export function SkipLink(props: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  const press = (e: MouseEvent) => {
    const main = document.getElementById("main");
    if (!main || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's business
    e.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView();
  };
  return <a {...props} href="#main" onClick={press} />;
}
