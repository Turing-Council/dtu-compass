// The planner's class strings, shared by its views. Its logic and wording are in lib/plan-*.ts; what other routes use
// of them is passed on here.
export { ectsText, fill, plural, type S, termName } from "@/lib/plan-text";
export type { Info } from "@/lib/plan-view";

// Pills (DESIGN.md): a solid secondary pill and the white primary pill. On phones (below md) every control is at
// least 44 px tall and every field has 16 px text, so iOS doesn't zoom on focus (UX-02); `min-h` also wins over the
// board's `h-8`/`h-9` overrides. Desktop density is unchanged, except on touch screens (tablets), which get the 44 px too.
// Press: the `tactile` utility (globals.css: scale .97, off for popup triggers, disabled and reduced motion).
export const PHONE = "(max-width: 767.98px)";
export const BTN =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border-strong bg-glass px-3.5 text-caption font-medium text-foreground tactile select-none hover:bg-glass-hover disabled:pointer-events-none disabled:opacity-50 max-md:min-h-11 max-md:px-4 pointer-coarse:min-h-11";
export const BTN_PRIMARY =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-primary px-5 text-body font-medium text-primary-foreground press-highlight tactile hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50";
export const FIELD = "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-body text-card-foreground focus-visible:border-ring";
export const SELECT = "h-9 min-w-0 rounded-md border border-input bg-card px-2 text-caption text-card-foreground focus-visible:border-ring max-md:min-h-11 max-md:text-base pointer-coarse:min-h-11";
/** Hatched background: clashes are never colour alone (UX-01); the text "Clash" goes with it. */
export const HATCH = { backgroundImage: "repeating-linear-gradient(135deg, color-mix(in oklab, var(--destructive) 30%, transparent) 0 3px, transparent 3px 7px)" };
