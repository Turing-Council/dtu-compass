"use client"

import { Select } from "@base-ui/react/select"
import { ChevronDown } from "lucide-react"
import { useId, useRef, useState } from "react"
import { useMedia, WIDE } from "@/components/motion/use-media"
import { Window } from "@/components/ui/dialog"
import { FIELD_BOX, FieldFrame, type FrameProps } from "@/components/ui/input"
import { FLOAT, ROW, rowLook, RowWords } from "@/components/ui/menu"
import { moveFocus } from "@/lib/arrow-keys"
import type { SelectOption } from "@/lib/select-options"

/** The box of a select: like a field, but it grows, because long names wrap and are never cut. */
export const SELECT_BOX = `${FIELD_BOX} group/select flex min-h-11 cursor-pointer items-center gap-2 py-2.5 text-left select-none aria-expanded:border-primary data-disabled:cursor-not-allowed data-disabled:opacity-50`
export const SelectArrow = () => <ChevronDown aria-hidden strokeWidth={1.75} className="ml-auto size-4 shrink-0 transition-transform duration-fast group-aria-expanded/select:rotate-180" />

/** One choice from a list, inside forms. Below 1024 px the list is a sheet. For many options with a search field: `SelectList`. */
export function SelectField({
  options,
  value: controlled,
  defaultValue = null,
  onValueChange,
  placeholder,
  closeLabel,
  name,
  disabled,
  ...frame
}: FrameProps & {
  options: readonly SelectOption[]
  /** `null`: nothing chosen yet, the `placeholder` shows. */
  value?: string | null
  defaultValue?: string | null
  onValueChange?: (value: string) => void
  placeholder: string
  closeLabel: string
  name?: string
  disabled?: boolean
}) {
  const id = useId()
  const wide = useMedia(WIDE)
  const [own, setOwn] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const value = controlled === undefined ? own : controlled
  const chosen = options.find((o) => o.value === value)
  const choose = (next: string) => {
    setOwn(next)
    onValueChange?.(next)
  }
  return (
    <FieldFrame id={id} labelId={`${id}-label`} {...frame}>
      <Select.Root value={value} onValueChange={(v) => v !== null && choose(v)} open={open && wide} onOpenChange={setOpen} name={name} disabled={disabled} modal={false}>
        <Select.Trigger
          ref={button}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-describedby={frame.error || frame.help ? `${id}-help` : undefined}
          aria-invalid={frame.error ? true : undefined}
          className={SELECT_BOX}
        >
          <span id={`${id}-value`} className="min-w-0 [overflow-wrap:anywhere]">
            {chosen?.label ?? placeholder}
          </span>
          <SelectArrow />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner alignItemWithTrigger={false} sideOffset={6} collisionPadding={8} className="z-50 outline-none">
            <Select.Popup className={`${FLOAT} max-h-(--available-height) w-(--anchor-width) min-w-60 p-2`}>
              <Select.List aria-label={frame.label}>
                {options.map((o) => (
                  <Select.Item key={o.value} value={o.value} className={`${ROW} ${rowLook({ selected: o.value === value })} ${o.value === value ? "data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-ring" : ""}`}>
                    <RowWords label={o.label} detail={o.detail} selected={o.value === value} />
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
      <Window
        kind="sheet"
        open={open && !wide}
        onOpenChange={setOpen}
        title={frame.label}
        closeLabel={closeLabel}
        initialFocus={() => list.current?.querySelector<HTMLElement>("[aria-selected=true]") ?? list.current?.querySelector<HTMLElement>("[role=option]")}
        finalFocus={button}
        contentClassName="gap-0 px-2 lg:px-2"
      >
        <div ref={list} role="listbox" aria-label={frame.label} onKeyDown={(e) => moveFocus(e, "[role=option]")}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              onClick={() => {
                choose(o.value)
                setOpen(false)
              }}
              className={`${ROW} ${rowLook({ selected: o.value === value })} min-h-12`}
            >
              <RowWords label={o.label} detail={o.detail} selected={o.value === value} />
            </button>
          ))}
        </div>
      </Window>
    </FieldFrame>
  )
}
