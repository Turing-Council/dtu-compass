import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Course search box. A plain GET form to `/search?q=…` (no client JS, no prefetch).
 * `size="lg"` is the home-page hero version with a visible "Search" button.
 */
export function SearchForm({
  size = "default",
  defaultValue,
  className,
}: {
  size?: "default" | "lg";
  defaultValue?: string;
  className?: string;
}) {
  const lg = size === "lg";
  return (
    <form action="/search" method="get" role="search" className={cn("flex w-full gap-2", className)}>
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">Search courses</span>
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
          placeholder={lg ? "Course code or name" : "Search courses"}
          autoComplete="off"
          enterKeyHint="search"
          className={cn(lg ? "h-12 pl-10 text-body" : "h-9 pl-9")}
        />
      </label>
      {lg && (
        <Button type="submit" size="lg" className="h-12 px-5">
          Search
        </Button>
      )}
    </form>
  );
}
