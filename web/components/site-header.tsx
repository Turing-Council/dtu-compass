import Link from "next/link";
import { CompassMark } from "@/components/compass-mark";
import { HeaderSearch } from "@/components/header-search";
import { ThemeToggle } from "@/components/theme-toggle";

/** Global header: always navy (`scheme-dark`), with the mark, course search and theme switch. */
export function SiteHeader() {
  return (
    <header className="scheme-dark border-b border-border bg-background text-foreground">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="-m-1 flex items-center gap-2.5 rounded-md p-1 text-[1.0625rem] font-semibold tracking-[-0.01em]"
        >
          <CompassMark tile={false} className="size-7" />
          DTU Compass
        </Link>
        <HeaderSearch className="order-last basis-full md:order-none md:max-w-sm md:flex-1 md:basis-auto" />
        <nav aria-label="Main" className="ml-auto flex items-center gap-1">
          <Link
            href="/connect"
            className="hidden rounded-md px-3 py-2 text-caption text-muted-foreground transition-colors hover:text-foreground sm:inline-block"
          >
            Connect your AI
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
