"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

/**
 * On/off switch: the knob slides to the other side. Base UI Switch (role="switch", hidden input for forms, Space
 * toggles), rendered as a native <button> so a wrapping <label> names it (a span with role="switch" would
 * only be toggled by the label, not named by it). Label it: wrap in a <label>, or pass `aria-label` / `aria-labelledby`.
 * Use for real on/off settings (e.g. "Show summer"); form checkboxes stay checkboxes.
 *
 * CSS hooks: `.switch`, `.switch-thumb`, Base UI's `data-checked` / `data-unchecked`.
 */
export function Switch({ className = "", ...props }: SwitchPrimitive.Root.Props & { className?: string }) {
  return (
    <SwitchPrimitive.Root nativeButton render={<button type="button" />} {...props} className={`switch ${className}`}>
      <SwitchPrimitive.Thumb className="switch-thumb" />
    </SwitchPrimitive.Root>
  );
}
