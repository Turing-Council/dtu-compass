import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { pick } from "@/components/course/course-info";
import { api, type Course } from "@/lib/api/client";
import type { I18n, Locale } from "@/lib/i18n";

// The course page's old list of prerequisites: only /compare still shows it. It goes when that page gets its new look.

export const title = (c: Course, locale: Locale) => pick(locale, c.title_en, c.title_da) ?? c.code;

/** Titles for the codes in prerequisite, unlock and successor chips (one batch call; unknown codes are skipped). */
export async function titlesFor(codes: string[], locale: Locale): Promise<Map<string, string>> {
  const unique = [...new Set(codes)].slice(0, 100);
  if (unique.length === 0) return new Map();
  try {
    const res = await api.getCourses({ codes: unique, detail: "summary" });
    return new Map(res.courses.map((c) => [c.code, pick(locale, c.title_en, c.title_da) ?? ""]));
  } catch {
    return new Map();
  }
}


const KIND_ORDER = ["mandatory", "academic", "recommended"];

/**
 * Prerequisites, one heading per kind. Course groups read as sentences ("or" inside a group, "and"
 * between groups); DTU's free-text hints of the same kind (often one sentence split at commas) go
 * under the same heading, as a short list when there are several.
 */
export function BeforeYouStart({ c, titles, i18n, hintsOnly }: { c: Course; titles: Map<string, string> | null; i18n: I18n; hintsOnly?: boolean }) {
  const c18 = i18n.t.course;
  const groups = hintsOnly ? [] : (c.prerequisites ?? []);
  const hints = c.prerequisite_hints ?? [];
  if (groups.length === 0 && hints.length === 0) return <p className="text-muted-foreground">{c18.noPrereq}</p>;
  const kinds = [...new Set([...groups, ...hints].map((x) => x.kind))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  return (
    <div className="flex flex-col gap-4">
      {kinds.map((kind) => {
        const mine = groups.filter((g) => g.kind === kind);
        // Scraped text, shown as plain text only.
        const texts = [...new Set(hints.filter((h) => h.kind === kind).map((h) => h.text_untrusted.trim()))].filter(Boolean);
        return (
          <div key={kind}>
            <p className="font-medium">{c18.kinds[kind] ?? kind}</p>
            {mine.length > 0 && (
              <ul className="mt-1">
                {mine.map((g, i) => (
                  <li key={i} className="mt-2 first:mt-0">
                    {i > 0 && <span className="mb-2 block text-caption text-muted-foreground">{c18.and}</span>}
                    {g.any_of.length > 1 && <span className="text-caption text-muted-foreground">{c18.oneOf} </span>}
                    <Chips codes={g.any_of} titles={titles} joiner={c18.or} i18n={i18n} />
                  </li>
                ))}
              </ul>
            )}
            {texts.length === 1 && <p className={`${mine.length ? "mt-3" : "mt-1"} [overflow-wrap:anywhere]`}>{texts[0]}</p>}
            {texts.length > 1 && (
              <ul className={`${mine.length ? "mt-3" : "mt-1"} list-disc pl-5 marker:text-muted-foreground`}>
                {texts.map((tx) => (
                  <li key={tx} className="[overflow-wrap:anywhere]">
                    {tx}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
/** Prerequisite-graph nodes: glass chips with the code and title. `titles` null: a placeholder bar while titles load. */
function Chips({ codes, titles, joiner, i18n }: { codes: string[]; titles: Map<string, string> | null; joiner?: string; i18n: I18n }) {
  const chips = codes.map((code, i) => {
    const t = titles?.get(code);
    return (
      <span key={code} className="inline-flex max-w-full items-baseline">
        {joiner && i > 0 && <span className="mr-2 text-caption text-muted-foreground">{joiner}</span>}
        <Link
          href={i18n.href(`/course/${code}`)}
          title={t ? `${code} ${t}` : code}
          data-plan-chip={code}
          className="tactile-sm relative inline-flex min-w-0 max-w-full items-baseline gap-2 rounded-md border bg-glass px-2.5 py-1.5 text-caption hover:border-border-hover hover:bg-glass-hover pointer-coarse:min-h-11 pointer-coarse:items-center"
        >
          <span className="label-mono">{code}</span>
          {t && <span className="min-w-0 truncate font-normal">{t}</span>}
          {!titles && <span aria-hidden className="skeleton h-3 w-24 self-center" />}
          <LinkPending className="inset-x-2 bottom-0" />
        </Link>
      </span>
    );
  });
  return <span className="mt-1 flex flex-wrap gap-2">{chips}</span>;
}
