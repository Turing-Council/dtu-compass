"use client";

import { useLinkStatus } from "next/link";

/**
 * Pending feedback for a link to a course page (T10): course pages render per request and have no loading.tsx (it
 * would commit a CDN-cached 200 before the course loads, and break the card → hero morph), so a click can take a
 * moment. Put it inside the `<Link>`; it draws a thin sweeping line along the bottom of the nearest positioned
 * ancestor (the card or row), only after 150 ms so quick navigations show nothing. Reduced motion: a still line.
 */
export function LinkPending({ className = "inset-x-4 bottom-0" }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span aria-hidden className={`pointer-events-none absolute h-0.5 animate-[handoff_200ms_var(--ease-out)_150ms_both] overflow-hidden rounded-full bg-foreground/15 ${className}`}>
      <span className="block size-full scale-x-[.35] animate-[pb-sweep_1.1s_var(--ease-out)_infinite] bg-foreground/60 motion-reduce:hidden" />
    </span>
  );
}
