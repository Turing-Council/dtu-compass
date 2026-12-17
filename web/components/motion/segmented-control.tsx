"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { type CSSProperties, type ReactNode, useState } from "react";

export type Segment<T extends string> = { value: T; label: ReactNode };

/**
 * A segmented control for two to four options (T14): radio semantics (Base UI RadioGroup: arrow keys move and select,
 * one tab stop, a hidden input when `name` is set), equal-width segments, and a pill that glides to the checked one,
 * leading edge first (transform only). The pill's place comes from the value, so it is right in the server HTML too.
 *
 * CSS hooks: `.segmented`, `--i` / `--n` (checked index / count), `.segmented-pill`, `.segmented-bar[data-dir]`.
 */
export function SegmentedControl<T extends string>({
  options,
  value: controlled,
  defaultValue,
  onValueChange,
  name,
  className = "",
  ...aria
}: {
  options: readonly Segment<T>[];
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  name?: string;
  className?: string;
} & ({ "aria-label": string } | { "aria-labelledby": string })) {
  const [own, setOwn] = useState<T>(defaultValue ?? options[0].value);
  const value = controlled ?? own;
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  // Direction of the last move, whoever changed the value (a click here or the parent): adjusted during render.
  const [last, setLast] = useState({ i, dir: null as "left" | "right" | null });
  if (last.i !== i) setLast({ i, dir: i > last.i ? "right" : "left" });
  const dir = last.dir;
  return (
    <RadioGroup
      {...aria}
      name={name}
      value={value}
      onValueChange={(v) => {
        const next = v as T;
        setOwn(next);
        onValueChange?.(next);
      }}
      className={`segmented ${className}`}
      style={{ "--i": i, "--n": options.length } as CSSProperties}
    >
      <span className="segmented-pill" aria-hidden>
        <span key={value} className="segmented-bar" data-dir={dir ?? undefined} />
      </span>
      {options.map((o) => (
        <Radio.Root key={o.value} value={o.value} className="segmented-option">
          {o.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
