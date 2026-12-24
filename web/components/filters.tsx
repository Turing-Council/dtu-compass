import type { ComponentProps } from "react";
import { Checkbox } from "@/components/ui/checkbox";

/**
 * A filter value with how many courses it leaves; the whole row is the press target. `count` is `null` while it isn't known.
 * A value that leaves no course is disabled and stays in its place.
 */
export function CheckboxRow({ label, count = null, ...props }: ComponentProps<typeof Checkbox> & { label: string; count?: number | null }) {
  return (
    <label className="group/row flex min-h-(--control-sm) cursor-pointer items-center gap-2.5 rounded-sm py-1 text-detail hover:not-has-disabled:bg-muted has-checked:font-semibold has-disabled:cursor-not-allowed">
      <Checkbox {...props} />
      <span className="min-w-0 flex-1 group-has-disabled/row:opacity-50">{label}</span>
      {count !== null && <span className="font-normal text-muted-foreground tabular-nums group-has-disabled/row:opacity-50">{count}</span>}
    </label>
  );
}
