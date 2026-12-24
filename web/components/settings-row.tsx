import type { ReactNode } from "react";

/**
 * One setting: what it is, what it does, and its control on the right. On a phone a button goes under the text and fills the
 * width; a link (`inline`) stays on the right. A dangerous one always asks first (`Confirm`, or a `Window`).
 */
export function SettingsRow({ title, text, inline, children }: { title: ReactNode; text?: ReactNode; inline?: boolean; children: ReactNode }) {
  return (
    <div className={`flex border-b py-4 lg:items-center lg:justify-between lg:gap-6 ${inline ? "items-center justify-between gap-6" : "gap-3 max-lg:flex-col max-lg:[&>:last-child]:w-full"}`}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body font-semibold">{title}</p>
        {text && <p className="text-detail text-muted-foreground">{text}</p>}
      </div>
      {children}
    </div>
  );
}
