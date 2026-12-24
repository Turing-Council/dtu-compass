import { ChevronDown } from "lucide-react"
import { FIELD_BOX } from "@/components/ui/field-box"

// Split from select-field.tsx, so a page can have a field that looks like a select without loading Base UI (PERF-03).

/** The box of a select: like a field, but it grows, because long names wrap and are never cut. */
export const SELECT_BOX = `${FIELD_BOX} group/select flex min-h-11 cursor-pointer items-center gap-2 py-2.5 text-left select-none aria-expanded:border-primary data-disabled:cursor-not-allowed data-disabled:opacity-50`
export const SelectArrow = () => <ChevronDown aria-hidden strokeWidth={1.75} className="ml-auto size-4 shrink-0 transition-transform duration-fast group-aria-expanded/select:rotate-180" />
