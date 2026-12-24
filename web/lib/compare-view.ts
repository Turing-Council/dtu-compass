// Pure rules of the compare page (PLAN-11). No framework imports, tested in tests/compare-view.test.mjs.

/** The query of a comparison, the address people copy: "?c=02105,02452&differs=1". Nothing chosen: "". */
export function compareQuery(codes: readonly string[], differs = false): string {
  if (codes.length === 0) return "";
  return `?c=${codes.map(encodeURIComponent).join(",")}${differs ? "&differs=1" : ""}`;
}

/** Every pair DTU gives points for only once: one course names the other in its no-credit-with codes. */
export function overlapPairs(courses: readonly { code: string; point_lock_codes: readonly string[] }[]): [string, string][] {
  return courses.flatMap((a, i) =>
    courses.slice(i + 1).flatMap((b): [string, string][] => (a.point_lock_codes.includes(b.code) || b.point_lock_codes.includes(a.code) ? [[a.code, b.code]] : [])),
  );
}

/** A line says the same for every course: at least two courses, and every one has this value. */
export const allSame = (keys: readonly string[]): boolean => keys.length > 1 && keys.every((k) => k === keys[0]);

/**
 * The two courses a phone shows, the one shown longest first. `wanted` keeps what was chosen; codes that are no longer
 * compared drop out and the first others fill in.
 */
export function shownPair(wanted: readonly string[], codes: readonly string[]): string[] {
  const kept = wanted.filter((c) => codes.includes(c)).slice(-2);
  return [...kept, ...codes.filter((c) => !kept.includes(c))].slice(0, 2);
}

/** A press on a code: it takes the place of the course that has been shown longest. */
export const showCode = (shown: readonly string[], code: string): string[] => (shown.includes(code) ? [...shown] : [...shown, code].slice(-2));
