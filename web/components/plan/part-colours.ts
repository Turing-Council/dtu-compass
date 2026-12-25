import type { CategoryKind } from "@/lib/programme";

/** The part of the degree a course counts in. Null: not known yet, or it counts in none. Undefined: the plan has no rules. */
export type Part = CategoryKind | null | undefined;

/** Its colour as the text colour, for what draws with `currentColor` (the ring, the bars). */
export const PART_INK = { programme: "text-cat-programme", foundation: "text-cat-foundation", elective: "text-cat-elective", thesis: "text-cat-thesis" } as const;
