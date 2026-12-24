// A link to a plan (SHR-01): what the owner puts in it and which plan it was made from. Pure.
import { forLink, type LinkChoices, type Plan } from "./plan.ts";

/** Both switches, off until the owner turns them on. */
export const NOTHING_MORE: Required<LinkChoices> = { status: false, grades: false };

/** One switch pressed. Grades say what was passed, so they bring the status with them, and go when it goes. */
export function switchChoice(c: Required<LinkChoices>, which: keyof LinkChoices, on: boolean): Required<LinkChoices> {
  if (which === "grades") return { status: c.status || on, grades: on };
  return { status: on, grades: on && c.grades };
}

/** An answer to "make a link": the address, or why there is none. `key`: what it holds. */
export type MadeLink = { key: string } & ({ url: string } | { failed: "again" | "too-big" });

/** What a link with these choices holds. Two states of a plan with the same key have the same link. */
export const linkKey = (plan: Plan, choices: LinkChoices) => JSON.stringify(forLink(plan, choices));

/** The answer that still fits: null when the plan or a switch changed after it was asked for. */
export const linkNow = (made: MadeLink | null, plan: Plan, choices: LinkChoices): MadeLink | null => (made?.key === linkKey(plan, choices) ? made : null);
