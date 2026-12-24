"use client"

import { Menu as M } from "@base-ui/react/menu"
import { Check } from "lucide-react"
import Link from "next/link"
import { cloneElement, createContext, type ReactElement, type ReactNode, use, useId, useRef, useState } from "react"
import { useMedia, WIDE } from "@/components/motion/use-media"
import { Window } from "@/components/ui/dialog"
import { moveFocus } from "@/lib/arrow-keys"

/** The floating box of a menu, a select and a select list. */
export const FLOAT =
  "origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-xl border border-border-float bg-popover text-popover-foreground shadow-high outline-none transition-[opacity,scale] duration-fast data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-98 data-starting-style:opacity-0"

/** One row, also of a select and a select list. The row under the pointer or the arrow keys has `data-highlighted`. */
export const ROW =
  "flex min-h-(--control-md) w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-body outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
export const rowLook = ({ selected, danger, disabled }: { selected?: boolean; danger?: boolean; disabled?: boolean }) =>
  disabled ? "cursor-not-allowed text-muted-foreground" : `${selected ? "bg-accent font-semibold hover:bg-accent" : "hover:bg-muted data-highlighted:bg-muted"} ${danger ? "text-bad-text" : ""}`

/** What stands in a row: the name, a smaller second line, and a tick when it is chosen. */
export function RowWords({ label, detail, selected }: { label: ReactNode; detail?: ReactNode; selected?: boolean }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
        <span>{label}</span>
        {detail && <span className="text-small font-normal text-muted-foreground">{detail}</span>}
      </span>
      {selected && <Check aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-link" />}
    </>
  )
}

/** Set inside a sheet: closes it. `null` in a floating menu, where Base UI does that. */
const SheetClose = createContext<(() => void) | null>(null)

/**
 * A list of actions or choices. Arrow keys move, Enter chooses, Esc closes, and the focus goes back to the button.
 * Below 1024 px the same rows stand in a sheet from the bottom with `title` over them (a floating menu has it as its name,
 * and shows it too when it `asks` something: "Move 02561 to"). `text`: one line under that title. Rows that `stay` may put
 * other rows in their place: move the focus to one of them then.
 */
export function Menu({
  trigger,
  title,
  text,
  asks,
  closeLabel,
  align = "start",
  defaultOpen = false,
  onOpenChange,
  children,
}: {
  trigger: ReactElement
  title: string
  text?: string
  asks?: boolean
  closeLabel: string
  align?: "start" | "center" | "end"
  /** For a menu that is loaded at the first press of its button. */
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}) {
  const wide = useMedia(WIDE)
  const [open, set] = useState(defaultOpen)
  const setOpen = (next: boolean) => {
    set(next)
    onOpenChange?.(next)
  }
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  return (
    <>
      <M.Root open={open && wide} onOpenChange={setOpen} modal={false}>
        <M.Trigger ref={button} render={trigger} />
        <M.Portal>
          <M.Positioner align={align} sideOffset={6} collisionPadding={8} className="z-50 outline-none">
            <M.Popup aria-label={title} className={`${FLOAT} max-h-(--available-height) w-74 max-w-[calc(100vw-1rem)] p-2`}>
              {asks && (
                <div className="flex flex-col gap-0.5 px-2.5 pt-1.5 pb-2">
                  <p className="text-detail font-semibold">{title}</p>
                  {text && <p className="text-small text-muted-foreground">{text}</p>}
                </div>
              )}
              {children}
            </M.Popup>
          </M.Positioner>
        </M.Portal>
      </M.Root>
      <Window
        kind="sheet"
        open={open && !wide}
        onOpenChange={setOpen}
        title={title}
        text={text}
        closeLabel={closeLabel}
        initialFocus={() => list.current?.querySelector<HTMLElement>("[role^=menuitem]")}
        finalFocus={button}
        contentClassName="gap-0 px-2 lg:px-2"
      >
        <SheetClose value={() => setOpen(false)}>
          <div ref={list} role="menu" aria-label={title} onKeyDown={(e) => moveFocus(e, "[role^=menuitem]")}>
            {children}
          </div>
        </SheetClose>
      </Window>
    </>
  )
}

/**
 * One row. `selected` (true or false) makes it one of a set of choices, with a tick on the chosen one. A `disabled` row says
 * why in its `detail` instead of going silent. `danger` is only for deleting. `href` makes it a link; with `newTab` to another
 * site, in a new tab (say so in the label). `stay`: the menu stays open after it.
 */
export function MenuItem({
  icon,
  label,
  detail,
  endText,
  selected,
  disabled,
  danger,
  href,
  stay,
  newTab,
  onSelect,
}: {
  icon?: ReactNode
  label: ReactNode
  detail?: ReactNode
  endText?: ReactNode
  selected?: boolean
  disabled?: boolean
  danger?: boolean
  href?: string
  stay?: boolean
  newTab?: boolean
  onSelect?: () => void
}) {
  // Another site is a plain link: next/link has nothing to fetch there.
  const link = newTab ? <a href={href} target="_blank" rel="noopener" /> : <Link href={href ?? ""} />
  const close = use(SheetClose)
  const look = `${ROW} ${rowLook({ selected, danger, disabled })}`
  const inside = (
    <>
      {icon && <span className="flex shrink-0 [&_svg]:size-5">{icon}</span>}
      <RowWords label={label} detail={detail} />
      {endText && <span className="shrink-0 text-small font-normal text-muted-foreground">{endText}</span>}
      {selected && <Check aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-link" />}
    </>
  )
  const role = selected === undefined ? "menuitem" : "menuitemradio"
  const shared = { role, "aria-checked": selected }
  if (close) {
    const press = () => {
      if (disabled) return
      if (!stay) close()
      onSelect?.()
    }
    const row = { ...shared, "aria-disabled": disabled || undefined, onClick: press, className: `${look} min-h-12` }
    return href && !disabled ? (
      cloneElement(link, row, inside)
    ) : (
      <button type="button" {...row}>
        {inside}
      </button>
    )
  }
  return href && !disabled ? (
    <M.LinkItem closeOnClick render={link} onClick={onSelect} className={look}>
      {inside}
    </M.LinkItem>
  ) : (
    <M.Item {...shared} disabled={disabled} closeOnClick={!stay} onClick={onSelect} className={look}>
      {inside}
    </M.Item>
  )
}

/** A line between groups of rows. */
export function MenuDivider() {
  return <div role="separator" className="my-1 h-px bg-border" />
}

/** Rows with a small title over them ("Your plans"). */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id}>
      <div id={id} className="px-2.5 py-1.5 text-small font-semibold text-muted-foreground">
        {label}
      </div>
      {children}
    </div>
  )
}
