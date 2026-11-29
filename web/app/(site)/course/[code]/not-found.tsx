import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ApiError, lookupCourse } from "@/lib/api/client";

export const metadata: Metadata = { title: "Course not found" };

/**
 * Unknown code or year (CRS-01): a real 404 with "did you mean" suggestions or the years that exist.
 * Next renders this eagerly on every course view, so it reuses the page's cached lookup (no extra call).
 */
export default async function CourseNotFound() {
  const h = await headers(); // set by proxy.ts
  const code = h.get("x-course-code") ?? "";
  const rawYear = h.get("x-course-year") ?? "";
  const year = /^\d{4}-\d{4}$/.test(rawYear) ? rawYear : undefined;
  const res = /^[A-Z0-9]{1,10}$/.test(code) ? await lookupCourse(code, year) : null;
  const miss = res instanceof ApiError ? res.body?.not_found?.[0] : undefined;
  const years = miss?.available_years ?? [];
  const suggestions = miss?.suggestions ?? [];

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 sm:px-6">
      <p className="label-mono text-muted-foreground">404</p>
      <h1 className="mt-3 text-h1 [overflow-wrap:anywhere]">
        {years.length > 0 && year ? `${code} wasn’t offered in ${year}` : code ? `No course ${code}` : "Course not found"}
      </h1>
      {years.length > 0 ? (
        <>
          <p className="mt-3 text-muted-foreground">Years with an offering:</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {years.map((y, i) => (
              <li key={y}>
                <Link href={i === 0 ? `/course/${code}` : `/course/${code}/${y}`} className="label-mono inline-flex min-h-11 items-center text-link underline">
                  {y}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-3 text-muted-foreground">We couldn&rsquo;t find that course code. It may be new, renamed or mistyped.</p>
          {suggestions.length > 0 && (
            <>
              <h2 className="mt-8 font-medium">Did you mean</h2>
              <ul className="mt-3 flex flex-col gap-2">
                {suggestions.map((s) => (
                  <li key={s.code}>
                    <Link href={`/course/${s.code}`} className="text-link underline">
                      <span className="label-mono">{s.code}</span> {s.title_en}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <p className="mt-8">
        <Link href={code ? `/search?q=${encodeURIComponent(code.slice(0, 3))}` : "/search"} className="text-link underline">
          Search the catalogue
        </Link>
      </p>
    </div>
  );
}
