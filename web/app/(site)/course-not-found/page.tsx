import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { getI18n } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.notFound.courseTitle, robots: { index: false } };
}

type Miss = {
  code?: string;
  year?: string | null;
  suggestions?: { code: string; title_en?: string | null; title_da?: string | null }[];
  available_years?: string[];
};

/** `x-course-miss` is JSON set by proxy.ts (URI-encoded). Anything unreadable just gives the generic page. */
function readMiss(raw: string | null): Miss {
  try {
    return raw ? (JSON.parse(decodeURIComponent(raw)) as Miss) : {};
  } catch {
    return {};
  }
}

/**
 * Unknown course code or year (CRS-01): "did you mean" suggestions, or the years that do exist.
 * Not reached by a URL of its own: proxy.ts rewrites `/course/<unknown>` here with status 404. Doing it
 * there instead of throwing `notFound()` from the course page is what gives a server-rendered 404 inside
 * the root layout (theme script, CSP): Next 16 turns a thrown `notFound()` into an empty client-rendered
 * error shell. The lookup already happened in the proxy, so this page makes no API call.
 */
export default async function CourseNotFound() {
  const { t, href, locale } = await getI18n();
  const { code = "", year, suggestions = [], available_years: years = [] } = readMiss((await headers()).get("x-course-miss"));
  const c = t.notFound;

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 sm:px-6">
      <p className="label-mono text-muted-foreground">404</p>
      <h1 className="mt-3 text-h1 [overflow-wrap:anywhere]">
        {years.length > 0 && year ? c.notOffered(code, year) : code ? c.noCourse(code) : c.courseTitle}
      </h1>
      {years.length > 0 ? (
        <>
          <p className="mt-3 text-muted-foreground">{c.years}</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {years.map((y, i) => (
              <li key={y}>
                <Link
                  href={href(i === 0 ? `/course/${code}` : `/course/${code}/${y}`)}
                  className="label-mono inline-flex min-h-11 items-center text-link underline"
                >
                  {y}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-3 text-muted-foreground">{c.unknownCode}</p>
          {suggestions.length > 0 && (
            <>
              <h2 className="mt-8 font-medium">{c.didYouMean}</h2>
              <ul className="mt-3 flex flex-col gap-2">
                {suggestions.map((s) => (
                  <li key={s.code}>
                    <Link href={href(`/course/${s.code}`)} className="text-link underline">
                      <span className="label-mono">{s.code}</span> {locale === "da" ? (s.title_da ?? s.title_en) : (s.title_en ?? s.title_da)}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <p className="mt-8">
        <Link href={href(code ? `/search?q=${encodeURIComponent(code.slice(0, 3))}` : "/search")} className="text-link underline">
          {c.searchCatalogue}
        </Link>
      </p>
    </div>
  );
}
