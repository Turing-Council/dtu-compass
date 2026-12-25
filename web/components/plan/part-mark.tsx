import type { Part } from "./part-colours";

const COLOUR = { programme: "bg-cat-programme", foundation: "bg-cat-foundation", elective: "bg-cat-elective", thesis: "bg-cat-thesis" } as const;

/**
 * The small square of a part of the degree, as in the list beside the ring, before the number of a course. Grey while the
 * part is not known; nothing when the plan has no rules. The word stands beside it ("5 ECTS · Programme"), so it is not
 * read out. `className` has its size and where it sits.
 */
export const PartMark = ({ part, className }: { part: Part; className: string }) => part !== undefined && <span aria-hidden data-part={part ?? ""} className={`shrink-0 rounded-[3px] ${part ? COLOUR[part] : "bg-border-strong"} ${className}`} />;

/** Before a number in a line of text: as high as its digits. */
export const IN_TEXT = "mr-1.5 inline-block size-2.5";
