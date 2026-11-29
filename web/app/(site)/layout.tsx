import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { dataAsOf } from "@/lib/api/client";

/** Every page except home: header with the search box. */
export default async function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      <SiteFooter dataAsOf={await dataAsOf()} />
    </>
  );
}
