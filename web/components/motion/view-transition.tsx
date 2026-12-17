import { type ReactNode, ViewTransition } from "react";

// View transitions (T2; docs/design/view-transitions.md). Server-safe: React's <ViewTransition> renders no element.
// Every boundary is `default="none"`: it animates only for its own transition type, never for Explore's filter
// pushes, router.refresh() or Suspense reveals. Names must be unique on a page at the moment a transition starts.

/** Transition type of a soft navigation from a course card/row to its course page: `<Link transitionTypes={[TO_COURSE]}>`. */
export const TO_COURSE = "to-course";
/** Transition type of an explicit in-page move (planner Move): see `startMove` in ./move.ts. */
export const MOVE = "move";

/**
 * A part of a course that morphs from its card (or row) into the course page hero on a `to-course` navigation.
 * Wrap the same part on both sides with the same `code` and `part`. Only ONE card per code may be named on a page
 * (the main results list): two boundaries with one name make the browser skip the whole transition.
 */
export function CourseTransition({ code, part, children }: { code: string; part: "code" | "title"; children: ReactNode }) {
  return (
    <ViewTransition name={`course-${part}-${code}`} share={{ [TO_COURSE]: "vt-morph", default: "none" }} default="none">
      {children}
    </ViewTransition>
  );
}

/** Something that glides to its new place on a `move` transition (a planner card between terms). `id` unique per page. */
export function MoveTransition({ id, children }: { id: string; children: ReactNode }) {
  return (
    <ViewTransition name={`move-${id}`} update={{ [MOVE]: "vt-move", default: "none" }} share={{ [MOVE]: "vt-move", default: "none" }} default="none">
      {children}
    </ViewTransition>
  );
}
