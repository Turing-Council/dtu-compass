import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-caption font-medium whitespace-nowrap transition-[transform,background-color,color,border-color,box-shadow] duration-150 ease-out select-none active:not-aria-[haspopup]:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border-input bg-transparent hover:bg-glass-hover aria-expanded:bg-glass-hover",
        secondary: "glass border-border-strong text-foreground hover:border-border-hover hover:bg-glass-hover aria-expanded:bg-glass-hover",
        ghost: "hover:bg-glass-hover aria-expanded:bg-glass-hover",
        // Glass pill with an indigo glow; pair it with a sparkle icon (the assistant's entry points).
        assistant: "glass border-glow/40 text-foreground shadow-[0_0_24px_-6px_var(--glow)] hover:border-glow/70 hover:bg-glass-hover",
        destructive: "border-destructive bg-transparent text-foreground hover:bg-glass-hover",
        link: "text-link underline underline-offset-4 hover:no-underline",
      },
      size: {
        default: "h-10 gap-2 px-4",
        xs: "h-7 gap-1 px-2 text-label [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-2 px-5 text-body",
        icon: "size-10",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/** Pill button (DESIGN.md): primary is white on navy, navy on paper; secondary a glass pill; `assistant` a glowing glass pill. Presses scale to 0.97. Variants: default, outline, secondary, ghost, assistant, destructive, link. */
function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
