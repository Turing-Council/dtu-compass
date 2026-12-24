import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { type VariantProps } from "class-variance-authority"
import { ChevronDown, LoaderCircle } from "lucide-react"
import { buttonVariants } from "@/components/ui/button-variants"
import { cn } from "@/lib/utils"

/**
 * Button, and icon button with the `icon*` sizes (give those an `aria-label`). One `default` (primary) button per view;
 * `secondary` stands next to it, `dark` opens filters, `ghost` is for cancel and quiet actions.
 * `loading`: a spinner in place of the icon; pass the words for it as children ("Saving…"). It can't be pressed then, but keeps its focus.
 * `arrow`: a small arrow, for a button that opens a menu. An icon button that stays pressed takes `aria-pressed` and keeps its name.
 */
function Button({
  className,
  variant = "default",
  size = "default",
  icon,
  arrow,
  loading,
  disabled,
  onClick,
  type,
  children,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { icon?: React.ReactNode; arrow?: boolean; loading?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      // A press on a loading submit button must not send the form a second time.
      type={loading ? "button" : type}
      aria-busy={loading || undefined}
      disabled={disabled}
      aria-disabled={loading || (disabled && props.focusableWhenDisabled) || undefined}
      onClick={loading ? undefined : onClick}
      {...props}
    >
      {loading ? <LoaderCircle aria-hidden strokeWidth={1.75} className="animate-spin motion-reduce:animate-none" /> : icon}
      {children}
      {arrow && <ChevronDown aria-hidden strokeWidth={1.75} className="size-4" />}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
