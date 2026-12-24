import type { ReactNode } from "react";
import { TextLink } from "@/components/ui/text-link";

/** One fact in a `<dl>`: its name and what it is, as text or as links. Left out when there is nothing to say (CAT-11). */
export function DefinitionRow({ name, value, links }: { name: string; value?: ReactNode; links?: { text: string; href: string }[] }) {
  if (links ? links.length === 0 : value == null || value === "") return null;
  return (
    <div className="flex items-baseline gap-3 text-detail">
      <dt className="w-26 shrink-0 text-muted-foreground">{name}</dt>
      <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">
        {links ? (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {links.map((l) => (
              <TextLink key={l.href} prefetch={false} href={l.href} kind="underlined" size="sm">
                {l.text}
              </TextLink>
            ))}
          </span>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
