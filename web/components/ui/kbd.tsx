import type { ComponentProps } from "react"

/** A keyboard key ("⌘K", "Esc"). Hidden on small screens: there is no keyboard to press. */
export function Kbd({ className = "", ...props }: ComponentProps<"kbd">) {
  return <kbd className={`hidden shrink-0 rounded-xs bg-muted px-1.5 py-0.5 text-tiny text-muted-foreground lg:inline-block ${className}`} {...props} />
}
