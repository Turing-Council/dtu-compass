import { Check, Minus } from "lucide-react"
import type { ComponentProps } from "react"

/**
 * A native checkbox in our look: 20 px, 24 px for fingers. Put it in a <label> that is the press target (`CheckboxRow` in
 * components/filters.tsx does). `mixed`: some of what stands under it is chosen; only from client code (it sets a DOM property).
 */
export function Checkbox({ mixed, className = "", ...props }: Omit<ComponentProps<"input">, "type"> & { mixed?: boolean }) {
  return (
    <span className={`relative inline-grid size-(--checkbox) shrink-0 place-items-center text-primary-foreground ${className}`}>
      <input
        type="checkbox"
        ref={mixed === undefined ? undefined : (el) => void (el && (el.indeterminate = mixed))}
        className="peer absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-xs border-[1.5px] border-input bg-field transition-colors checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary disabled:not-checked:not-indeterminate:border-border-strong disabled:not-checked:not-indeterminate:bg-muted disabled:checked:opacity-45 disabled:indeterminate:opacity-45 forced-colors:appearance-auto"
        {...props}
      />
      <Check aria-hidden strokeWidth={2} className="pointer-events-none relative hidden size-4 peer-checked:block peer-indeterminate:hidden forced-colors:hidden!" />
      <Minus aria-hidden strokeWidth={2} className="pointer-events-none absolute hidden size-4 peer-indeterminate:block forced-colors:hidden!" />
    </span>
  )
}
