"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Drawer } from "@base-ui/react/drawer"
import { X } from "lucide-react"
import { type ComponentProps, createContext, type ReactElement, type ReactNode, use, useRef, useState } from "react"
import { useMedia, WIDE } from "@/components/motion/use-media"
import { Button } from "@/components/ui/button"
import { useBackCloses } from "@/components/ui/use-back-closes"
import { cn } from "@/lib/utils"

type Kind = "modal" | "drawer" | "sheet"
const WindowKind = createContext<Kind>("modal")
/** Drawer is Dialog plus the swipe: a sheet needs its parts, the other two the plain ones. */
const parts = (kind: Kind) => (kind === "sheet" ? Drawer : Dialog)

const BACKDROP = "fixed inset-0 z-50 bg-scrim transition-opacity duration-base data-ending-style:opacity-0 data-starting-style:opacity-0"
const POPUP = "z-50 flex flex-col overflow-hidden border border-border-float bg-popover text-body text-popover-foreground shadow-high outline-none"
const LOOK: Record<Kind, string> = {
  modal:
    "fixed top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-130 max-w-[calc(100vw-2rem)] -translate-1/2 rounded-2xl transition-[opacity,scale] duration-base data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0",
  drawer:
    "fixed inset-y-4 right-4 w-160 max-w-[calc(100vw-2rem)] rounded-2xl transition-[opacity,translate] duration-slow data-ending-style:translate-x-8 data-ending-style:opacity-0 data-starting-style:translate-x-8 data-starting-style:opacity-0",
  sheet:
    "fixed inset-x-0 bottom-0 mx-auto max-h-[90dvh] w-full max-w-160 translate-y-(--drawer-swipe-movement-y,0px) rounded-t-2xl border-x-0 border-b-0 transition-[translate] duration-slow data-ending-style:translate-y-full data-starting-style:translate-y-full data-swiping:duration-0 data-swiping:select-none",
}

type OpenProps = {
  /** Leave out for a window that only its `trigger` opens. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** The button that opens it. Without one, the focus goes back to what had it before, or to `finalFocus`. */
  trigger?: ReactElement
}

function useOpen({ open, onOpenChange }: OpenProps) {
  const [own, setOwn] = useState(false)
  return [
    open ?? own,
    (next: boolean) => {
      setOwn(next)
      onOpenChange?.(next)
    },
  ] as const
}

type FinalFocus = ComponentProps<typeof Dialog.Popup>["finalFocus"]

/**
 * `finalFocus`, but what has the focus by the time the window is gone keeps it (UX-01): the window that a row of a sheet opened
 * while the sheet was still on its way down, or the field that was pressed next.
 */
function useReturn(to: FinalFocus) {
  const ref = useRef<HTMLDivElement>(null)
  const finalFocus: FinalFocus = (how) => {
    const now = document.activeElement
    const place = ref.current?.closest("[data-base-ui-portal]")
    if (place && now && now !== document.body && !place.contains(now)) return false
    return typeof to === "function" ? to(how) : typeof to === "object" ? (to?.current ?? null) : to
  }
  // Without one of its own Base UI looks for the place itself, and leaves the focus where it has gone.
  return { ref, finalFocus: to === undefined ? undefined : finalFocus }
}

/** Long content without a link or a field in it is a Tab stop, so the arrow keys can scroll it. Runs on every render. */
function scrollsByKey(box: HTMLDivElement | null) {
  if (!box) return
  if (box.scrollHeight > box.clientHeight && !box.querySelector("a[href], button, input, select, textarea, [tabindex]")) box.tabIndex = 0
  else box.removeAttribute("tabindex")
}

/**
 * The shell of every window: a head, a place for the content (`children`) and a foot with at most one main action
 * (`footer`, a `WindowFooter`; leave it out when a press inside does the job). `modal` stands in the middle, `drawer` on the
 * right, as high as the page. Below 1024 px both are a `sheet` from the bottom: at most 90% high and 640 px wide, and it can
 * be swiped down. The content scrolls, the head and the foot stay.
 * The focus goes to the title, and back to the button that opened it. Esc, a press outside and Close all close it. Without a
 * `closeLabel` none of them do: only when leaving would lose something for good, like a token that is shown once.
 */
export function Window({
  kind: wanted = "modal",
  title,
  text,
  closeLabel,
  footer,
  children,
  contentClassName,
  initialFocus,
  finalFocus,
  trigger,
  ...state
}: OpenProps & {
  kind?: Kind
  title: ReactNode
  /** One line under the title that explains it. */
  text?: ReactNode
  closeLabel?: string
  footer?: ReactNode
  children: ReactNode
  contentClassName?: string
  /** Something better than the title: the search field, the first row of a menu. */
  initialFocus?: ComponentProps<typeof Dialog.Popup>["initialFocus"]
  finalFocus?: FinalFocus
}) {
  const wide = useMedia(WIDE)
  const kind = wide ? wanted : "sheet"
  const [open, setOpen] = useOpen(state)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const change = (next: boolean, e: { reason: string; cancel: () => void }) => {
    if (!next && !closeLabel && e.reason !== "close-press") e.cancel()
    else setOpen(next)
  }
  const focus = { initialFocus: initialFocus ?? titleRef, ...useReturn(finalFocus) }
  const inside = (
    <WindowKind value={kind}>
      <WindowHeader title={title} text={text} closeLabel={closeLabel} titleRef={titleRef} />
      <div ref={(box) => scrollsByKey(box)} className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-1 pb-4 lg:px-6 lg:pb-6", !footer && "max-lg:pb-[calc(1rem+env(safe-area-inset-bottom,0px))]", contentClassName)}>{children}</div>
      {footer}
    </WindowKind>
  )
  // The trigger is a plain part of both, and stays the same element when the width changes.
  if (kind === "sheet")
    return (
      <Drawer.Root open={open} onOpenChange={change}>
        {trigger && <Drawer.Trigger render={trigger} />}
        <Drawer.Portal>
          <Drawer.Backdrop className={`${BACKDROP} opacity-[calc(1-var(--drawer-swipe-progress,0))]`} />
          <Drawer.Viewport className="fixed inset-0 z-50">
            <Drawer.Popup data-kind={kind} {...focus} className={cn(POPUP, LOOK.sheet)}>
              <Drawer.Content className="flex min-h-0 flex-col">{inside}</Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    )
  return (
    <Dialog.Root open={open} onOpenChange={change}>
      {trigger && <Dialog.Trigger render={trigger} />}
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP} />
        <Dialog.Popup data-kind={kind} {...focus} className={cn(POPUP, LOOK[kind])}>
          {inside}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Title and close button. */
function WindowHeader({ title, text, closeLabel, titleRef }: { title: ReactNode; text?: ReactNode; closeLabel?: string; titleRef?: React.Ref<HTMLHeadingElement> }) {
  const kind = use(WindowKind)
  const P = parts(kind)
  const sheet = kind === "sheet"
  return (
    <div className={`flex shrink-0 flex-col ${sheet ? "gap-1.5 py-2 pr-2 pl-4" : "pt-5 pr-4 pb-3 pl-6"}`}>
      {sheet && <span aria-hidden className="mx-auto h-1 w-9 shrink-0 rounded-xs bg-border-strong" />}
      <div className="flex items-start gap-3">
        <div className={`flex min-w-0 flex-1 flex-col gap-1 ${sheet ? "pt-2" : "pt-1"}`}>
          <P.Title ref={titleRef} tabIndex={-1} className={`outline-none [overflow-wrap:anywhere] ${kind === "drawer" ? "text-section" : "text-card-title"}`}>
            {title}
          </P.Title>
          {text && <P.Description className="text-detail text-muted-foreground">{text}</P.Description>}
        </div>
        {closeLabel && (
          <P.Close render={<Button variant="ghost" size="icon" aria-label={closeLabel} />}>
            <X aria-hidden strokeWidth={1.75} />
          </P.Close>
        )}
      </div>
    </div>
  )
}

/**
 * The one main action (`children`, a primary Button that says what it does: "Add 2 courses, 15 ECTS", never OK), `cancel`
 * (its words) beside it, and a short `note` on the left. In a sheet the action fills the width and Cancel is left out: Close is there.
 */
export function WindowFooter({ note, cancel, children }: { note?: ReactNode; cancel?: string; children: ReactNode }) {
  const kind = use(WindowKind)
  const P = parts(kind)
  if (kind === "sheet")
    return (
      <div className="flex shrink-0 flex-col items-center gap-2 border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] [&>[data-slot=button]]:h-(--control-lg) [&>[data-slot=button]]:w-full">
        {note && <div className="text-detail text-muted-foreground">{note}</div>}
        {children}
      </div>
    )
  return (
    <div className="flex shrink-0 items-center justify-end gap-2 border-t px-6 py-3.5">
      {note && <div className="mr-auto min-w-0 text-detail text-muted-foreground">{note}</div>}
      {cancel && <P.Close render={<Button variant="ghost" />}>{cancel}</P.Close>}
      {children}
    </div>
  )
}

/**
 * Only for things that can't be undone; everything else happens at once and offers Undo. The focus starts on the way out
 * (`cancel`), and a press outside does nothing. `action` says what happens: "Delete plan".
 */
export function Confirm({ title, children, cancel, action, onConfirm, trigger, finalFocus, ...state }: OpenProps & { title: ReactNode; children?: ReactNode; cancel: string; action: string; onConfirm: () => void; finalFocus?: ComponentProps<typeof AlertDialog.Popup>["finalFocus"] }) {
  const [open, setOpen] = useOpen(state)
  const out = useRef<HTMLButtonElement>(null)
  const back = useReturn(finalFocus)
  useBackCloses(open, () => setOpen(false))
  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      {trigger && <AlertDialog.Trigger render={trigger} />}
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP} />
        <AlertDialog.Popup initialFocus={out} {...back} className={cn(POPUP, LOOK.modal, "w-110 gap-2 overflow-y-auto p-6")}>
          <AlertDialog.Title className="text-card-title [overflow-wrap:anywhere]">{title}</AlertDialog.Title>
          {children && <AlertDialog.Description render={<div />} className="text-body text-muted-foreground">{children}</AlertDialog.Description>}
          <div className="flex flex-wrap gap-2 pt-3">
            <AlertDialog.Close ref={out} render={<Button variant="secondary" />}>
              {cancel}
            </AlertDialog.Close>
            <AlertDialog.Close render={<Button />} onClick={onConfirm}>
              {action}
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
