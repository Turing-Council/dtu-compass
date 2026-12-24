"use client";

import { X } from "lucide-react";

/** The cross in a search field that is a plain form: empties the field beside it. Put it after an input with `peer` and a placeholder: it leaves when the field is empty. */
export function ClearField({ label, className = "" }: { label: string; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        const input = e.currentTarget.parentElement?.querySelector("input");
        if (!input) return;
        input.value = "";
        input.focus();
      }}
      className={`tactile-sm inline-flex size-11 items-center justify-center rounded-md peer-placeholder-shown:hidden lg:size-9 ${className}`}
    >
      <X aria-hidden strokeWidth={1.75} className="size-5" />
    </button>
  );
}
