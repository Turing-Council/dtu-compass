import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { dataAsOf } from "@/lib/api/client";

/** Home: the hero has the big search box, so the header has none, and its bit grid, so the footer has none. */
export default async function HomeLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader search={false} />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      <SiteFooter dataAsOf={await dataAsOf()} strip={false} />
    </>
  );
}
