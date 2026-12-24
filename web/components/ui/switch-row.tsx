import { Switch } from "@/components/motion/switch"
import { type ComponentProps, type ReactNode, useId } from "react"

/**
 * A switch with its words; the whole row can be pressed. The detail says what the switch does right now, for example which
 * lines are hidden. A long label wraps beside the switch. On a phone the switch stands on the right and the row is 44 px high.
 */
export function SwitchRow({ label, detail, className = "", ...props }: ComponentProps<typeof Switch> & { label: ReactNode; detail?: ReactNode }) {
  const id = useId()
  return (
    <label
      className={`grid min-h-11 cursor-pointer grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-0.5 has-data-disabled:cursor-not-allowed lg:min-h-0 lg:w-fit lg:grid-cols-[auto_minmax(0,1fr)] ${className}`}
    >
      <Switch aria-labelledby={id} aria-describedby={detail ? `${id}-detail` : undefined} {...props} className="max-lg:order-1" />
      <span id={id} className="min-w-0 text-body font-medium [overflow-wrap:anywhere]">{label}</span>
      {detail && <span id={`${id}-detail`} className="text-detail text-muted-foreground order-2 col-span-2">{detail}</span>}
    </label>
  )
}
