import { Search } from "lucide-react";
import type { Metadata } from "next";
import { CompassMark } from "@/components/compass-mark";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";
import { sourceDates } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.notFound.h1Generic };
}

/** An address we don't have (404). A course that doesn't exist has its own page (course-not-found). */
export default async function NotFound() {
  const { t, href } = await getI18n();
  const n = t.notFound;
  return (
    <>
      <SiteHeader ownSearch />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <div className="mx-auto flex w-full max-w-[calc(35rem+2*var(--gutter))] flex-col items-center gap-4 px-(--gutter) pt-16 pb-10 text-center lg:pt-20 lg:pb-18">
          {/* The needle turns once around and comes to rest as in the logo; with less motion it stands still. */}
          <CompassMark className="size-24 lg:size-28" needleClassName="origin-center animate-[spin_900ms_var(--ease-out)_1] motion-reduce:animate-none" />
          <h1 className="font-heading text-title text-balance">{n.h1Generic}</h1>
          <p className="text-body text-pretty text-muted-foreground">{n.body}</p>
          {/* A plain GET form: works without JavaScript. */}
          <form action={href("/search")} method="get" role="search" className="relative mt-2 w-full max-w-138">
            <Search aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" name="q" aria-label={n.searchLabel} placeholder={t.searchWindow.placeholderShort} autoComplete="off" enterKeyHint="search" className="h-14.5 pr-26 pl-12 text-ellipsis lg:h-12" />
            <button type="submit" className={`${buttonVariants()} absolute inset-y-1.5 right-1.5 h-auto!`}>
              {n.search}
            </button>
          </form>
          <nav aria-label={n.linksLabel} className="flex items-center gap-6 max-lg:flex-col max-lg:pt-1">
            <TextLink className="min-h-6" href={href("/")}>{n.home}</TextLink>
            <TextLink className="min-h-6" href={href("/search")}>{n.allCourses}</TextLink>
          </nav>
        </div>
      </main>
      <SiteFooter dates={await sourceDates()} />
    </>
  );
}
