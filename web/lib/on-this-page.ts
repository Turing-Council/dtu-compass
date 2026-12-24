/** Which part of a page is being read: the last one that starts above `line`, the last of all at the `end` of the page. */
export function currentPart(tops: readonly number[], line: number, end = false): number {
  if (end) return tops.length - 1;
  return Math.max(0, tops.findLastIndex((top) => top <= line));
}
