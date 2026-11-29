import type { NextRequest } from "next/server";
import { localePath } from "@/lib/i18n";
import { browseToSearch } from "@/lib/v1-redirects";

/** v1 `/browse?dk=language&…` → 301 `/search?lang=Danish&…` through the mapping table (02-architecture §12.1). */
export function GET(request: NextRequest) {
  const locale = request.headers.get("x-locale") === "da" ? "da" : "en";
  const location = localePath(locale, browseToSearch(request.nextUrl.searchParams));
  return new Response(null, { status: 301, headers: { Location: location } });
}
