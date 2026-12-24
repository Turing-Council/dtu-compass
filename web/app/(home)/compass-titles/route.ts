import type { NextRequest } from "next/server";
import { hitTitle } from "@/components/course-card";
import { homeData } from "../data";

/**
 * Title and average grade of every course on the home page's compass, `{ [code]: [title, average or null] }`: fetched when
 * a pointer first reaches the dial, so the page itself stays small (PERF-03). Not a tool: the same data as
 * get_dataset_info(include=["workloads"]), in the page's language. The address carries the release (`?v=`), so it may be kept.
 */
export async function GET(request: NextRequest) {
  const locale = request.headers.get("x-locale") === "da" ? "da" : "en"; // set by proxy.ts from /da/…
  try {
    const { titles, release } = await homeData();
    const body = Object.fromEntries(titles.map((c) => [c.code, [hitTitle(c, locale), c.avg_grade]]));
    const now = request.nextUrl.searchParams.get("v") === String(release);
    return Response.json(body, { headers: { "Cache-Control": now ? "public, max-age=86400" : "no-store" } });
  } catch {
    return Response.json({}, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
