import type { ComponentProps, ReactNode } from "react"
import { keepTimes } from "@/components/keep-times"

/**
 * One of a few choices that should all stay visible, with an optional second line. A native radio: give the rows of one
 * question the same `name` and put them in a <fieldset> with a <legend>. The arrow keys then move between them.
 */
export function RadioRow({ label, detail, className = "", ...props }: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; detail?: ReactNode }) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-md border border-input p-3 transition-colors has-checked:border-primary has-disabled:cursor-not-allowed has-disabled:opacity-50 ${className}`}
    >
      <span className="relative inline-grid size-(--checkbox) shrink-0 place-items-center">
        <input
          type="radio"
          className="peer absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-full border-[1.5px] border-input bg-field checked:border-primary forced-colors:appearance-auto"
          {...props}
        />
        <span aria-hidden className="pointer-events-none relative hidden size-1/2 rounded-full bg-primary peer-checked:block forced-colors:hidden!" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-body font-semibold">{label}</span>
        {detail && <span className="text-detail text-muted-foreground">{keepTimes(detail)}</span>}
      </span>
    </label>
  )
}
