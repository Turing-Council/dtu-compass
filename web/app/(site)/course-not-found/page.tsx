import type { Metadata } from "next";
import { headers } from "next/headers";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { ClearField } from "@/components/clear-field";
import { CourseLinkRow } from "@/components/course-link-row";
import { othersFor, pick } from "@/components/course/course-info";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { yearText } from "@/lib/course";
import { coursePath } from "@/lib/course-path";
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
 * Unknown course code or year (CRS-01): a search with the code in it and the codes that look like it, or the years that do
 * exist. Not reached by a URL of its own: proxy.ts rewrites `/course/<unknown>` here with status 404. Doing it there
 * instead of throwing `notFound()` from the course page is what gives a server-rendered 404 inside the root layout (theme
 * script, CSP): Next 16 turns a thrown `notFound()` into an empty client-rendered error shell. The lookup already happened
 * in the proxy; one summary call adds when the suggestions run and their level (without it they have only their names).
 */
export default async function CourseNotFound() {
  const i18n = await getI18n();
  const { t, href, locale } = i18n;
  const { code = "", year, suggestions = [], available_years: years = [] } = readMiss((await headers()).get("x-course-miss"));
  const n = t.notFound;
  const noYear = years.length > 0 && year;
  const others = suggestions.length > 0 ? await othersFor(suggestions.map((s) => s.code), i18n) : null;
  return (
    <div className="mx-auto w-full max-w-[calc(var(--container-content)+2*var(--gutter))] px-(--gutter) pt-6 pb-10 lg:pt-14 lg:pb-18">
      <div className="flex max-w-160 flex-col">
        <h1 className="font-heading text-title [overflow-wrap:anywhere]">{noYear ? n.notOffered(code, yearText(year)) : code ? n.noCourse(code) : n.courseTitle}</h1>
        <p className="mt-1 text-body text-muted-foreground lg:mt-2">{noYear ? n.years : n.unknownCode}</p>
        {noYear ? (
          <ul className="mt-5 flex flex-wrap gap-2 lg:mt-6">
            {years.map((y, i) => (
              <li key={y}>
                <Link prefetch={false} href={href(coursePath(code, "overview", i === 0 ? undefined : y))} className={`${buttonVariants({ variant: "secondary" })} tabular-nums`}>
                  {yearText(y)}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <>
            {/* A plain GET form: works without JavaScript. */}
            <form action={href("/search")} method="get" role="search" className="relative mt-5 lg:mt-6">
              <SearchIcon aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" name="q" defaultValue={code} aria-label={n.searchLabel} placeholder={n.placeholder} autoComplete="off" enterKeyHint="search" className="peer h-12.5 pr-38 pl-12 text-ellipsis lg:h-12" />
              <ClearField label={n.clear} className="absolute top-1/2 right-26 -translate-y-1/2" />
              <button type="submit" className={`${buttonVariants()} absolute inset-y-[3px] right-[3px] h-auto!`}>
                {n.search}
              </button>
            </form>
            {suggestions.length > 0 && (
              <section aria-labelledby="did-you-mean" className="mt-5 rounded-xl border bg-card p-4 lg:mt-6 lg:p-6">
                <h2 id="did-you-mean" className="mb-3 font-heading text-card-title">
                  {n.didYouMean}
                </h2>
                <ul>
                  {suggestions.map((s) => (
                    <li key={s.code}>
                      <CourseLinkRow code={s.code} title={pick(locale, s.title_en, s.title_da) ?? s.code} detail={[others?.get(s.code)?.detail, others?.get(s.code)?.level].filter(Boolean).join(", ") || undefined} href={href(coursePath(s.code))} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
