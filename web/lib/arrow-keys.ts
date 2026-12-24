/** Which of `n` rows gets the focus after a key, from row `i` (-1: none yet). Goes round at the ends; `null` for other keys. */
export function arrowTarget(key: string, i: number, n: number): number | null {
  if (n === 0) return null;
  if (key === "ArrowDown") return (i + 1) % n;
  if (key === "ArrowUp") return i <= 0 ? n - 1 : i - 1;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return null;
}

/** For `onKeyDown` on a list of rows that has no key handling of its own (a menu shown as a sheet). */
export function moveFocus(e: { key: string; currentTarget: HTMLElement; preventDefault: () => void }, rows: string) {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>(rows)];
  const to = arrowTarget(e.key, all.indexOf(document.activeElement as HTMLElement), all.length);
  if (to === null) return;
  e.preventDefault();
  all[to].focus();
}
