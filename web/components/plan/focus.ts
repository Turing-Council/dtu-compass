"use client";

let newest = 0;

/**
 * Puts the focus on something that a change is about to draw: a menu that closes, a card that moves to another semester
 * and the drawing itself all come first, so it tries a few times, and stops as soon as the student has gone on to
 * something else, or a newer change has its own place for the focus. `target` finds it, or its place when it is gone.
 */
export function aimFocus(target: () => HTMLElement | null | undefined) {
  const mine = ++newest;
  let last = document.activeElement; // what was pressed: still there is not "gone on"
  for (const wait of [30, 120, 300, 450])
    setTimeout(() => {
      if (mine !== newest) return;
      const now = document.activeElement;
      // A menu that is still open was opened since; only one on its way out gives the focus away.
      const free = !now || now === document.body || now === last || !now.checkVisibility() || !!now.closest("[role=menu][data-closed], [role=dialog][data-closed]:has([role=menu])");
      const to = target();
      if (!free || !to || to === now) return;
      to.focus({ preventScroll: true });
      to.scrollIntoView({ block: "nearest" });
      last = to;
    }, wait);
}

/** The button with the dots of an item ("thesis": of the thesis), where it is on the screen. */
export const menuOf = (item: string) => [...document.querySelectorAll<HTMLElement>(`[data-item-menu="${CSS.escape(item)}"]`)].find((x) => x.checkVisibility());

/** The name of the plan: where the focus goes when there is no better place. */
export const planName = () => document.querySelector<HTMLElement>("main h1 button");
