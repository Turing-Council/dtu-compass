import type { CategoryKind } from "@/lib/programme";

/** The part of the degree a course counts in. Null: no rules, or not known yet; then the colour is a quiet grey. */
export type Part = CategoryKind | null | undefined;

/** The left edge of a course. */
export const PART_EDGE = { programme: "border-l-cat-programme", foundation: "border-l-cat-foundation", elective: "border-l-cat-elective", thesis: "border-l-cat-thesis" } as const;
export const partEdge = (part: Part) => (part ? PART_EDGE[part] : "border-l-border-strong");

/** Its colour as the text colour, for what draws with `currentColor` (the ring, the bars). */
export const PART_INK = { programme: "text-cat-programme", foundation: "text-cat-foundation", elective: "text-cat-elective", thesis: "text-cat-thesis" } as const;
