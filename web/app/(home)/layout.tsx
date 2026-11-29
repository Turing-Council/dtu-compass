import { SiteHeader } from "@/components/site-header";

/** Home: the hero has the big search box, so the header has none. */
export default function HomeLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader search={false} />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
    </>
  );
}
