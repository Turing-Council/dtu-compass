"use client";

import { usePathname } from "next/navigation";
import { SearchForm } from "@/components/search-form";

/** Header search; hidden on the home page, which has its own large search box. */
export function HeaderSearch({ className }: { className?: string }) {
  if (usePathname() === "/") return null;
  return <SearchForm className={className} />;
}
