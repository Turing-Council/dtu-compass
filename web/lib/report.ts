// FDB-01 / FDB-04: what the course page's "Report a data issue" control may send. Pure (no framework imports), tested
// in tests/report.test.mjs. The server function takes the browser's input through `cleanReport`, which keeps exactly
// the three fields report_data_issue needs: no page URL (it may carry a `#v1…` plan link), no plan, nothing stored in
// the browser. Anything else a client adds is dropped here.

export const KINDS = ["schedule", "prereqs", "grades", "other"] as const;
export type Kind = (typeof KINDS)[number];

/** The API's cap on the note (`ReportDataIssueIn.note`). */
export const MAX_NOTE_BYTES = 4096;

export const noteBytes = (s: string) => new TextEncoder().encode(s).length;

export type CleanReport = { course_code: string; kind: Kind; note: string | null };

/**
 * The report to send, `"bot"` when the honeypot field (`hp_field`, hidden from people) is filled in (answer as if it
 * worked and send nothing), or null when the input isn't a valid report.
 */
export function cleanReport(raw: unknown): CleanReport | "bot" | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.hp_field === "string" && r.hp_field !== "") return "bot";
  const { code, kind, note } = r;
  if (typeof code !== "string" || !/^[A-Z0-9]{1,10}$/.test(code)) return null;
  if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) return null;
  if (note !== undefined && note !== null && typeof note !== "string") return null;
  const text = (note ?? "").trim();
  if (noteBytes(text) > MAX_NOTE_BYTES) return null;
  return { course_code: code, kind: kind as Kind, note: text || null };
}
