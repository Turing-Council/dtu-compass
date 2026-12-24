import { cva } from "class-variance-authority"

// Split from button.tsx so client code that only needs the classes (e.g. the Explore island) doesn't pull in Base UI or `cn` (tailwind-merge, ~27 KB gzip).
// Use it without `cn` and add extra classes by concatenation only when they don't conflict with the variant's border or bg.
// Press feedback comes from the `tactile` utility (scale 0.97, 0.96 on icon sizes; popup triggers and disabled buttons don't press).
// Heights are the --control-* tokens: 44 px or more for fingers, smaller only with a mouse on a wide screen. `xs` is smaller, so it has a hit-pad.
// The base has no border colour: every variant sets its own, so the variant wins without `cn` (a base `border-transparent` would beat `border-input` in the generated CSS).
// A disabled primary or dark button is a quiet ground with grey words, not see-through: that was hard to read.
const SOLID_OFF = "disabled:border-muted disabled:bg-muted disabled:text-muted-foreground"
const FIELD = "border-input bg-field text-foreground hover:bg-muted aria-expanded:bg-muted disabled:opacity-45"
const GHOST = "text-link hover:bg-accent aria-expanded:bg-accent"
// An icon alone is grey-black, and red on the tint while it stays pressed (`aria-pressed`).
const GHOST_ICON = "text-foreground not-aria-pressed:hover:bg-muted aria-expanded:bg-muted aria-pressed:bg-accent aria-pressed:text-primary"

export const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border font-semibold whitespace-nowrap tactile select-none disabled:pointer-events-none aria-busy:cursor-progress aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      /** In Figma: Primary = default, Dark, Secondary, Ghost. `outline` and `assistant` are old names of secondary. */
      variant: {
        default: `border-primary bg-primary text-primary-foreground hover:border-primary-hover hover:bg-primary-hover ${SOLID_OFF}`,
        dark: `border-inverse bg-inverse text-inverse-foreground hover:opacity-88 ${SOLID_OFF}`,
        secondary: FIELD,
        outline: FIELD,
        assistant: FIELD,
        ghost: "border-transparent disabled:opacity-45",
        destructive: "border-destructive bg-field text-bad-text hover:bg-bad-surface disabled:opacity-45",
        link: "border-transparent text-link underline underline-offset-4 hover:no-underline",
      },
      size: {
        default: "h-(--control-md) gap-2 px-4 text-button",
        xs: "hit-pad h-7 gap-1 px-2 text-small [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-(--control-sm) gap-1.5 px-3 text-detail [&_svg:not([class*='size-'])]:size-4",
        lg: "h-(--control-lg) gap-2 px-6 text-button",
        icon: "size-(--control-md) [--press-scale:0.96]",
        "icon-xs": "hit-pad size-7 [--press-scale:0.96] [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-(--control-sm) [--press-scale:0.96]",
        "icon-lg": "size-(--control-lg) [--press-scale:0.96]",
      },
    },
    compoundVariants: [
      { variant: "ghost", size: ["default", "xs", "sm", "lg"], className: GHOST },
      { variant: "ghost", size: ["icon", "icon-xs", "icon-sm", "icon-lg"], className: GHOST_ICON },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)
