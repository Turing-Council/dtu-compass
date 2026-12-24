import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ToasterIsland } from "@/components/toaster-island";
import { sourceDates } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";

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
      {/* Messages after a press ("02451 added to Spring 2027 · Undo"), one region for every page here. */}
      <ToasterIsland label={t.messages} />
    </>
  );
}
