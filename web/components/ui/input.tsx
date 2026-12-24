import { CircleAlert } from "lucide-react"
import { type ComponentProps, type ReactNode, useId } from "react"
import { cn } from "@/lib/utils"

/** The box of everything you fill in: 16 px text on phones (iOS doesn't zoom), focus is a red line with a soft ring, an error a thicker line. */
export const FIELD_BOX =
  "w-full min-w-0 rounded-md border border-input bg-field px-3 text-control text-foreground transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring-halo focus-visible:outline-transparent disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-bad aria-invalid:px-[0.6875rem]"

/** One line. A native <input>, so it adds no client JS. With a label, help or an error use `Field`. */
function Input({ className, type, ...props }: ComponentProps<"input">) {
  return <input type={type} data-slot="input" className={cn(FIELD_BOX, "h-(--control-md) py-1 [&::-webkit-search-cancel-button]:hidden", className)} {...props} />
}

/** Several lines. */
function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(FIELD_BOX, "min-h-28 py-2.5", className)} {...props} />
}

type FrameProps = {
  label: string
  /** Read out, but not shown: only where the place already says what it is. */
  hideLabel?: boolean
  help?: ReactNode
  /** Takes the place of the help. Say what is wrong and how to fix it. */
  error?: ReactNode
}

/** Label above, help or error below. The control gets its ids from `fieldIds`. */
function FieldFrame({ id, label, hideLabel, help, error, htmlFor, labelId, children }: FrameProps & { id: string; htmlFor?: string; labelId?: string; children: ReactNode }) {
  const Label = htmlFor ? "label" : "span"
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label id={labelId} htmlFor={htmlFor} className={hideLabel ? "sr-only" : "text-detail font-semibold"}>
        {label}
      </Label>
      {children}
      {/* Always there, so an error that comes later is read out. */}
      <p id={`${id}-help`} aria-live="polite" className={cn("flex items-start gap-1.5 text-small empty:hidden", error ? "text-bad-text" : "text-muted-foreground")}>
        {error ? (
          <>
            <CircleAlert aria-hidden strokeWidth={1.75} className="mt-px size-4 shrink-0" />
            <span>{error}</span>
          </>
        ) : (
          help
        )}
      </p>
    </div>
  )
}

type FieldProps = FrameProps & { icon?: ReactNode } & (({ kind?: "line" } & ComponentProps<"input">) | ({ kind: "area" } & ComponentProps<"textarea">))

/** A text field (`kind="line"`) or a text area (`kind="area"`) with its label, and help or an error under it. */
function Field({ label, hideLabel, help, error, icon, ...rest }: FieldProps) {
  const own = useId()
  const id = rest.id ?? own
  const control = { id, "aria-invalid": error ? true : undefined, "aria-describedby": error || help ? `${id}-help` : undefined }
  return (
    <FieldFrame id={id} htmlFor={id} label={label} hideLabel={hideLabel} help={help} error={error}>
      <div className="relative">
        {icon && <span aria-hidden className="pointer-events-none absolute top-0 left-3 flex h-(--control-md) items-center text-muted-foreground [&_svg]:size-5">{icon}</span>}
        {rest.kind === "area" ? <Textarea {...omitKind(rest)} {...control} /> : <Input {...omitKind(rest)} {...control} className={cn(icon && "pl-10 aria-invalid:pl-[2.4375rem]", rest.className)} />}
      </div>
    </FieldFrame>
  )
}

function omitKind<T extends { kind?: string }>(props: T): Omit<T, "kind"> {
  const rest = { ...props }
  delete rest.kind
  return rest
}

export { Field, FieldFrame, Input, Textarea }
export type { FrameProps }
