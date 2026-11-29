import type { NextRequest } from "next/server";
import { localePath } from "@/lib/i18n";
import { RECOMMENDER_TARGET } from "@/lib/v1-redirects";

/** v1 `/recommender` → `/discover` (RECOMMENDER_TARGET), keeping the `/da` prefix. */
export function GET(request: NextRequest) {
  const locale = request.headers.get("x-locale") === "da" ? "da" : "en";
  const { path, status } = RECOMMENDER_TARGET;
  return new Response(null, { status, headers: { Location: localePath(locale, path), "Cache-Control": "no-store" } });
}
