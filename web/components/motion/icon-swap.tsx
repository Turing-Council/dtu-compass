import type { ReactNode } from "react";

/**
 * Crossfade two icons in one place (T3, guidelines §2.5): the outgoing one shrinks to .25 and blurs 4px while the other
 * grows in, 200 ms. Server-safe (no JS): toggle `on` from a client parent, or flip `data-on` on the span from an island.
 * Reduced motion: opacity only. Decorative: give the button its own accessible name (the icons are aria-hidden).
 *
 * CSS hooks (app/motion.css): `.icon-swap`, `[data-on]` shows `to`; or a parent `.confirm-host[data-done]` shows `to`.
 */
export function IconSwap({ from, to, on, className = "" }: { from: ReactNode; to: ReactNode; on: boolean; className?: string }) {
  return (
    <span className={`icon-swap ${className}`} data-on={on ? "" : undefined} aria-hidden>
      <span data-icon="from">{from}</span>
      <span data-icon="to">{to}</span>
    </span>
  );
}
