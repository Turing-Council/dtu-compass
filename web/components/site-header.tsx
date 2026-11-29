import Link from "next/link";
import { CompassMark } from "@/components/compass-mark";
import { SearchForm } from "@/components/search-form";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Global header: always navy (`scheme-dark`), with the mark, course search, "Connect your AI" and theme switch.
 * `search={false}` hides the search box (the home page has its own); set by the route group layout.
 */
export function SiteHeader({ search = true }: { search?: boolean }) {
  return (
    <header className="scheme-dark border-b bg-background text-foreground">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link href="/" className="-m-1 flex items-center gap-2.5 rounded-md p-1 font-semibold tracking-[-0.01em]">
          <CompassMark tile={false} small className="size-7" />
          DTU Compass
        </Link>
        {search && (
          <SearchForm className="order-last basis-full md:order-none md:max-w-sm md:flex-1 md:basis-auto" />
        )}
        <div className="ml-auto flex items-center gap-4">
          <a
            href="/connect"
            className="-m-1 rounded-md p-1 text-caption underline-offset-4 hover:underline"
          >
            Connect your AI
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
