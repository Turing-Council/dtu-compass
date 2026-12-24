import { CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";

const LOOK = {
  info: ["bg-good-surface text-good-text", Info],
  warning: ["bg-check-surface text-check-text", TriangleAlert],
  problem: ["bg-bad-surface text-bad-text", CircleAlert],
  neutral: ["bg-muted text-foreground", Info],
} as const;

/**
 * A message that stays on the page until it is solved or closed. Show it where the choice is made, not at the bottom.
 * `title` says it, `children` explain it, `action` solves it and `otherAction` is the second way out (small underlined
 * `TextLink`s, or buttons that look like them). On a phone the actions stand under the text.
 * `onClose` (client code only) needs `closeLabel`. A banner that appears after a press: `role="status"`, a problem `role="alert"`.
 */
export function Banner({
  tone = "info",
  title,
  children,
  action,
  otherAction,
  onClose,
  closeLabel,
  role,
  className = "",
}: {
  tone?: keyof typeof LOOK;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  otherAction?: ReactNode;
  role?: "status" | "alert";
  className?: string;
} & ({ onClose: () => void; closeLabel: string } | { onClose?: undefined; closeLabel?: undefined })) {
  const [colour, Icon] = LOOK[tone];
  return (
    <div role={role} className={`flex items-start gap-3 rounded-[0.625rem] px-4 py-3.5 text-detail ${colour} ${className}`}>
      <Icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-x-5 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 [overflow-wrap:anywhere]">
          <p className="font-semibold">{title}</p>
          {children && <div>{children}</div>}
        </div>
        {(action || otherAction) && (
          <div className="flex flex-wrap items-center gap-x-5 max-lg:-mb-3.5 max-lg:min-h-11">
            {action}
            {otherAction}
          </div>
        )}
      </div>
      {onClose && (
        <button type="button" aria-label={closeLabel} onClick={onClose} className="hit-pad inline-flex size-5 shrink-0 items-center justify-center rounded-xs">
          <X aria-hidden strokeWidth={1.75} className="size-5" />
        </button>
      )}
    </div>
  );
}
