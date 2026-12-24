import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { sourceDates } from "@/lib/api/client";

/** Home: the hero has the big search box (the header ⌘K pill focuses it). */
export default async function HomeLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
      <SiteFooter dates={await sourceDates()} />
    </>
  );
}
