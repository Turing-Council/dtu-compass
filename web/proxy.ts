import { type NextRequest, NextResponse } from "next/server";
import { type CourseMiss, readCourseMiss } from "@/lib/course-miss";
import { isYear, readCoursePath, yearFromQuery } from "@/lib/course-path";
import { splitLocale } from "@/lib/i18n";

/** Routes the CDN caches (02-architecture §4.6): a nonce there would be shared by every viewer. */
const CDN_CACHED = /^\/(course|templates|p)(\/|$)/;
// Read here, not from lib/api/client: that module pulls the API client and React into the proxy bundle.
const API_URL = process.env.API_URL || "http://localhost:8000";

/**
 * Content-Security-Policy (SEC-01, ADR-002). Uncached pages get a per-request nonce with
 * 'strict-dynamic'; CDN-cached pages can't, and Next's inline RSC payload scripts differ per page so
 * they can't be hashed at build time either, so those allow inline scripts but nothing else.
 */
function contentSecurityPolicy(nonce: string | null): string {
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""; // React dev tooling only
  const scripts = nonce ? `'self' 'nonce-${nonce}' 'strict-dynamic'` : "'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    `script-src ${scripts}${dev}`,
    "style-src 'self' 'unsafe-inline'", // React style={} attributes (bar heights); can't carry a nonce
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Does the course (or that year of it) exist? `null` = yes, or we can't tell: the API is down or answered with
 * anything but its own "course_not_found" (see readCourseMiss), so the page itself answers 5xx and the CDN
 * never caches a false 404. Otherwise what the API says about the miss, for the not-found page.
 * It doesn't forward the visitor's address (lib/client-ip.ts does that for the page's own calls, ADR-006): the proxy
 * runs on every request, including bots, and this call is cheap and has no per-client limit to attribute.
 * A cheap `detail=summary` call, made only on a CDN miss. Malformed codes and years are a miss without a call.
 */
async function courseMiss(code: string, year: string | undefined): Promise<CourseMiss | null> {
  if (!/^[A-Z0-9]{1,10}$/.test(code) || (year !== undefined && !isYear(year))) return {};
  const query = new URLSearchParams({ codes: code, detail: "summary" });
  if (year) query.set("academic_year", year);
  try {
    const res = await fetch(`${API_URL}/api/v1/get_courses?${query}`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (res.ok) return null;
    const miss = readCourseMiss(res.status, await res.json().catch(() => null));
    if (!miss) console.error(`proxy: get_courses for ${code} answered ${res.status}, not course_not_found: passing the request through`);
    return miss;
  } catch (e) {
    console.error("proxy: get_courses failed, passing the request through:", e instanceof Error ? e.message : e);
    return null;
  }
}

// Marks a request we rewrote ourselves. Next runs the proxy a second time on the target of a rewrite, and
// that second run must keep what the first decided. A random per-process value, so a client can't forge it
// (a forged marker could otherwise plant a locale or a 404 body in a CDN-cached URL).
const PASS = crypto.randomUUID();
const INTERNAL = ["x-nonce", "x-locale", "x-course-miss", "x-proxy-pass", "x-client-ip", "x-internal-auth"]; // set here, never trusted from a client

/**
 * Every request: sets the locale from the URL (`/da/…` is Danish; next.config.ts strips the prefix so the
 * same routes serve both languages) and the CSP (Next reads the nonce from the request header and puts it on
 * its own scripts; the root layout reads `x-nonce` for the theme script).
 * `/course/*` (its addresses: lib/course-path.ts): `/course/xxxxx` is a random course (v1); lower-case codes redirect to
 * the canonical upper-case URL (CRS-01), an old `?year=` to that year's own address; a course or year that doesn't exist
 * is rewritten to the course-not-found page with status 404 (a `notFound()` thrown from the page renders as an empty
 * client-side error shell in Next 16, see docs/design/README.md).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const headers = new Headers(request.headers);

  if (headers.get("x-proxy-pass") === PASS) {
    headers.delete("x-proxy-pass");
    const response = NextResponse.next({ request: { headers }, status: 404 });
    response.headers.set("Content-Security-Policy", headers.get("content-security-policy") ?? contentSecurityPolicy(null));
    return response;
  }
  for (const h of INTERNAL) headers.delete(h);

  // Web sign-in (#87) and the signed-in browser's own tool calls (approvals, plan import): in production Traefik sends
  // /api/ to the api before the web sees it. Here (development, the e2e server) the same paths are forwarded, so the
  // session cookie is first-party on SITE_URL as in production.
  if (pathname.startsWith("/api/")) {
    return NextResponse.rewrite(new URL(pathname + request.nextUrl.search, API_URL), { request: { headers } });
  }

  const [locale, path] = splitLocale(pathname);
  const prefix = locale === "da" ? "/da" : "";
  headers.set("x-locale", locale);

  let rewriteTo: string | null = null;
  if (path === "/course-not-found") {
    rewriteTo = `${prefix}/not-a-page`; // the internal page is only reachable through the rewrite below: a real URL 404s
  } else if (path.startsWith("/course/")) {
    const [, , code = "", ...rest] = path.split("/");
    if (code.toLowerCase() === "xxxxx") return NextResponse.redirect(new URL(`${prefix}/random`, request.url), 302);
    if (code !== code.toUpperCase()) {
      const url = request.nextUrl.clone();
      url.pathname = [prefix, "course", code.toUpperCase(), ...rest].join("/");
      return NextResponse.redirect(url, 308);
    }
    const withYear = yearFromQuery(rest, request.nextUrl.searchParams.get("year"));
    if (withYear) {
      const url = request.nextUrl.clone();
      url.pathname = [prefix, "course", code, ...withYear].join("/");
      url.searchParams.delete("year");
      return NextResponse.redirect(url, 308);
    }
    const at = readCoursePath(rest);
    const miss = at && (await courseMiss(code, at.year));
    if (!at) rewriteTo = `${prefix}/not-a-page`;
    if (at && miss) {
      headers.set("x-course-miss", encodeURIComponent(JSON.stringify({ code, year: at.year ?? null, ...miss })));
      headers.set("x-proxy-pass", PASS);
      rewriteTo = `${prefix}/course-not-found`;
    }
  }

  const nonce = CDN_CACHED.test(path) ? null : btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  headers.set("content-security-policy", csp);
  if (nonce) headers.set("x-nonce", nonce);
  let response: NextResponse;
  if (rewriteTo) {
    const url = request.nextUrl.clone();
    url.pathname = rewriteTo;
    response = NextResponse.rewrite(url, { request: { headers }, status: 404 });
  } else {
    response = NextResponse.next({ request: { headers } });
  }
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// Everything but Next's static assets and real asset files; any other dotted path (/foo.bar,
// /search.php) still gets a CSP. next.config.ts adds a static frame-ancestors fallback for the rest.
export const config = {
  matcher: "/((?!_next/static/|_next/image|.*\\.(?:ico|png|jpg|jpeg|svg|webp|gif|css|js|map|txt|xml|webmanifest|woff2)$).*)",
};
