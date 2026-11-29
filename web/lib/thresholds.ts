// The display thresholds come from get_dataset_info(include=["formulas"]) (backend/dtuca/domain/metrics.py), so the
// text on /methodology and the numbers on screen can't drift apart (#76). Pure: no framework imports, tested in
// tests/thresholds.test.mjs; the per-release cache and the API call are `getThresholds` in lib/api/client.ts.

/** How long the process keeps the thresholds besides the release id: an API deploy can change a cut-off without a new data release. */
export const THRESHOLDS_TTL_MS = 10 * 60 * 1000;

/** Is a cached entry still good for `release` at `now`? */
export const thresholdsFresh = (c: { release: number; at: number } | null, release: number, now: number): boolean =>
  !!c && c.release === release && now - c.at < THRESHOLDS_TTL_MS;

export type Thresholds = {
  /** Below this many students or responses a share is noise: counts only (`MIN_SHARE_N`). */
  minShareN: number;
  /** Below this many a number is marked "small sample" (`SMALL_SAMPLE`, UX-05). */
  smallSample: number;
  /** Below this many evaluation responses a warning appears (`FEW_RESPONSES`, CRS-05). */
  fewResponses: number;
};

/** Used for a value the API doesn't publish (an older API). A failed call is never answered with these: see getThresholds. */
export const FALLBACK_THRESHOLDS: Thresholds = { minShareN: 5, smallSample: 30, fewResponses: 10 };

const NAMES = { minShareN: "MIN_SHARE_N", smallSample: "SMALL_SAMPLE", fewResponses: "FEW_RESPONSES" } as const;

/** The thresholds in `formulas[].thresholds`; each value the API lacks (or gives as something unusable) stays the fallback. */
export function parseThresholds(formulas: { thresholds: { name: string; value: number }[] }[] | undefined): Thresholds {
  const published = (formulas ?? []).flatMap((f) => f.thresholds);
  const read = (key: keyof Thresholds) => {
    const v = published.find((t) => t.name === NAMES[key])?.value;
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : FALLBACK_THRESHOLDS[key];
  };
  return { minShareN: read("minShareN"), smallSample: read("smallSample"), fewResponses: read("fewResponses") };
}
