// Pill buttons in the Button component's look (components/ui/button.tsx), spelled out because importing Button
// (cva, tailwind-merge, Base UI) here pulls ~28 KB into /discover's first-load JS, which is at its PERF-03 budget.
const PILL =
  "inline-flex shrink-0 items-center justify-center rounded-full border text-caption font-medium whitespace-nowrap transition-[transform,background-color] duration-150 ease-out select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50";
export const PRIMARY = `${PILL} h-11 gap-2 border-transparent bg-primary px-5 text-body text-primary-foreground hover:bg-primary/90`;
export const GLASS = `${PILL} glass border-border-strong text-foreground hover:bg-glass-hover`;
export const GLASS_LG = `${GLASS} h-11 px-5 text-body`;
export const GLASS_SM = `${GLASS} h-8 gap-1.5 px-3`;
