import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge label-mono inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 whitespace-nowrap transition-colors [a]:tactile-sm [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/90",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-accent",
        outline: "border-border text-foreground [a]:hover:bg-accent",
        // Status: foreground text with a coloured dot, never coloured text (brand contrast rule).
        success: "gap-1.5 border-border text-foreground before:size-2 before:rounded-full before:bg-success",
        warning: "gap-1.5 border-border text-foreground before:size-2 before:rounded-full before:bg-warning",
        destructive: "gap-1.5 border-border text-foreground before:size-2 before:rounded-full before:bg-destructive",
        // Study-line tags: the line's colour as a 14% fill and hairline, text stays foreground (brand contrast rules).
        neutral: "border-border-strong bg-glass-hover text-foreground",
        hcai: "border-accent-hcai/40 bg-accent-hcai/14 text-foreground",
        mmc: "border-accent-mmc/40 bg-accent-mmc/14 text-foreground",
        as: "border-accent-as/40 bg-accent-as/14 text-foreground",
        cse: "border-accent-cse/40 bg-accent-cse/14 text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

/** Tag in JetBrains Mono caps, 8 px radius: course codes, ECTS, terms, status. Status variants are text with a coloured dot; `hcai`/`mmc`/`as`/`cse` tint the tag with one study line, `neutral` is plain glass. */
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
