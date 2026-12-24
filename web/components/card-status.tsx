import { CheckIcon } from "lucide-react";

/**
 * "✓ In plan" or "✓ Chosen" in the head of a card. On a narrow card the word would be cut: it goes to a second line nobody sees, and the check stays.
 * `-mr-1.5`: it may use the gap before the corner's buttons, which have blank space of their own. Four cards beside each other at 1440 px leave no
 * other room, and some computers draw letters a little wider.
 */
export function CardStatus({ children }: { children: string }) {
  return (
    <span title={children} className="-mr-1.5 flex h-5 min-w-4 flex-wrap gap-x-1 overflow-hidden text-small leading-5 font-semibold text-good-text">
      <CheckIcon aria-hidden strokeWidth={1.75} className="h-5 w-4 shrink-0" />
      <span className="whitespace-nowrap">{children}</span>
    </span>
  );
}
