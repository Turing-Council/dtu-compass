import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EN, type I18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Course search box. A plain GET form to `/search?q=…` (no client JS, no prefetch).
 * `size="lg"` is the home-page hero version with a visible "Search" button.
 */
export function SearchForm({
  size = "default",
  defaultValue,
  className,
  landmarkLabel,
  i18n = EN,
}: {
  size?: "default" | "lg";
  defaultValue?: string;
  className?: string;
  /** Names the search landmark when a page has a second search form besides the header's. */
  landmarkLabel?: string;
  i18n?: I18n;
}) {
  const lg = size === "lg";
  const { t, href } = i18n;
  return (
    <form action={href("/search")} method="get" role="search" aria-label={landmarkLabel} className={cn("flex w-full gap-2", className)}>
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{t.search.label}</span>
        <SearchIcon
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground",
            lg ? "size-5" : "size-4",
          )}
        />
        <Input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={lg ? t.search.lgPlaceholder : t.search.label}
          autoComplete="off"
          enterKeyHint="search"
          className={cn(lg ? "h-12 pl-10 text-body" : "h-9 pl-9")}
        />
      </label>
      {lg && (
        <Button type="submit" size="lg" className="h-12 px-5">
          {t.search.button}
        </Button>
      )}
    </form>
  );
}
