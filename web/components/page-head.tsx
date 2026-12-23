import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The top of a page: its title, a sentence, and up to two buttons (`children`), below the text on a phone. */
export function PageHead({ title, text, back, children, className }: { title: ReactNode; text?: ReactNode; back?: { href: string; text: string }; children?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between lg:gap-6", className)}>
      <div className="flex min-w-0 flex-col gap-2">
        {back && (
          <Link href={back.href} className="flex w-fit items-center gap-1 rounded-xs text-detail font-semibold text-link hover:underline pointer-coarse:min-h-11">
            <ArrowLeftIcon aria-hidden className="size-4" />
            {back.text}
          </Link>
        )}
        <h1 className="font-heading text-title text-balance">{title}</h1>
        {text && <p className="max-w-reading text-body text-pretty text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex gap-2.5 max-lg:flex-col lg:shrink-0">{children}</div>}
    </header>
  );
}
