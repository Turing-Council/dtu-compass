// The footer's dates: one per source (CAT-12), never one date for all of them. Pure, tested in tests/sources.test.mjs.

export type SourceDates = { info?: string | null; grades?: string | null; evals?: string | null };
export type SourceLine = { key: "info" | "grades" | "evals" | "both"; date: string };

/** One line per source with a date; grades and evaluations share a line when they are from the same day. */
export function sourceLines(d: SourceDates): SourceLine[] {
  const lines: SourceLine[] = [];
  if (d.info) lines.push({ key: "info", date: d.info });
  if (d.grades && d.grades === d.evals) lines.push({ key: "both", date: d.grades });
  else {
    if (d.grades) lines.push({ key: "grades", date: d.grades });
    if (d.evals) lines.push({ key: "evals", date: d.evals });
  }
  return lines;
}
