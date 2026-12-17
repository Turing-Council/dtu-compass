"use client";

import { type ReactNode, useState } from "react";
import { LiquidIcon } from "./liquid-icon";

/**
 * A save/like/pin toggle with a liquid reaction (T20): squash and fill on, drain off. A real toggle button
 * (`aria-pressed`); the `label` is its accessible name and stays the same in both states (the pressed state is announced).
 * For server-rendered links, use LiquidIcon and set `data-on` / `data-pop` from the island instead.
 */
export function LiquidToggle({
  pressed,
  onPressedChange,
  label,
  icon,
  filled,
  className = "",
  children,
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  label: string;
  icon: ReactNode;
  filled: ReactNode;
  className?: string;
  /** Optional visible text next to the icon. */
  children?: ReactNode;
}) {
  const [pop, setPop] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={children ? undefined : label}
      className={`liquid ${className}`}
      data-on={pressed ? "" : undefined}
      data-pop={pop ? "" : undefined}
      onAnimationEnd={() => setPop(false)}
      onClick={() => {
        setPop(!pressed);
        onPressedChange(!pressed);
      }}
    >
      <LiquidIcon icon={icon} filled={filled} />
      {children}
    </button>
  );
}
