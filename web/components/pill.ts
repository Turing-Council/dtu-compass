// Pill actions (DESIGN.md) as class strings for the pages that can't import ui/Button: its `cn` would add ~27 KB of
// client code (PERF-03) to the account pages, the error boundaries and the copy button.
const BASE =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full px-5 text-body font-medium transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50";
/** Glass secondary pill. */
export const PILL = `${BASE} border border-border-strong bg-glass text-foreground hover:bg-glass-hover`;
/** The one primary pill: white on navy, navy on paper. */
export const PILL_PRIMARY = `${BASE} bg-primary text-primary-foreground hover:bg-primary/90`;
/** Fields: 8 px radius, 3:1 border, opaque enough for text on the glass cards. */
export const FIELD =
  "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-body text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring";
