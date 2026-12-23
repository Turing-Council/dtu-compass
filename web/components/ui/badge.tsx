import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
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

/** Small tag: course codes, ECTS, terms, status. Status variants are text with a coloured dot; `neutral` is a quiet box. */
function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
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
