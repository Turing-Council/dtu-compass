import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { type VariantProps } from "class-variance-authority"
import { buttonVariants } from "@/components/ui/button-variants"
import { cn } from "@/lib/utils"

/** Pill button (DESIGN.md): primary is white on navy, navy on paper; secondary a glass pill; `assistant` is a deprecated alias of secondary. Presses scale to 0.97 (icon sizes 0.96); small sizes get a 44 px touch hit area. Variants: default, outline, secondary, ghost, assistant, destructive, link. */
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
