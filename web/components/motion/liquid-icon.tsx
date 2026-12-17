import type { ReactNode } from "react";

/**
 * The icon of a liquid toggle (T20, guidelines §2.6), server-safe: an outline icon with a filled copy over it that is
 * clipped from the top, so turning on fills it from the bottom like liquid, and turning off drains it.
 *
 * CSS contract (app/motion.css), on any host with the `liquid` class (a button, or a server-rendered link):
 * - `data-on` → filled (fill rises ~360 ms; drains ~200 ms when removed). Static, so a state already on at load just shows.
 * - `data-pop` → one squash, overshoot and settle (~480 ms). Add it only on a user's toggle-on (the island or
 *   LiquidToggle does), remove it on `animationend`. Reduced motion: no squash, the fill swaps at once.
 */
export function LiquidIcon({ icon, filled }: { icon: ReactNode; filled: ReactNode }) {
  return (
    <span className="liquid-icon" aria-hidden>
      <span>{icon}</span>
      <span data-fill>{filled}</span>
    </span>
  );
}
