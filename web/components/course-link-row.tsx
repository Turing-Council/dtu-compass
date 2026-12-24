import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CourseCode } from "@/components/course-code";
import { keepTimes } from "@/components/keep-times";
import { cn } from "@/lib/utils";

/** A course as one line that is a link: code, title and a short line below it. `newTab` ("opens in a new tab"): it opens there, and says so. */
export function CourseLinkRow({ code, title, detail, href, newTab, className }: { code: string; title: string; detail?: ReactNode; href: string; newTab?: string; className?: string }) {
  return (
    <Link prefetch={false} href={href} {...(newTab && { target: "_blank", rel: "noopener" })} className={cn("flex min-h-11 items-center gap-3 rounded-md px-2 py-2.5 hover:bg-muted", className)}>
      <CourseCode code={code} />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body font-semibold [overflow-wrap:anywhere]">
          {title}
          {newTab && <span className="sr-only"> ({newTab})</span>}
        </span>
        {detail && <span className="text-detail text-muted-foreground">{keepTimes(detail)}</span>}
      </span>
      <ChevronRightIcon aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
