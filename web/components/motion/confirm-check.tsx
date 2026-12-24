/**
 * Draw to confirm (T1, guidelines §2.1): a check that draws itself (~200 ms) when its host gets `data-done`.
 * Server-safe markup, so server-rendered buttons (Explore's `+ Plan`) work
 * by an island setting the attribute; client buttons use `useConfirm()` (./use-confirm.ts).
 *
 * CSS contract (app/motion.css):
 * - host: `confirm-host` class + `data-done` → the check draws. `data-done="still"` → simply there (a state
 *   that was already true on page load, e.g. "In plan"; it must not draw on every visit).
 * - Pair with IconSwap (`<IconSwap from={<PlusIcon/>} to={<ConfirmCheck/>} on={done} />`) to crossfade the icon too.
 * - Reduced motion: the check appears, nothing scales.
 * Decorative (aria-hidden): announce the success in text ("Added", "Copied").
 */
export function ConfirmCheck({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={`confirm-check ${className}`} aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
    </svg>
  );
}
