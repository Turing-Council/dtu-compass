import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";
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

  const chip = "label-mono inline-flex min-h-11 items-center rounded-md border border-input bg-glass px-4 text-foreground hover:bg-glass-hover";

  return (
    <EmptyState
      page
      eyebrow="404"
      title={years.length > 0 && year ? c.notOffered(code, year) : code ? c.noCourse(code) : c.courseTitle}
      actions={
        <>
          <Link href={href(code ? `/search?q=${encodeURIComponent(code.slice(0, 3))}` : "/search")} className={buttonVariants({ size: "lg" })}>
            {c.searchCatalogue}
          </Link>
          <Link href={href("/")} className={buttonVariants({ variant: "secondary", size: "lg" })}>
            {c.home}
          </Link>
        </>
      }
    >
      {years.length > 0 ? (
        <>
          <p>{c.years}</p>
          <ul className="mt-4 flex flex-wrap justify-center gap-2">
            {years.map((y, i) => (
              <li key={y}>
                <Link href={href(i === 0 ? `/course/${code}` : `/course/${code}/${y}`)} className={chip}>
                  {y}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p>{c.unknownCode}</p>
          {suggestions.length > 0 && (
            <>
              <h2 className="mt-8 font-medium text-foreground">{c.didYouMean}</h2>
              <ul className="mt-3 flex flex-col items-center gap-1">
                {suggestions.map((s) => (
                  <li key={s.code}>
                    <Link href={href(`/course/${s.code}`)} className="inline-flex min-h-11 items-center text-link underline">
                      <span className="label-mono">{s.code}</span>&nbsp;{locale === "da" ? (s.title_da ?? s.title_en) : (s.title_en ?? s.title_da)}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </EmptyState>
  );
}
