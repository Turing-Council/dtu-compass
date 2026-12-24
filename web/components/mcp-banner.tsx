import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { McpBannerDismiss } from "@/components/mcp-banner-dismiss";
import type { I18n } from "@/lib/i18n";

/**
 * The strip under the header of Home that points to /connect: the client logos lift one by one (an SVG animation,
 * off under reduced motion). Dismissed per browser: theme-script.ts hides it before first paint, so cached HTML stays
 * the same for everyone.
 */
export function McpBanner({ i18n }: { i18n: I18n }) {
  const b = i18n.t.connect.banner;
  return (
    <div data-mcp-banner="" className="border-b bg-muted">
      <div className="mx-auto flex w-full max-w-[calc(var(--container-content)+2*var(--gutter))] items-center gap-3 px-(--gutter) py-1.5 text-detail">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug text-muted-foreground">
          <span className="font-semibold text-foreground">{b.title}</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- a static animated SVG; next/image would rasterise nothing and add a wrapper */}
          <img src="/brands/agent-logos.svg" alt={b.logos} width={187} height={53} className="-my-1 h-8 w-auto shrink-0" />
          <span className="hidden md:inline">{b.body}</span>
        </div>
        <Link
          href={i18n.href("/connect")}
          className="group/cta tactile hit-pad inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-input bg-background px-3 text-small font-semibold whitespace-nowrap hover:bg-card"
        >
          {b.cta}
          {/* Optically the arrow's open end reads as space: pull it in a hair; it leans forward on hover. */}
          <ArrowRight aria-hidden strokeWidth={1.75} className="-mr-0.5 size-3.5 transition-[translate] duration-150 group-hover/cta:translate-x-0.5" />
        </Link>
        <McpBannerDismiss label={b.dismiss} />
      </div>
    </div>
  );
}
