import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Glass text input, 8 px radius. 16 px text so iOS doesn't zoom; 44 px tall on touch screens (an input can't carry a hit-pad pseudo-element); border meets 3:1 against the page (UX-01).
 * A native <input> (no Base UI Field wiring needed yet), so it adds no client JS.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "glass h-10 pointer-coarse:min-h-11 w-full min-w-0 rounded-md border border-input px-3 py-1 text-body text-card-foreground transition-colors placeholder:text-muted-foreground focus-visible:border-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive [&::-webkit-search-cancel-button]:hidden",
        className
      )}
      {...props}
    />
  )
}

export { Input }
