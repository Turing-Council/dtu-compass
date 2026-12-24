"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/** A long text that starts short: the rest opens in its place. `wide`, `narrow`: whether it is long on a computer, on a phone. */
export function ReadMore({ wide, narrow, text, aria, children }: { wide: boolean; narrow: boolean; text: string; aria: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const all = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) all.current?.focus({ preventScroll: true }); // the button is gone: the focus goes on with the text
  }, [open]);
  if (!wide && !narrow) return children;
  if (open)
    return (
      <div ref={all} tabIndex={-1} className="outline-none">
        {children}
      </div>
    );
  return (
    <div className="flex flex-col items-start gap-2">
      <div className={`${narrow ? "max-lg:line-clamp-4" : ""} ${wide ? "lg:line-clamp-6" : ""} print:line-clamp-none`}>{children}</div>
      <button type="button" aria-label={aria} onClick={() => setOpen(true)} className={`hit-pad rounded-xs text-button text-link underline-offset-4 hover:underline print:hidden ${wide ? "" : "lg:hidden"} ${narrow ? "" : "max-lg:hidden"}`}>
        {text}
      </button>
    </div>
  );
}
