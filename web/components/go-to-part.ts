/**
 * Goes to a part of this page, as a plain `#…` link does. The step the browser would add to its history has no state of
 * Next's: Back from another page would come to it and change the address only, not the page. `pushState` gives it one.
 */
export function goToPart(id: string) {
  if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
  document.getElementById(id)?.scrollIntoView();
}

/** The heading of a part (`TextSection`), ready to take the focus: the next Tab goes on from there. */
export function headingOf(id: string): HTMLElement | null {
  const heading = document.getElementById(`${id}-h`);
  if (!heading) return null;
  heading.tabIndex = -1;
  heading.style.outline = "none";
  return heading;
}
