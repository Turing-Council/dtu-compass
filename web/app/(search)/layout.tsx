import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ToasterIsland } from "@/components/toaster-island";
import { sourceDates } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";

/** Search: the page has its own query box (it keeps the filters); the header ⌘K pill focuses it. */
export default async function SearchLayout({ children }: LayoutProps<"/">) {
  const { t } = await getI18n();
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      <SiteFooter dates={await sourceDates()} />
      <ToasterIsland label={t.messages} />
    </>
  );
}
