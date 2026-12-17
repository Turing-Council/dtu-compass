"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useState } from "react";

/**
 * On/off switch with toggle squash (T11, guidelines §2.4): the knob stretches (scaleX ~1.25) while it travels and
 * lands round; pressing widens it before release. Transform only. Base UI Switch (role="switch", hidden input for
 * forms, Space toggles), rendered as a native <button> so a wrapping <label> names it (a span with role="switch" would
 * only be toggled by the label, not named by it). Label it: wrap in a <label>, or pass `aria-label` / `aria-labelledby`.
 * Use for real on/off settings (e.g. "Show summer"); form checkboxes stay checkboxes.
 *
 * CSS hooks: `.switch`, `.switch-thumb`, Base UI's `data-checked` / `data-unchecked`, and `data-moved` (set after the
 * first toggle, so the squash never plays on page load).
 */
export function Switch({ className = "", onCheckedChange, ...props }: SwitchPrimitive.Root.Props & { className?: string }) {
  const [moved, setMoved] = useState(false);
  return (
    <SwitchPrimitive.Root
      nativeButton
      render={<button type="button" />}
      {...props}
      data-moved={moved ? "" : undefined}
      className={`switch ${className}`}
      onCheckedChange={(checked, details) => {
        setMoved(true);
        onCheckedChange?.(checked, details);
      }}
    >
      <SwitchPrimitive.Thumb className="switch-thumb" />
    </SwitchPrimitive.Root>
  );
}
