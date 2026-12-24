import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** On a phone the overview shows only one line about each of the other tabs: a card that is a link. */
export function CourseLinkCard({ title, href, className = "", children }: { title: string; href: string; className?: string; children: ReactNode }) {
  return (
    <Link prefetch={false} href={href} className={`flex min-h-15 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border bg-card px-4 py-3.5 hover:bg-accent lg:hidden ${className}`}>
      <h2 className="font-heading text-card-title">{title}</h2>
      <span className="ml-auto inline-flex items-center gap-1 text-right text-detail font-semibold text-link tabular-nums">
        {children}
        <ArrowRightIcon aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
      </span>
    </Link>
  );
}
