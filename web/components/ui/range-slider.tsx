"use client"

import { type CSSProperties, useId } from "react"
import { moveHandle, type RangeHandles, rangePart, type RangeValue } from "@/lib/range"

/**
 * A number filter on one or two native range inputs. `two` handles for a range; `at-most` or `at-least` where only one end
 * can be set. A handle at its own end of the scale is open: its value is `null`.
 * `valueText` is the chosen range in words ("Light to normal", "4.0 or more", "Any"); `stepText` names one step for screen readers.
 * With `names`, hidden inputs send the set ends with a form.
 */
export function RangeSlider({
  label,
  lowEnd,
  highEnd,
  handles = "two",
  min,
  max,
  step = 1,
  value,
  onValueChange,
  valueText,
  stepText = String,
  handleLabels,
  names,
  disabled,
}: {
  label: string
  /** The words under the two ends, "Light" and "Heavy". */
  lowEnd: string
  highEnd: string
  handles?: RangeHandles
  min: number
  max: number
  step?: number
  value: RangeValue
  onValueChange: (value: RangeValue) => void
  valueText: string
  stepText?: (n: number) => string
  /** With two handles each needs its own name: "Lowest workload", "Highest workload". */
  handleLabels?: { min: string; max: string }
  names?: { min?: string; max?: string }
  disabled?: boolean
}) {
  const id = useId()
  const low = value.min ?? min
  const high = value.max ?? max
  const set = value.min !== null || value.max !== null
  const from = handles === "at-most" ? 0 : rangePart(low, min, max)
  const to = handles === "at-least" ? 1 : rangePart(high, min, max)
  const shown = handles === "two" ? (["min", "max"] as const) : handles === "at-most" ? (["max"] as const) : (["min"] as const)
  return (
    <div role="group" aria-disabled={disabled || undefined} aria-labelledby={id} className={`flex min-w-0 flex-col ${disabled ? "opacity-50" : ""}`}>
      <div className="flex items-baseline justify-between gap-3 text-detail">
        <span id={id} className="min-w-0 font-semibold">
          {label}
        </span>
        <span className={set ? "text-link" : "text-muted-foreground"}>{valueText}</span>
      </div>
      <div className="range-slider" data-set={set || undefined} data-handles={handles} style={{ "--from": from, "--to": to } as CSSProperties}>
        {shown.map((h) => (
          <input
            key={h}
            type="range"
            aria-label={handleLabels?.[h] ?? label}
            aria-valuetext={stepText(h === "min" ? low : high)}
            min={min}
            max={max}
            step={step}
            value={h === "min" ? low : high}
            disabled={disabled}
            onChange={(e) => onValueChange(moveHandle(value, h, e.target.valueAsNumber, { min, max, step }))}
            // Both handles at the top end: the lower one has to lie on top, or neither could move.
            className={h === "min" && low >= high ? "z-2" : undefined}
          />
        ))}
      </div>
      <div aria-hidden className="flex justify-between gap-3 text-small text-muted-foreground">
        <span>{lowEnd}</span>
        <span>{highEnd}</span>
      </div>
      {shown.map((h) => names?.[h] && value[h] !== null && <input key={h} type="hidden" name={names[h]} value={value[h]} />)}
    </div>
  )
}
