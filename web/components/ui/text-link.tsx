import Link from "next/link"
import type { ComponentProps, ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * A link in words. `underlined` inside running text, `plain` where it stands alone. Start icon for going back, end icon
 * for going on or leaving the site; pass lucide icons, they get the right size here.
 */
export function TextLink({
  kind = "plain",
  size = "md",
  startIcon,
  endIcon,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { kind?: "plain" | "underlined"; size?: "md" | "sm"; startIcon?: ReactNode; endIcon?: ReactNode }) {
  return (
    <Link
      className={cn(
        "hit-pad inline-flex items-center gap-1 rounded-xs text-link underline-offset-4 [&_svg]:shrink-0",
        size === "md" ? "text-button [&_svg]:size-5" : "text-detail font-semibold [&_svg]:size-4",
        kind === "underlined" ? "underline hover:no-underline" : "hover:underline",
        className,
      )}
      {...props}
    >
      {startIcon}
      {children}
      {endIcon}
    </Link>
  )
}
