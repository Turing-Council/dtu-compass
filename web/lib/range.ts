/** The two ends of a number filter. `null` = that end is open ("Any"). */
export type RangeValue = { min: number | null; max: number | null };

export type RangeHandles = "two" | "at-most" | "at-least";

/** Steps like 0.1 are not exact in binary: keep as many decimals as the step has. */
const round = (n: number, step: number) => Number(n.toFixed((String(step).split(".")[1] ?? "").length));

/** Moves one handle: it stays on the scale and never passes the other one. A handle at its own end of the scale is open. */
export function moveHandle(value: RangeValue, handle: "min" | "max", to: number, scale: { min: number; max: number; step: number }): RangeValue {
  const { min, max, step } = scale;
  const n = round(Math.min(max, Math.max(min, to)), step);
  if (handle === "min") {
    const v = Math.min(n, value.max ?? max);
    return { ...value, min: v <= min ? null : v };
  }
  const v = Math.max(n, value.min ?? min);
  return { ...value, max: v >= max ? null : v };
}

/** Where `n` stands on the scale, 0 to 1. */
export function rangePart(n: number, min: number, max: number): number {
  return max > min ? Math.min(1, Math.max(0, (n - min) / (max - min))) : 0;
}
