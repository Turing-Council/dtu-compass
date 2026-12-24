// Pure motion maths (docs/design/ui-craft-guidelines.md §2.9). No DOM, no React: node:test loads it.

/**
 * Rubber-band past a limit (§2.9): the further you pull, the less it moves. `overshoot` is how far the pointer went past
 * the edge (px, signed); the result never reaches `limit` (px), so a hard pull still feels like resistance, not a wall.
 * The curve is UIScrollView's: limit · (1 − 1 / (overshoot · c / limit + 1)).
 */
export function rubberBand(overshoot: number, limit: number, c = 0.55): number {
  if (limit <= 0 || overshoot === 0) return 0;
  const d = Math.abs(overshoot);
  return Math.sign(overshoot) * limit * (1 - 1 / ((d * c) / limit + 1));
}
