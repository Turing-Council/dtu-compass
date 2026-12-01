// /compare?c=02105,01017 (PLAN-11). Pure (no framework imports), tested in tests/compare.test.mjs.

export const MAX_COMPARE = 4;
// Same shape proxy.ts accepts for a course code.
const CODE = /^[A-Z0-9]{1,10}$/;

/**
 * The codes in `c` (or `codes`; repeated and/or comma- or space-separated), upper-cased and de-duplicated.
 * `invalid` are entries that can't be a course code; `extra` is how many valid ones were dropped past MAX_COMPARE.
 */
export function readCodes(sp: Record<string, string | string[] | undefined>): { codes: string[]; invalid: string[]; extra: number } {
  const raw = [sp.c, sp.codes].flat().flatMap((v) => (v ?? "").split(/[\s,]+/));
  const seen = [...new Set(raw.map((s) => s.toUpperCase()).filter(Boolean))];
  const valid = seen.filter((s) => CODE.test(s));
  return { codes: valid.slice(0, MAX_COMPARE), invalid: seen.filter((s) => !CODE.test(s)), extra: Math.max(0, valid.length - MAX_COMPARE) };
}
