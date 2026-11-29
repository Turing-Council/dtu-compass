import Link from "next/link";
import type { ReactNode } from "react";
import { api, ApiError, type RecommendIn, type Recommendation, type Schemas } from "@/lib/api/client";
import { matchBand, reasons } from "@/lib/discover";
import { ects, periodLabel } from "@/lib/format";
import { plural } from "@/lib/grades";
import type { I18n, Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { readState, toFilter } from "@/lib/search-params";

const PAGE_SIZE = 20; // REC-08: paginated, never more than 50

const pick = (locale: Locale, en?: string | null, da?: string | null) => (locale === "da" ? (da ?? en) : (en ?? da)) ?? null;

/**
 * Recommendations (REC-01…05, REC-08) for a basket and the /discover form's fields (`interests`, the shared
 * filters, and `cursor` / `offset` / `top` from the "next page" button). Rendered by the page for a plain GET
 * (no JS: interests only) and returned by the `recommend` server action (with the basket from localStorage).
 * The pager is a set of form fields, so it works the same in both.
 */
export async function DiscoverResults({ basket, params }: { basket: string[]; params: Record<string, string[]> }) {
  const i18n = await getI18n();
  const d = i18n.t.discover;
  const interests = (params.interests?.[0] ?? "").trim().slice(0, 2000);
  if (basket.length === 0 && !interests) {
    return (
      <Box>
        <p className="font-medium text-foreground">{d.introTitle}</p>
        <p className="mt-1">{d.introBody}</p>
      </Box>
    );
  }
  const cursor = params.cursor?.[0] || undefined;
  const offset = cursor ? Math.max(0, Math.floor(Number(params.offset?.[0])) || 0) : 0;
  let res: Schemas["RecommendCoursesOut"];
  try {
    res = await api.recommendCourses({
      basket_codes: basket,
      interests_text: interests || null,
      filter: toFilter(readState(params)) as RecommendIn["filter"],
      limit: PAGE_SIZE,
      cursor,
    });
  } catch (e) {
    return <Failure error={e} i18n={i18n} />;
  }
  const top = (cursor && Number(params.top?.[0])) || res.items[0]?.score || 0;
  const met = res.prereqs_unlocked.courses.filter((u) => u.mandatory_met);
  const { t, tag, href } = i18n;

  return (
    <div>
      <div className="border-b pb-3">
        <h2 id="results-heading" className="font-medium">
          {plural(res.total, t.units.course[0], t.units.course[1], tag)}
        </h2>
        <p className="mt-1 text-caption font-normal text-muted-foreground">{d.resultsHint}</p>
      </div>

      {res.basket_ignored.length > 0 && <Box>{d.ignored(res.basket_ignored.map((b) => b.code).join(", "))}</Box>}

      {!cursor && res.prereqs_unlocked.count > 0 && (
        <details className="mt-4 rounded-lg border bg-card px-4 py-3">
          <summary className="flex min-h-9 cursor-pointer items-center font-medium">{d.unlocked(met.length)}</summary>
          {met.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {met.map((u) => (
                <li key={u.code} className="text-caption">
                  <Link href={href(`/course/${u.code}`)} className="hover:underline">
                    <span className="label-mono mr-2 text-muted-foreground">{u.code}</span>
                    <span className="font-medium [overflow-wrap:anywhere]">{u.title_en ?? u.code}</span>
                  </Link>{" "}
                  <span className="font-normal text-muted-foreground">
                    {d.via} {u.via.join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {res.prereqs_unlocked.count > met.length && (
            <p className="mt-2 text-caption font-normal text-muted-foreground">{d.unlockedPartly(res.prereqs_unlocked.count - met.length)}</p>
          )}
        </details>
      )}

      {res.items.length === 0 ? (
        <Box>{d.zero}</Box>
      ) : (
        <ol className="mt-2">
          {res.items.map((c, i) => (
            <Row key={c.code} c={c} rank={offset + i + 1} top={top} i18n={i18n} />
          ))}
        </ol>
      )}

      {(res.next_cursor || cursor) && (
        <div className="mt-6 flex flex-wrap items-center gap-6 text-caption">
          <input type="hidden" name="top" value={String(top)} />
          <input type="hidden" name="offset" value={String(offset + res.items.length)} />
          {cursor && (
            <button type="submit" name="cursor" value="" className="inline-flex min-h-11 items-center text-link underline">
              {d.first}
            </button>
          )}
          {res.next_cursor && (
            <button type="submit" name="cursor" value={res.next_cursor} className="inline-flex min-h-11 items-center text-link underline">
              {d.next(PAGE_SIZE)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ c, rank, top, i18n }: { c: Recommendation; rank: number; top: number; i18n: I18n }) {
  const { t, tag, href, label, locale } = i18n;
  const d = t.discover;
  const band = matchBand(c.score, top);
  const why = reasons(c.breakdown, c.score); // a share only when there is more than one input to share it
  const facts = [
    c.ects != null && `${ects(c.ects, tag)} ECTS`,
    c.offered_periods.map((p) => periodLabel(p, t.periods)).join(", "),
    c.level.map(label).join(", "),
    c.language.map(label).join(", "),
  ].filter(Boolean);
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2 border-b py-4 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto] sm:gap-x-4">
      <span className="label-mono pt-0.5 text-muted-foreground tabular-nums">{rank}</span>
      <div className="min-w-0">
        <Link href={href(`/course/${c.code}`)} className="group block rounded-sm text-pretty">
          <span className="label-mono mr-2 text-muted-foreground">{c.code}</span>
          <span className="font-medium [overflow-wrap:anywhere] group-hover:underline">{pick(locale, c.title_en, c.title_da) ?? c.code}</span>
        </Link>
        <p className="mt-1 text-caption font-normal text-muted-foreground">{facts.join(" · ")}</p>
        <ul aria-label={d.shareTitle} className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption">
          {why.map((r) => (
            <li key={r.code ?? "text"} className="inline-flex items-baseline gap-1.5">
              {r.code ? (
                <Link href={href(`/course/${r.code}`)} className="hover:underline">
                  {d.because(r.code)}
                </Link>
              ) : (
                d.interestsMatch
              )}
              {why.length > 1 && (
                <span className="font-mono text-label text-muted-foreground tabular-nums" title={d.shareTitle}>
                  {r.pct}%
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="col-start-2 mt-2 inline-flex items-center gap-2 text-caption sm:col-start-3 sm:mt-0 sm:justify-end sm:self-start">
        <span aria-hidden className="flex gap-0.5">
          {[0, 1, 2].map((k) => (
            <span key={k} className={`h-3 w-1 rounded-full ${k < 3 - band ? "bg-foreground" : "bg-border"}`} />
          ))}
        </span>
        <span className="whitespace-nowrap">{d.bands[band]}</span>
      </p>
    </li>
  );
}

function Failure({ error, i18n }: { error: unknown; i18n: I18n }) {
  const d = i18n.t.discover;
  const code = error instanceof ApiError ? error.body?.code : undefined;
  const search = (
    <Link href={i18n.href("/search")} className="text-link underline">
      {d.searchInstead}
    </Link>
  );
  if (code === "embeddings_unavailable") return <Box>{d.noEmbeddings} {search}.</Box>;
  if (code === "embedding_model_unavailable") return <Box>{d.noTextModel}</Box>;
  if (error instanceof ApiError && error.status === 422) return <Box>{d.invalid(error.body?.message ?? i18n.t.searchPage.invalidFallback)}</Box>;
  return <Box>{d.unavailable} {search}.</Box>;
}

function Box({ children }: { children: ReactNode }) {
  return <div className="mt-4 rounded-md border border-dashed px-4 py-6 text-muted-foreground">{children}</div>;
}
