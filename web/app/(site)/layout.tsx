import { Toaster } from "@/components/toast";
import { getI18n } from "@/lib/i18n-server";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { sourceDates } from "@/lib/api/client";

/** Every page except home and search: header, main, footer. */
export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const { t } = await getI18n();
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      <SiteFooter dates={await sourceDates()} />
      <Toaster label={t.messages} />
    </>
  );
}
