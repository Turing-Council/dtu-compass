import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 outline-none sm:px-6">
        <p className="label-mono text-muted-foreground">404</p>
        <h1 className="mt-3 text-h1">Page not found</h1>
        <p className="mt-3 text-muted-foreground">
          This page doesn&rsquo;t exist (yet). Try the search above, or go to the{" "}
          <Link href="/" className="text-link underline">
            home page
          </Link>
          .
        </p>
      </main>
    </>
  );
}
