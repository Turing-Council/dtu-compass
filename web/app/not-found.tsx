import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Magnetic } from "@/components/motion/magnetic";
import { buttonVariants } from "@/components/ui/button-variants";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { dataAsOf } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";

export default async function NotFound() {
  const { t, href } = await getI18n();
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <EmptyState
          eyebrow="404"
          title={t.notFound.h1Generic}
          actions={
            <>
              {/* The page's one primary action leans towards the pointer (T13; fine pointers, not under reduced motion). */}
              <Magnetic>
                <Link href={href("/")} className={buttonVariants({ size: "lg" })}>
                  <span data-magnetic-label>{t.notFound.home}</span>
                </Link>
              </Magnetic>
              <Link href={href("/search")} className={buttonVariants({ variant: "secondary", size: "lg" })}>
                {t.notFound.searchCatalogue}
              </Link>
            </>
          }
        >
          <p>{t.notFound.body}</p>
        </EmptyState>
      </main>
      <SiteFooter dataAsOf={await dataAsOf()} />
    </>
  );
}
