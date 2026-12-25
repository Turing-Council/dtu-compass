// A value that glides to its goal and never passes it. Closed form: at(now) depends only on `now` and the last to(),
// and to() starts from where the value is, so it can be redirected at any moment. Speed towards the new goal is kept, speed away from it is dropped.
// w = stiffness in rad/s (8 slow and heavy, 14 calm, 24 quick). There is no bounce setting on purpose.
export const follow = (w, x0 = 0) => {
  let v0 = 0, goal = x0, t0 = 0, k = w;
  const state = (now) => { const t = Math.max(0, now - t0) / 1000, d = x0 - goal, c = v0 + k * d, e = Math.exp(-k * t); return [goal + (d + c * t) * e, (v0 - k * c * t) * e]; };
  return {
    to(g, now, more = 0) { // more = speed to add, units per second
      [x0, v0] = state(now); v0 += more; goal = g; t0 = now; const d = g - x0; k = w;
      if (v0 * d <= 0) v0 = 0; else { k = Math.min(4 * w, Math.max(w, v0 / d)); if (Math.abs(v0) > k * Math.abs(d)) v0 = k * d; } // arriving too fast: brake harder instead of shooting past
    },
    at: (now) => state(now)[0], v: (now) => state(now)[1], get goal() { return goal; },
  };
};
// The angle equal to `a` that is closest to `from`, in degrees.
export const near = (a, from) => a + 360 * Math.round((from - a) / 360);
