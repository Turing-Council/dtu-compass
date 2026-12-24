import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge label-mono inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 whitespace-nowrap transition-colors [a]:tactile-sm [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary-hover",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-accent",
        outline: "border-border text-foreground [a]:hover:bg-accent",
        // Status: foreground text with a coloured dot, never coloured text (brand contrast rule).
        success: "gap-1.5 border-border text-foreground before:size-2 before:rounded-full before:bg-success",
        warning: "gap-1.5 border-border text-foreground before:size-2 before:rounded-full before:bg-warning",
        destructive: "gap-1.5 border-border text-foreground before:size-2 before:rounded-full before:bg-destructive",
        neutral: "border-border bg-muted text-secondary-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const tagVariants = cva("inline-flex w-fit shrink-0 items-center gap-1 text-small font-semibold whitespace-nowrap [&>svg]:size-3.5 [&>svg]:shrink-0", {
  variants: {
    tone: { neutral: "text-secondary-foreground", good: "text-good-text", bad: "text-bad-text", warning: "text-check-text", outline: "font-normal text-muted-foreground" },
    look: { filled: "h-6.5 rounded-sm px-2", flat: "h-4.5" },
  },
  compoundVariants: [
    { look: "filled", tone: "neutral", className: "bg-muted" },
    { look: "filled", tone: "good", className: "bg-good-surface" },
    { look: "filled", tone: "bad", className: "bg-bad-surface" },
    { look: "filled", tone: "warning", className: "bg-check-surface" },
    { look: "filled", tone: "outline", className: "border border-border-strong" },
  ],
  defaultVariants: { tone: "neutral", look: "filled" },
})

type TagProps = VariantProps<typeof tagVariants> & { icon?: ReactNode }

/** Tag: a word or two in a tinted box (`look="flat"`: no box), with an icon where the word needs one. `variant` is the old look, for pages not rebuilt yet. */
function Badge({
  className,
  variant,
  tone,
  look,
  icon,
  children,
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & TagProps) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(variant ? badgeVariants({ variant }) : tagVariants({ tone, look }), className),
        children: (
          <>
            {icon}
            {children}
          </>
        ),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
