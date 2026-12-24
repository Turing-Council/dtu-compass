import { ArrowUpRight } from "lucide-react";
import { TextLink } from "@/components/ui/text-link";
import type { TextLinkTo } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * A link that stands alone under a text. A page of this site opens here (`href` puts the language in the address); any
 * other address opens in a new tab, with an arrow, and `newTab` says so to screen readers.
 */
export function GoLink({ to: [address, text], href, newTab, arrow = true, className }: { to: TextLinkTo; href: (path: string) => string; newTab: string; arrow?: boolean; className?: string }) {
  if (address.startsWith("/"))
    return (
      <TextLink href={href(address)} className={cn("min-h-6", className)}>
        {text}
      </TextLink>
    );
  return (
    <TextLink href={address} target="_blank" rel="noopener" endIcon={arrow && <ArrowUpRight aria-hidden strokeWidth={1.75} className="size-4!" />} className={cn("min-h-6", className)}>
      {text}
      <span className="sr-only"> ({newTab})</span>
    </TextLink>
  );
}
