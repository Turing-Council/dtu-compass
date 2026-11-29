// Pure display helpers (no framework imports, so node:test can load this file directly).

/** A number with fixed decimals, or null for missing data (CAT-11: never render 0 for "no data"). */
export function fixed(v: number | null | undefined, digits = 1): string | null {
  return v == null ? null : v.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** ECTS without a trailing ".0": 5, 7.5, 2.5. */
export function ects(v: number | null | undefined): string | null {
  return v == null ? null : v.toLocaleString("en", { maximumFractionDigits: 1 });
}

const PERIODS: Record<string, string> = {
  autumn: "Autumn",
  jan: "January",
  spring: "Spring",
  jun: "June",
  jul: "July",
  aug: "August",
};

/** "autumn" → "Autumn", "jun" → "June"; unknown values pass through. */
export function periodLabel(p: string): string {
  return PERIODS[p] ?? p;
}

/** "2025-autumn" → "Autumn 2025"; anything else passes through. */
export function termLabel(term: string): string {
  const m = /^(\d{4})-(\w+)$/.exec(term);
  return m && PERIODS[m[2]] ? `${PERIODS[m[2]]} ${m[1]}` : term;
}

/** karakterer.dtu.dk exam period of a term: autumn and January → Winter-<year of autumn>, the rest Summer-<year>. */
export function examPeriod(term: string): string | null {
  const m = /^(\d{4})-(\w+)$/.exec(term);
  if (!m) return null;
  const year = Number(m[1]);
  if (m[2] === "autumn") return `Winter-${year}`;
  if (m[2] === "jan") return `Winter-${year - 1}`;
  return `Summer-${year}`;
}

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;
export const HALVES = ["8–12", "13–17"] as const;

// DTU's weekly timetable: block -> [day index, half (0 morning, 1 afternoon, 2 evening)].
const BLOCKS: Record<string, [number, number]> = {
  "1A": [0, 0],
  "1B": [3, 1],
  "2A": [0, 1],
  "2B": [3, 0],
  "3A": [1, 0],
  "3B": [4, 1],
  "4A": [1, 1],
  "4B": [4, 0],
  "5A": [2, 0],
  "5B": [2, 1],
  "7": [1, 2],
};

/** Where a slot code (E1A, F7) sits in the week, or null for codes outside the grid. */
export function slotCell(slot: string): { season: "E" | "F"; day: number; half: number; block: string } | null {
  const m = /^([EF])(\d[AB]?)$/.exec(slot);
  const cell = m && BLOCKS[m[2]];
  return cell ? { season: m[1] as "E" | "F", day: cell[0], half: cell[1], block: m[2] } : null;
}

/** "E1A" → "Mon 8–12"; null for unknown codes. */
export function slotTime(slot: string): string | null {
  const c = slotCell(slot);
  if (!c) return null;
  return `${["Mon", "Tue", "Wed", "Thu", "Fri"][c.day]} ${c.half === 2 ? "18–22" : HALVES[c.half]}`;
}

/** Weekly times of a set of slot codes, in week order and without repeats: ["Mon 8–12", "Thu 13–17"]. */
export function slotTimes(slots: string[]): string[] {
  const cells = slots.flatMap((s) => {
    const c = slotCell(s);
    return c ? [{ c, s }] : [];
  });
  cells.sort((a, b) => a.c.day - b.c.day || a.c.half - b.c.half);
  return [...new Set(cells.map(({ s }) => slotTime(s)!))];
}

/** Initials for an avatar: "Anne Marie Jensen" → "AJ". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
