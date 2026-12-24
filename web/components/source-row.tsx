import { ArrowUpRight } from "lucide-react";
import { TextLink } from "@/components/ui/text-link";

/** Where numbers come from: the site, which opens in a new tab (`newTab` says so to screen readers), and what we take from it. */
export function SourceRow({ name, href, text, newTab }: { name: string; href: string; text: string; newTab: string }) {
  return (
    <li className="flex flex-col items-start gap-1">
      <TextLink href={href} target="_blank" rel="noopener" endIcon={<ArrowUpRight aria-hidden strokeWidth={1.75} className="size-4!" />}>
        {name}
        <span className="sr-only"> ({newTab})</span>
      </TextLink>
      <p className="text-detail text-muted-foreground">{text}</p>
    </li>
  );
}
