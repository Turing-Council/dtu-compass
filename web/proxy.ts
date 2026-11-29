import { type NextRequest, NextResponse } from "next/server";

/** Routes the CDN caches (02-architecture §4.6): a nonce there would be shared by every viewer. */
const CDN_CACHED = /^\/(course|templates|p)(\/|$)/;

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
 * Every page: sets the CSP (Next reads the nonce from the request header and puts it on its own
 * scripts; the root layout reads `x-nonce` for the theme script).
 * `/course/*`: redirects lower-case codes to the canonical upper-case URL (CRS-01), and passes the code
 * to the course not-found page, which needs it for "did you mean" suggestions.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const headers = new Headers(request.headers);
  if (pathname.startsWith("/course/")) {
    const [, , code = "", ...rest] = pathname.split("/");
    if (code !== code.toUpperCase()) {
      const url = request.nextUrl.clone();
      url.pathname = ["", "course", code.toUpperCase(), ...rest].join("/");
      return NextResponse.redirect(url, 308);
    }
    headers.set("x-course-code", code);
    headers.set("x-course-year", rest[0] ?? "");
  }
  const nonce = CDN_CACHED.test(pathname) ? null : btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  headers.set("content-security-policy", csp);
  headers.delete("x-nonce"); // never trust a client-sent nonce: only ours reaches the layout
  if (nonce) headers.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// Everything but Next's static assets and real asset files; any other dotted path (/foo.bar,
// /search.php) still gets a CSP. next.config.ts adds a static frame-ancestors fallback for the rest.
export const config = {
  matcher: "/((?!_next/static/|_next/image|.*\\.(?:ico|png|jpg|jpeg|svg|webp|gif|css|js|map|txt|xml|webmanifest|woff2)$).*)",
};
