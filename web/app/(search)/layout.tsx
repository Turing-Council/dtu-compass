import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { dataAsOf } from "@/lib/api/client";

/** Search: the page has its own query box (it keeps the filters); the header ⌘K pill focuses it. */
export default async function SearchLayout({ children }: LayoutProps<"/">) {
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
