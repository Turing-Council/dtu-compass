// Bringing in a whole plan (ACC-01, SHR-01, SHR-03): what a paste, a file or a link is, and what the preview says of it. Pure.
import { capital, fill, type Locale, plural, type S, termIn, termName } from "./plan-text.ts";
import { listText } from "./plan-words.ts";
import { asCopy, isMain, isPlanLink, mainTerms, ordinal, type Plan, semesterOf } from "./plan.ts";

/** The "v1.…" of a pasted plan link, or null for any other text. */
export const linkPart = (text: string): string | null => (isPlanLink(text) ? (/v1\.[\w-]*/.exec(text)?.[0] ?? null) : null);

/** Whether a link says what was passed. Then its owner can take it back as their own plan. */
export const hasResults = (plan: Plan) => plan.items.some((i) => i.status !== "planned" || i.grade != null);

/** The plan of a link as somebody else's (SHR-03) or as the student's own. */
export const takeOver = (plan: Plan, own: boolean): Plan => (own ? plan : asCopy(plan));

/** One line per semester of the preview: "Autumn 2026", "02452, 02456 and 38400 in January". */
export function previewLines(s: S, plan: Plan, locale: Locale): { term: string; name: string; text: string }[] {
  const starts = plan.items.map((i) => i.start_term);
  const semesters = [...new Set(starts.map(semesterOf))].sort((a, b) => a - b);
  return semesters.map((sem) => {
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
}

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
