import { SearchIcon } from "lucide-react";
import { KeyHint } from "@/components/header-nav";
import { SearchSubmit } from "@/components/search-form-submit";
import { Input } from "@/components/ui/input";
import { EN, type I18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Course search box. A plain GET form to `/search?q=…` (no client JS, no prefetch).
 * `size="lg"` is the home-page hero version with a visible "Search" button (pending line: SearchSubmit) and a ⌘K
 * keycap that fades out while the box has focus (T16).
 */
export function SearchForm({
  size = "default",
  defaultValue,
  className,
  i18n = EN,
}: {
  size?: "default" | "lg";
  defaultValue?: string;
  className?: string;
  i18n?: I18n;
}) {
  const lg = size === "lg";
  const { t, href } = i18n;
  return (
    <form action={href("/search")} method="get" role="search" className={cn("flex w-full gap-2", className)}>
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{t.search.label}</span>
        <SearchIcon
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 text-muted-foreground", // z-10: keeps the icon above the input's own fill
            lg ? "left-4 size-5" : "left-3 size-4",
          )}
        />
        <Input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={lg ? t.search.lgPlaceholder : t.search.label}
          autoComplete="off"
          enterKeyHint="search"
          className={cn("peer", lg ? "h-14 rounded-lg pl-12 text-body sm:pr-20" : "h-9 pl-9")}
        />
        {/* Concentric with the box: its radius less the 12 px inset (T23). */}
        {lg && (
          <KeyHint className="rounded-inner pointer-events-none absolute top-1/2 right-3 z-10 hidden -translate-y-1/2 border px-2 py-0.5 font-mono text-label text-muted-foreground transition-opacity duration-150 peer-focus:opacity-0 sm:block [--pad:--spacing(3)]" />
        )}
      </label>
      {lg && (
        <SearchSubmit>{t.search.button}</SearchSubmit>
      )}
    </form>
  );
}
