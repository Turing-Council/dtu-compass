"use client"

import { Combobox } from "@base-ui/react/combobox"
import { Search } from "lucide-react"
import { useId, useRef, useState } from "react"
import { useMedia, WIDE } from "@/components/motion/use-media"
import { Window } from "@/components/ui/dialog"
import { FIELD_BOX, FieldFrame, type FrameProps } from "@/components/ui/input"
import { FLOAT, ROW, rowLook, RowWords } from "@/components/ui/menu"
import { SELECT_BOX, SelectArrow } from "@/components/ui/select-field"
import { filterOptions, type SelectOption } from "@/lib/select-options"

/**
 * One choice from many, with a search field over the list. Typing filters the names, arrow keys move, Enter chooses, Esc
 * closes. An option with `always` stands last, below a line, whatever is typed ("Another programme or exchange").
 * Below 1024 px it is a sheet.
 */
export function SelectList({
  options,
  value: controlled,
  defaultValue = null,
  onValueChange,
  placeholder,
  searchLabel,
  nothingFound,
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
  /** Name and placeholder of the search field: "Search programmes". */
  searchLabel: string
  /** What stands in the list when no name fits, and what is known. */
  nothingFound: string
  closeLabel: string
  name?: string
  disabled?: boolean
}) {
  const id = useId()
  const wide = useMedia(WIDE)
  const [own, setOwn] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const show = (next: boolean) => {
    setOpen(next)
    if (!next) setQuery("")
  }
  const button = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const value = controlled === undefined ? own : controlled
  const chosen = options.find((o) => o.value === value) ?? null
  const { found, always } = filterOptions(options, query)
  const row = (o: SelectOption) => (
    <Combobox.Item
      key={o.value}
      value={o}
      onClick={wide ? undefined : () => show(false)}
      className={`${ROW} ${rowLook({ selected: o === chosen })} ${o === chosen ? "data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-ring" : ""} max-lg:min-h-11`}
    >
      <RowWords label={o.label} detail={o.detail} selected={o === chosen} />
    </Combobox.Item>
  )
  const inside = (
    <>
      <div className="relative shrink-0 px-4 pt-1 pb-2 lg:px-3 lg:pt-3">
        <Search aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-1 left-7 h-(--control-md) w-5 text-muted-foreground lg:top-3 lg:left-6" />
        <Combobox.Input ref={search} aria-label={searchLabel} placeholder={searchLabel} className={`${FIELD_BOX} h-(--control-md) pl-10`} />
      </div>
      <Combobox.Status className="px-5 py-2 text-detail text-muted-foreground empty:hidden">{found.length === 0 ? nothingFound : null}</Combobox.Status>
      <Combobox.List aria-label={frame.label} className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-2 max-lg:pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]">
        {found.map(row)}
        {always.length > 0 && <div aria-hidden className="my-1 h-px bg-border" />}
        {always.map(row)}
      </Combobox.List>
    </>
  )
  const trigger = {
    ref: button,
    "aria-labelledby": `${id}-label ${id}-value`,
    "aria-describedby": frame.error || frame.help ? `${id}-help` : undefined,
    "aria-invalid": frame.error ? true : undefined,
    className: SELECT_BOX,
    children: (
      <>
        <span id={`${id}-value`} className="min-w-0 [overflow-wrap:anywhere]">
          {chosen?.label ?? placeholder}
        </span>
        <SelectArrow />
      </>
    ),
  }
  return (
    <FieldFrame id={id} labelId={`${id}-label`} {...frame}>
      <Combobox.Root
        items={options}
        filteredItems={[...found, ...always]}
        value={chosen}
        onValueChange={(o) => {
          if (!o) return
          setOwn(o.value)
          onValueChange?.(o.value)
        }}
        itemToStringLabel={(o) => o.label}
        itemToStringValue={(o) => o.value}
        isItemEqualToValue={(a, b) => a.value === b.value}
        inputValue={query}
        onInputValueChange={setQuery}
        open={open}
        onOpenChange={(next) => {
          if (wide) show(next)
        }}
        inline={!wide}
        autoHighlight
        name={name}
        disabled={disabled}
      >
        {/* In the sheet the list is part of the window (`inline`), and then Combobox.Trigger opens nothing. */}
        {wide ? <Combobox.Trigger {...trigger} /> : <button type="button" disabled={disabled} data-disabled={disabled || undefined} aria-haspopup="dialog" aria-expanded={open} onClick={() => show(true)} {...trigger} />}
        {wide ? (
          <Combobox.Portal>
            <Combobox.Positioner align="start" sideOffset={6} collisionPadding={8} className="z-50 outline-none">
              <Combobox.Popup aria-label={frame.label} className={`${FLOAT} flex max-h-[min(var(--available-height),30rem)] w-(--anchor-width) max-w-(--available-width) min-w-118 flex-col overflow-hidden`}>
                {inside}
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        ) : (
          <Window kind="sheet" open={open} onOpenChange={show} title={frame.label} closeLabel={closeLabel} initialFocus={search} finalFocus={button} contentClassName="gap-0 overflow-hidden p-0 max-lg:pb-0 lg:p-0">
            {inside}
          </Window>
        )}
      </Combobox.Root>
    </FieldFrame>
  )
}
