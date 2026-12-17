import { cva } from "class-variance-authority"

// Split from button.tsx so client code that only needs the classes (e.g. the Explore island) doesn't pull in Base UI or `cn` (tailwind-merge, ~27 KB gzip).
// Use it without `cn` and add extra classes by concatenation only when they don't conflict with the variant's border or bg.
// Press feedback, press depth and touch hit areas come from globals.css utilities: `tactile` (scale 0.97, 0.96 on icon sizes; popup triggers and disabled
// buttons don't press), `press-highlight` on the filled primary, `hit-pad` (≥ 44 px on coarse pointers) on the small sizes.
// The base has no border colour: every variant sets its own, so the variant wins without `cn` (a base `border-transparent` would beat `border-border-strong` in the generated CSS).
export const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border bg-clip-padding text-caption font-medium whitespace-nowrap tactile select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "press-highlight border-transparent bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border-input bg-transparent hover:bg-glass-hover aria-expanded:bg-glass-hover",
        secondary: "glass border-border-strong text-foreground hover:bg-glass-hover aria-expanded:bg-glass-hover",
        ghost: "border-transparent hover:bg-glass-hover aria-expanded:bg-glass-hover",
        // Deprecated (I-2): the assistant's entry points look like any secondary button now; use `secondary`. Kept for callers not yet moved.
        assistant: "glass border-border-strong text-foreground hover:bg-glass-hover aria-expanded:bg-glass-hover",
        destructive: "border-destructive bg-transparent text-foreground hover:bg-glass-hover",
        link: "border-transparent text-link underline underline-offset-4 hover:no-underline",
      },
      size: {
        default: "h-10 gap-2 px-4",
        xs: "hit-pad h-7 gap-1 px-2 text-label [&_svg:not([class*='size-'])]:size-3",
        sm: "hit-pad h-8 gap-1.5 px-3 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-2 px-5 text-body",
        icon: "size-10 [--press-scale:0.96]",
        "icon-xs": "hit-pad size-7 [--press-scale:0.96] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "hit-pad size-8 [--press-scale:0.96]",
        "icon-lg": "size-11 [--press-scale:0.96]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)
