import { CheckIcon } from "lucide-react";

/** "✓ In plan" or "✓ Chosen" in the head of a card. On a narrow card the word would be cut: it goes to a second line nobody sees, and the check stays. */
export function CardStatus({ children }: { children: string }) {
  return (
    <span title={children} className="flex h-5 min-w-4 flex-wrap gap-x-1 overflow-hidden text-small leading-5 font-semibold text-good-text">
      <CheckIcon aria-hidden strokeWidth={1.75} className="h-5 w-4 shrink-0" />
      <span className="whitespace-nowrap">{children}</span>
    </span>
  );
}
