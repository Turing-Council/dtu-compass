import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { dataAsOf } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";

export default async function NotFound() {
  const { t, href } = await getI18n();
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 outline-none sm:px-6">
        <p className="label-mono text-muted-foreground">404</p>
        <h1 className="mt-3 text-h1">{t.notFound.h1Generic}</h1>
        <p className="mt-3 text-muted-foreground">
          {t.notFound.body}{" "}
          <Link href={href("/")} className="text-link underline">
            {t.notFound.home}
          </Link>
          .
        </p>
      </main>
      <SiteFooter dataAsOf={await dataAsOf()} />
    </>
  );
}
