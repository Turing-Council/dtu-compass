// Pills (DESIGN.md): a solid secondary pill and the white primary pill. On phones (below md) every control is at
// least 44 px tall and every field has 16 px text, so iOS doesn't zoom on focus (UX-02); `min-h` also wins over the
// board's `h-8`/`h-9` overrides. Desktop density is unchanged, except on touch screens (tablets), which get the 44 px too.
// Press: the `tactile` utility (globals.css: scale .97, off for popup triggers, disabled and reduced motion).
export const BTN =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border-strong bg-glass px-3.5 text-caption font-medium text-foreground tactile select-none hover:bg-glass-hover disabled:pointer-events-none disabled:opacity-50 max-md:min-h-11 max-md:px-4 pointer-coarse:min-h-11";
export const BTN_PRIMARY =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-primary px-5 text-body font-medium text-primary-foreground press-highlight tactile hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50";
