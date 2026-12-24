// Bringing in a whole plan (ACC-01, SHR-01, SHR-03): what a paste, a file or a link is, and what the preview says of it. Pure.
import { capital, ectsText, fill, type Locale, plural, type S, termIn, termName } from "./plan-text.ts";
import { listText } from "./plan-words.ts";
import { asCopy, isMain, isPlanLink, mainTerms, MAX_ITEMS, ordinal, type Plan, semesterOf } from "./plan.ts";

/** The "v1.…" of a pasted plan link, or null for any other text. */
export const linkPart = (text: string): string | null => (isPlanLink(text) ? (/v1\.[\w-]*/.exec(text)?.[0] ?? null) : null);

/** What is behind `#` of a page's address when it is meant to be a plan, of this version or a newer one. "Skip to content" is not. */
export const isPlanHash = (hash: string) => /^v\d+\./.test(hash);

/** Text that is no study plan but a plan that can't be read. It may hold grades, so it is never sent to be read as text. */
export const brokenPlan = (text: string): "importNoPlan" | "importNotFile" | null => (text.trim().startsWith("{") ? "importNotFile" : text.includes("/plan/import#") ? "importNoPlan" : null);

/** Whether a link says what was passed. Then its owner can take it back as their own plan. */
export const hasResults = (plan: Plan) => plan.items.some((i) => i.status !== "planned" || i.grade != null);

/** The plan of a link as somebody else's (SHR-03) or as the student's own. */
export const takeOver = (plan: Plan, own: boolean): Plan => (own ? plan : asCopy(plan));

/** One line per semester of the preview: "Autumn 2026", "02452, 02456 and 38400 in January". The thesis has the last one. */
export function previewLines(s: S, plan: Plan, locale: Locale): { term: string; name: string; text: string }[] {
  const starts = plan.items.map((i) => i.start_term);
  const semesters = [...new Set(starts.map(semesterOf))].sort((a, b) => a - b);
  const lines = semesters.map((sem) => {
    const terms = [...new Set(starts.filter((t) => semesterOf(t) === sem))].sort((a, b) => ordinal(a) - ordinal(b));
    const codes = (t: string) => plan.items.filter((i) => i.start_term === t).map((i) => i.code);
    const main = terms.find(isMain);
    const inMonth = (t: string) => fill(s.previewIn, { codes: listText(codes(t), locale), month: termIn(t, locale).replace(/ \d{4}$/, "") });
    const shorts = terms.filter((t) => t !== main).map(inMonth);
    const first = main && codes(main);
    if (!main && terms.length === 1) return { term: terms[0], name: termName(terms[0], locale), text: codes(terms[0]).join(", ") };
    // Without a short period the last one needs no "and": the line is a list, not a sentence.
    const text = first ? (shorts.length ? listText([...first, ...shorts], locale) : first.join(", ")) : listText(shorts, locale);
    return { term: terms[0], name: main ? termName(main, locale) : termName(terms[0], locale), text };
  });
  const { thesis } = plan;
  return thesis ? [...lines, { term: "thesis", name: s.part_thesis, text: `${termName(thesis.start_term, locale)}, ${fill(s.sum, { n: ectsText(thesis.ects, locale) })}` }] : lines;
}

/** "1 passed, 1 failed, 2 grades": only what is there, null when there is nothing. */
export function resultsText(s: S, plan: Plan): string | null {
  const count = (is: (i: Plan["items"][number]) => boolean) => plan.items.filter(is).length;
  const [passed, failed, grades] = [count((i) => i.status === "passed"), count((i) => i.status === "failed"), count((i) => i.grade != null)];
  return [passed && fill(s.previewPassed, { n: passed }), failed && fill(s.previewFailed, { n: failed }), grades && plural(s, "previewGrades", grades)].filter(Boolean).join(", ") || null;
}

const LINES = 3; // of those that could not be read
const LINE_LENGTH = 60;
/** The row about lines of the text that could not be read, with the first of them; null when all could. */
export function unreadRow(s: S, lines: string[], locale: Locale): { title: string; text: string } | null {
  if (!lines.length) return null;
  const short = (l: string) => `“${l.length > LINE_LENGTH ? `${l.slice(0, LINE_LENGTH - 1).trimEnd()}…` : l}”`;
  const more = lines.length - LINES;
  const shown = [...lines.slice(0, LINES).map((l) => short(l.trim())), ...(more > 0 ? [fill(s.previewUnreadMore, { n: more })] : [])];
  return { title: plural(s, "previewUnread", lines.length), text: fill(s.previewUnreadText, { lines: listText(shown, locale) }) };
}

/** The row about a text with more courses than a plan can have; null for any other. */
export const overRow = (s: S, courses: number): { title: string; text: string } | null =>
  courses > MAX_ITEMS ? { title: fill(s.previewOver, { n: MAX_ITEMS }), text: fill(s.previewOverText, { n: courses }) } : null;

/** The row about courses that came without a semester; null when all had one. */
export function noTermRow(s: S, codes: string[], term: string, locale: Locale): { title: string; text: string } | null {
  if (!codes.length) return null;
  return { title: plural(s, "previewNoTerm", codes.length), text: capital(fill(s.previewNoTermText, { codes: listText(codes, locale), term: termIn(term, locale) })) };
}

/** Where courses without a semester go: the first autumn or spring from `start` (the coming one) that has no course yet. */
export function freeTerm(rows: readonly { term: string | null }[], start: string): string {
  const taken = new Set(rows.flatMap((r) => (r.term ? [semesterOf(r.term)] : [])));
  return mainTerms(start, taken.size + 1).find((t) => !taken.has(semesterOf(t)))!;
}
