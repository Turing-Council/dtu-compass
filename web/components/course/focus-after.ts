import { type RefObject, useEffect } from "react";

/** What was pressed last, by the name it has on the next page. The page is drawn anew, and what had the focus is gone with the old one. */
let pressed: string | null = null;
export const pressedFor = (name: string) => void (pressed = name);

/** After a press on a tab, a year or a term: the focus goes to what stands for it on the new page. Never when a page just loads. */
export function useFocusAfter(name: string | undefined, of: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!name || pressed !== name) return;
    pressed = null;
    of.current?.focus({ preventScroll: true });
  }, [name, of]);
}
