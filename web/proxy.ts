import { type NextRequest, NextResponse } from "next/server";

/**
 * `/course/*`: redirect lower-case codes to the canonical upper-case URL (CRS-01), and pass the code
 * to the course not-found page, which needs it for "did you mean" suggestions.
 */
export function proxy(request: NextRequest) {
  const [, , code = "", ...rest] = request.nextUrl.pathname.split("/");
  if (code !== code.toUpperCase()) {
    const url = request.nextUrl.clone();
    url.pathname = ["", "course", code.toUpperCase(), ...rest].join("/");
    return NextResponse.redirect(url, 308);
  }
  const headers = new Headers(request.headers);
  headers.set("x-course-code", code);
  headers.set("x-course-year", rest[0] ?? "");
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/course/:path*" };
