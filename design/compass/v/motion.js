// A value that chases its goal like a damped spring. Closed form: at(now) depends only on `now` and the last to(),
// and to() starts from where the value is, with the speed it has, so it can be redirected at any moment.
// w = stiffness in rad/s (8 slow and heavy, 14 calm, 24 quick), z = damping (1 no overshoot, .6 lively).
export const follow = (w, z = 1, x0 = 0) => {
  let v0 = 0, goal = x0, t0 = 0;
  const state = (now) => {
    const t = Math.max(0, now - t0) / 1000, d = x0 - goal, e = Math.exp(-z * w * t);
    if (z >= 1) { const c = v0 + w * d; return [goal + (d + c * t) * Math.exp(-w * t), (v0 - w * c * t) * Math.exp(-w * t)]; }
    const q = w * Math.sqrt(1 - z * z), b = (v0 + z * w * d) / q, cs = Math.cos(q * t), sn = Math.sin(q * t);
    return [goal + e * (d * cs + b * sn), e * ((b * q - z * w * d) * cs - (d * q + z * w * b) * sn)];
  };
  return {
    to(g, now, kick = 0) { [x0, v0] = state(now); v0 += kick; goal = g; t0 = now; }, // kick = extra speed, units per second
    at: (now) => state(now)[0], v: (now) => state(now)[1], get goal() { return goal; },
  };
};
// The angle equal to `a` that is closest to `from`, in degrees.
export const near = (a, from) => a + 360 * Math.round((from - a) / 360);
