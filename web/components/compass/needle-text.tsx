import type { ReactNode } from "react";

/**
 * Says in words what the needle points at. The dial is hidden from screen readers, so this is the whole message: a polite
 * live region that is read out when the results change. The course is a link; the list of results is the keyboard's way in.
 */
export function NeedleText({ lead, code, title, href, children }: { lead: string; code: string; title: string | null; href: string; children?: ReactNode }) {
  return (
    <div aria-live="polite" aria-atomic className="text-body">
      <p className="text-muted-foreground">{`${lead} `}</p>
      <p>
        <a href={href} className="underline underline-offset-4">
          <span className="font-semibold tabular-nums">{code}</span> {title}
        </a>
      </p>
      {children}
    </div>
  );
}
