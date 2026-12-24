import { McpBanner } from "@/components/mcp-banner";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { sourceDates } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";

/** Home: the header without a search field (the hero has it), and the one place where the bar about AI assistants stands. */
export default async function HomeLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <McpBanner i18n={await getI18n()} />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      <SiteFooter dates={await sourceDates()} />
    </>
  );
}
