// Pure motion maths (docs/design/ui-craft-guidelines.md §2.8, §2.9, §2.7). No DOM, no React: node:test loads it.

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

/** Velocity tilt (§2.8): degrees to rotate a dragged thing for a horizontal velocity `vx` (px/s), clamped to ±`max`. */
export function velocityTilt(vx: number, max = 8, degPerPxS = 0.01): number {
  if (!Number.isFinite(vx)) return 0;
  return Math.max(-max, Math.min(max, vx * degPerPxS));
}

export type Spring = { stiffness: number; damping: number };
/** Settles in ~400 ms with a slight overshoot (DESIGN.md: pointer-driven springs settle within ~400 ms). */
export const SNAPPY: Spring = { stiffness: 400, damping: 30 };

/** One step of a unit-mass spring towards `target` (semi-implicit Euler). `dt` in seconds; returns [position, velocity]. */
export function springStep(x: number, v: number, target: number, dt: number, s: Spring = SNAPPY): [number, number] {
  const a = -s.stiffness * (x - target) - s.damping * v;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

/** True once a spring is close enough to rest to stop the frame loop. */
export const atRest = (x: number, v: number, target: number) => Math.abs(x - target) < 0.05 && Math.abs(v) < 0.05;

/** Magnetic pull (§2.7): how far to move towards the pointer for an offset `d` (px) from the centre, at most `max` px. */
export const magneticPull = (d: number, max: number, strength = 0.3) => Math.max(-max, Math.min(max, d * strength));
