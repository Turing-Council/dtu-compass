import type { ReactNode } from "react";
import { CourseCard } from "@/components/course-card";
import { buttonVariants } from "@/components/ui/button-variants";
import { api, ApiError, getThresholds, type RecommendIn, type Schemas } from "@/lib/api/client";
import { isWeak, rankBand, reasons, TOP_FEW } from "@/lib/discover";
import { plural } from "@/lib/grades";
import type { I18n, Locale } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { readState, toFilter } from "@/lib/search-params";
import type { Thresholds } from "@/lib/thresholds";

const PAGE_SIZE = 20; // REC-08: paginated, never more than 50
const VIA_SHOWN = 3;

const pick = (locale: Locale, en?: string | null, da?: string | null) => (locale === "da" ? (da ?? en) : (en ?? da)) ?? null;

/**
 * Recommendations (REC-01…05, REC-08) for a basket and the /discover form's fields (`interests`, the shared
 * filters, and `cursor` / `offset` from the pager buttons). Rendered by the `recommend` server function, for a
 * hydrated page and for a form posted without JS alike. The pager is form buttons, so it works the same in both.
 */
export async function DiscoverResults({ basket, params }: { basket: string[]; params: Record<string, string[]> }) {
  const i18n = await getI18n();
  const d = i18n.t.discover;
  const interests = (params.interests?.[0] ?? "").trim().slice(0, 2000);
  if (basket.length === 0 && !interests) return <Intro i18n={i18n} />;
  const cursor = params.cursor?.[0] || undefined;
  const offset = cursor ? Math.max(0, Math.floor(Number(params.offset?.[0])) || 0) : 0;
  let res: Schemas["RecommendCoursesOut"];
  let titles: Map<string, string>;
  let thresholds: Thresholds;
  try {
    [res, titles, thresholds] = await Promise.all([
      api.recommendCourses({
        basket_codes: basket,
        interests_text: interests || null,
        filter: toFilter(readState(params)) as RecommendIn["filter"],
        limit: PAGE_SIZE,
        cursor,
      }),
      // The basket's titles, for "Based on 02105 Algorithms…" (the page has no other copy of them).
      basket.length
        ? api.getCourses({ codes: basket, detail: "summary" }).then(
            (r) => new Map(r.courses.map((c) => [c.code, pick(i18n.locale, c.title_en, c.title_da) ?? ""])),
            () => new Map<string, string>(),
          )
        : new Map<string, string>(),
      getThresholds(),
    ]);
  } catch (e) {
    return <Failure error={e} i18n={i18n} />;
  }
  const { t, tag, href } = i18n;
  const named = (code: string) => `${code} ${titles.get(code) ?? ""}`.trim();
  const inputs = res.basket_used.length + (res.text_weight > 0 ? 1 : 0);
  const met = res.prereqs_unlocked.courses.filter((u) => u.mandatory_met);

  return (
    <div>
      <div className="border-b pb-3">
        <h2 id="results-heading" className="text-h2">
          {plural(res.total, t.units.course[0], t.units.course[1], tag)}
        </h2>
        <p className="mt-1 text-caption font-normal text-muted-foreground">{d.resultsHint}</p>
        {inputs === 1 ? (
          <p className="mt-1 text-caption font-normal">{d.allBasedOn(res.basket_used[0] ? named(res.basket_used[0]) : d.yourInterests)}</p>
        ) : (
          <p className="mt-1 text-caption font-normal text-muted-foreground">{d.shareLegend}</p>
        )}
      </div>

      {!cursor && res.items[0] && isWeak(res.items[0].score) && <Box>{d.weak}</Box>}
      {res.basket_ignored.length > 0 && <Box>{d.ignored(res.basket_ignored.map((b) => b.code).join(", "))}</Box>}

      {!cursor && res.prereqs_unlocked.count > 0 && (
        <details className="glass mt-4 rounded-lg border px-4 py-3">
          <summary className="flex min-h-9 cursor-pointer items-center font-medium">{d.unlocked(met.length)}</summary>
          {met.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {met.map((u) => {
                const via = [...new Set(u.via)];
                return (
                  <li key={u.code} className="text-caption">
                    <a href={href(`/course/${u.code}`)} className="hover:underline">
                      <span className="label-mono mr-2 text-muted-foreground">{u.code}</span>
                      <span className="font-medium [overflow-wrap:anywhere]">{u.title_en ?? u.code}</span>
                    </a>{" "}
                    <span className="font-normal text-muted-foreground">
                      {d.via} {via.slice(0, VIA_SHOWN).join(", ")}
                      {via.length > VIA_SHOWN && ` ${d.more(via.length - VIA_SHOWN)}`}
                    </span>
                  </li>
                );
              })}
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
        <ol className="mt-4 grid gap-3 xl:grid-cols-2">
          {res.items.map((c, i) => {
            const rank = offset + i + 1;
            const band = rankBand(rank);
            const why = reasons(c.breakdown, c.score);
            return (
              <CourseCard key={c.code} c={c} rank={rank} i18n={i18n} thresholds={thresholds} plainLink>
                {band !== 2 && <span className="label-mono mt-1 block text-muted-foreground">{d.bands[band]}</span>}
                {inputs > 1 && rank <= TOP_FEW && (
                  <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-caption font-normal">
                    {why.top.map((r) => (
                      <li key={r.code ?? "text"}>
                        {d.basedOn(r.code ? named(r.code) : d.yourInterests)}{" "}
                        <span className="font-mono text-label text-muted-foreground tabular-nums">{r.pct}%</span>
                      </li>
                    ))}
                    {why.more > 0 && <li className="text-muted-foreground">{d.more(why.more)}</li>}
                  </ul>
                )}
              </CourseCard>
            );
          })}
        </ol>
      )}

      {(res.next_cursor || cursor) && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <input type="hidden" name="offset" value={String(offset + res.items.length)} />
          {cursor && (
            <button type="submit" name="cursor" value="" className={buttonVariants({ variant: "secondary", size: "lg" })}>
              {d.first}
            </button>
          )}
          {res.next_cursor && (
            <button type="submit" name="cursor" value={res.next_cursor} className={buttonVariants({ variant: "secondary", size: "lg" })}>
              {d.next(PAGE_SIZE)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Intro({ i18n }: { i18n: I18n }) {
  const d = i18n.t.discover;
  return (
    <Box>
      <p className="font-medium text-foreground">{d.introTitle}</p>
      <p className="mt-1">{d.introBody}</p>
    </Box>
  );
}

/** A friendly stop when the caller is over the /discover rate limit (lib/rate-limit.ts). */
export function RateLimited({ i18n }: { i18n: I18n }) {
  const d = i18n.t.discover;
  return <Box>{d.rateLimited}</Box>;
}

function Failure({ error, i18n }: { error: unknown; i18n: I18n }) {
  const d = i18n.t.discover;
  const code = error instanceof ApiError ? error.body?.code : undefined;
  if (code === "embedding_model_unavailable") return <Box>{d.noTextModel}</Box>;
  if (error instanceof ApiError && error.status === 422) return <Box>{d.invalid(error.body?.message ?? i18n.t.searchPage.invalidFallback)}</Box>;
  return (
    <Box>
      <p className="text-foreground">{code === "embeddings_unavailable" ? d.noEmbeddings : d.unavailable}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          {d.retry}
        </button>
        <span>
          {d.orSearch}{" "}
          <a href={i18n.href("/search")} className="text-link underline">
            {d.searchInstead}
          </a>
        </span>
      </p>
    </Box>
  );
}

function Box({ children }: { children: ReactNode }) {
  return <div className="glass mt-4 rounded-lg border border-dashed px-4 py-6 text-muted-foreground">{children}</div>;
}

/** Stands in for the results while a re-rank is in flight: same grid and card size as DiscoverResults, so nothing jumps. */
export function ResultsSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton mt-1 h-6 w-40" />
      <ol className="mt-4 grid gap-3 xl:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="glass flex min-h-56 flex-col gap-3 rounded-lg border p-5">
            <div className="skeleton h-5 w-28" />
            <div className="skeleton h-6 w-4/5" />
            <div className="skeleton h-4 w-2/5" />
            <div className="mt-auto grid grid-cols-2 gap-6 border-t pt-3">
              <div className="skeleton h-12" />
              <div className="skeleton h-12" />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
