import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A question that opens its answer: the browser's own <details>, so it works without JavaScript, find in page opens it,
 * and several can be open. The address stands on the answer: a browser opens a closed <details> when an address points
 * into it (`/faq#track`), also before React starts, so `open` may differ from the server. On paper every answer is open.
 */
export function Question({ id, question, open, children }: { id: string; question: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} suppressHydrationWarning className="group border-b print:[&::details-content]:h-auto print:[&::details-content]:[content-visibility:visible]">
      <summary className="flex cursor-pointer list-none items-start gap-4 rounded-md py-4 transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
        <h3 className="min-w-0 flex-1 text-body font-semibold">{question}</h3>
        <ChevronDown aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-link transition-transform duration-fast group-open:rotate-180 print:hidden" />
      </summary>
      <div id={id} className="flex scroll-mt-[calc(var(--header-height)+5rem)] flex-col items-start gap-2 pb-4 text-body text-secondary-foreground">
        {children}
      </div>
    </details>
  );
}
