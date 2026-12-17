"use client";

import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { ConfirmCheck } from "./confirm-check";

/**
 * Button to progress (T16, guidelines §1.3): while `pending`, the button's own pill flattens into a progress bar in the
 * same place (determinate with `value` 0–1, indeterminate without; never a fake percentage), then grows back into the
 * button and confirms with a drawn check and a pulse when `done`. The parent owns the state (e.g. `useTransition` +
 * `useConfirm`). Stays focusable while pending (`aria-disabled`, `aria-busy`); a status region announces pending/done.
 *
 * CSS hooks: `.progress-button`, `data-state` (idle|pending|done), `--p` (0–1) on `.pb-bar`, `--pb-color` (the pill colour).
 */
export function ProgressButton({
  pending,
  done = false,
  value,
  onClick,
  children,
  pendingLabel,
  doneLabel,
  tone = "primary",
  type = "button",
  disabled,
  className = "",
}: {
  pending: boolean;
  done?: boolean;
  /** Real progress 0–1; omit for indeterminate. */
  value?: number | null;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
  /** Announced and used as the bar's name, e.g. "Importing". */
  pendingLabel: string;
  /** Shown with the check and announced, e.g. "Imported". */
  doneLabel: string;
  tone?: "primary" | "secondary";
  type?: "button" | "submit";
  /** Not while pending (it stays focusable then): for when the action can't run at all. */
  disabled?: boolean;
  className?: string;
}) {
  const state = pending ? "pending" : done ? "done" : "idle";
  const v = value != null && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
  return (
    <>
      <button
        type={type}
        disabled={disabled}
        aria-busy={pending || undefined}
        aria-disabled={pending || undefined}
        data-state={state}
        data-tone={tone}
        data-done={state === "done" ? "" : undefined}
        className={`progress-button confirm-host disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
        onClick={(e) => {
          if (pending) e.preventDefault();
          else onClick?.(e);
        }}
      >
        <span className="pb-track" aria-hidden>
          <span
            className="pb-bar"
            data-indeterminate={v === null ? "" : undefined}
            style={v === null ? undefined : ({ "--p": v } as CSSProperties)}
          />
        </span>
        <span className="pb-label">{children}</span>
        <span className="pb-done" aria-hidden>
          <ConfirmCheck />
          {doneLabel}
        </span>
      </button>
      {/* Outside the button: a button's children are presentational, so a progressbar inside it would not be exposed. */}
      {pending && v !== null && (
        <span role="progressbar" aria-label={pendingLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className="sr-only" />
      )}
      <span role="status" className="sr-only">
        {pending ? pendingLabel : done ? doneLabel : ""}
      </span>
    </>
  );
}
