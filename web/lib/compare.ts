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

/** The compare tray (I-4): `codes` with `code` added, or unchanged and `full` when MAX_COMPARE are already in it. */
export function addCompare(codes: string[], code: string): { codes: string[]; full: boolean } {
  if (codes.includes(code)) return { codes, full: false };
  if (codes.length >= MAX_COMPARE) return { codes, full: true };
  return { codes: [...codes, code], full: false };
}

/** The compare bar's press: `code` put in or taken out. `full` when four are in it and this is not one of them. */
export function toggleCompare(codes: string[], code: string): { codes: string[]; full: boolean } {
  return codes.includes(code) ? { codes: codes.filter((c) => c !== code), full: false } : addCompare(codes, code);
}

/** The tray as kept in localStorage (untrusted): valid, unique codes, at most MAX_COMPARE. */
export function readTray(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? [...new Set(list.filter((c): c is string => typeof c === "string" && CODE.test(c)))].slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}

/** The localStorage key of the courses chosen to compare. */
export const COMPARE_KEY = "compare";
const listeners = new Set<() => void>();

/** The tray in this browser as stored text, or null when the browser does not let us read. */
export function readCompareHere(): string | null {
  try {
    return localStorage.getItem(COMPARE_KEY);
  } catch {
    return null;
  }
}

/** Keeps the tray in this browser, and everything on the page that shows it follows. False when the browser did not keep it. */
export function setCompareHere(codes: readonly string[]): boolean {
  try {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(codes));
  } catch {
    return false;
  }
  for (const f of listeners) f();
  return true;
}

/** Calls `changed` after a change here or in another tab. */
export function subscribeCompare(changed: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === COMPARE_KEY || e.key === null) changed();
  };
  listeners.add(changed);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(changed);
    removeEventListener("storage", onStorage);
  };
}
