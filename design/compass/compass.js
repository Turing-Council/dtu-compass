// Gimbal: a floating compass card hung in two rings on perpendicular pivots, over a fixed yoke. True 3D, perspective, hidden parts removed.
// Local axes: x right, y down, z towards the viewer. Bearings in degrees, 0 = up, clockwise. Angles in degrees.
export default function create(data) {
  const T = Math.PI / 180, CX = 1028, CY = 338, ZOOM = 0.93, EYE = 1700, K = 0.95, RC = 320 * K, AXIS = 8, LIFT = 17, FLOAT = 30;
  const INK = "#10171A", MID = "#465257", SOFT = "#5F6C71", LINE = "#A9B4B5", RED = "#DE2C18", PAPER = "#F5F7F6", FACE = "#FCFDFC";
  const VIEW = { x: 18, y: -5 };
  // One spring per moving part: rest angle, frequency (rad/s), damping, kick (deg/s, spread over about 0.1 s), pointer gain, sway (deg, ms).
  const PARTS = {
    outer: { rest: 12, w: 3.7, z: 0.5, kick: 60, px: 2.2, sway: 0.7, ms: 11300 },
    inner: { rest: -10, w: 4.7, z: 0.46, kick: 65, px: 3, sway: 0.6, ms: 9100 },
    card: { rest: -1, w: 6.6, z: 0.4, kick: -70, px: -1.2, sway: 0.45, ms: 7700 },
  };
  const C = data.courses, idx = Object.fromEntries(C.map((c, i) => [c.code, i])), home = idx["34753"];
  const spring = (x, w, z) => ({ x0: x, x1: x, v0: 0, f: 0, w, z }), PUSH = 9;
  const swing = (s, ms) => { // damped spring under a fading push f, in closed form: [value, speed per second, push left]
    const t = Math.max(0, ms) / 1000, a = s.z * s.w, q = s.w * Math.sqrt(1 - s.z * s.z), k = s.f / (PUSH * PUSH - 2 * a * PUSH + s.w * s.w), g = Math.exp(-PUSH * t);
    const d = s.x0 - s.x1 - k, B = (s.v0 + k * PUSH + a * d) / q, e = Math.exp(-a * t), c = Math.cos(q * t), n = Math.sin(q * t);
    return [s.x1 + k * g + e * (d * c + B * n), e * (q * (B * c - d * n) - a * (d * c + B * n)) - k * PUSH * g, s.f * g];
  };
  const S = { th: spring(C[home].th, 6.6, 0.55), rad: spring(C[home].rad, 7, 0.85) };
  for (const k in PARTS) S[k] = spring(PARTS[k].rest, PARTS[k].w, PARTS[k].z);
  let t0 = 0, target = home, on = new Set([home]);
  // Per course: shade and lift, from -> to, so an interrupted change goes on from what is on screen.
  const shade0 = new Float32Array(C.length).fill(0.78), shade1 = shade0.slice(), lift0 = new Float32Array(C.length), lift1 = lift0.slice(), wait = new Float32Array(C.length);
  shade0[home] = shade1[home] = 1; lift0[home] = lift1[home] = FLOAT;
  const clamp = (u) => Math.max(0, Math.min(1, u)), smooth = (u) => ((u = clamp(u)), u * u * (3 - 2 * u));
  const shade = (i, t) => shade0[i] + (shade1[i] - shade0[i]) * smooth(t / 380);
  const lift = (i, t) => { const u = clamp((t - wait[i]) / 520), e = 1 - Math.pow(1 - u, 3) * (1 - 1.1 * u); return lift0[i] + (lift1[i] - lift0[i]) * e; };
  // Ten minutes without a search and the water is still. Reduced motion asks for a far later time, so it gets the same calm.
  const awake = (t) => 1 - smooth((t - 6e5) / 6e4);
  let P = { x0: 0, y0: 0, x1: 0, y1: 0, t: 0 };
  const point = (now) => { const e = 1 - Math.exp(-Math.max(0, now - P.t) / 260), a = awake(now - P.t); return [(P.x0 + (P.x1 - P.x0) * e) * a, (P.y0 + (P.y1 - P.y0) * e) * a]; };

  // --- 3D ---
  const mul = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
  const rx = (d) => { const c = Math.cos(d * T), s = Math.sin(d * T); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
  const ry = (d) => { const c = Math.cos(d * T), s = Math.sin(d * T); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
  const rz = (d) => { const c = Math.cos(d * T), s = Math.sin(d * T); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
  const A = rz(AXIS), A_ = rz(-AXIS), about = (r) => mul(mul(A, r), A_);
  const to = (M, x, y, z) => M.map((r) => r[0] * x + r[1] * y + r[2] * z);
  const flat = (p) => { const s = (ZOOM * EYE) / (EYE - p[2]); return [CX + p[0] * s, CY + p[1] * s, s]; };
  const polar = (th, r) => [Math.sin(th * T) * r, -Math.cos(th * T) * r];
  const at = (M, th, r, z = 0) => flat(to(M, ...polar(th, r), z));
  const seen = (n, p) => n[0] * -p[0] + n[1] * -p[1] + n[2] * (EYE - p[2]) > 0; // does a face with normal n at p look at the eye
  const N = 120, runs = (ok) => { // unbroken runs of true around the circle
    if (ok.every(Boolean)) return [Array.from({ length: N + 1 }, (_, i) => i % N)];
    const out = []; for (let i = 0; i < N; i++) if (ok[i] && !ok[(i + N - 1) % N]) { const r = []; for (let j = i; ok[j % N]; j++) r.push(j % N); out.push(r); } return out;
  };

  return {
    setTarget(code, matches, now) {
      const t = now - t0, next = idx[code];
      for (let i = 0; i < C.length; i++) { shade0[i] = shade(i, t); lift0[i] = lift(i, t); }
      for (const k in S) { [S[k].x0, S[k].v0, S[k].f] = swing(S[k], t); }
      const turn = ((C[next].th - S.th.x0) % 360 + 540) % 360 - 180, push = 0.6 + 0.4 * Math.min(1, Math.abs(turn) / 120);
      S.th.x1 = S.th.x0 + turn; S.rad.x1 = C[next].rad; S.th.f += 75 * PUSH * Math.max(0, 1 - Math.abs(turn) / 45); // already there: it still checks, and comes back
      // The heavy outer ring always dips forward and the card leans back against it; the inner ring rolls the way the needle turns.
      for (const k in PARTS) { const j = PARTS[k].kick * PUSH, m = Math.abs(j) * 1.6; S[k].f = Math.max(-m, Math.min(m, S[k].f + j * push * (k !== "inner" ? 1 : turn < 0 ? -1 : 1.5))); }
      target = next; t0 = now; on = new Set((matches ?? [code]).map((c) => idx[c]).filter((i) => i != null)); on.add(next);
      for (let i = 0; i < C.length; i++) {
        const hit = on.has(i), away = Math.abs(((C[i].th - C[next].th) % 360 + 540) % 360 - 180);
        shade1[i] = hit ? 1 : matches ? 0.24 : 0.78; lift1[i] = i === next ? FLOAT : hit ? LIFT : 0; wait[i] = hit ? 380 + away * 2.6 : 0; // matches stand up outwards from the needle
      }
    },
    pointer(nx, ny, now) { const [x0, y0] = point(now); P = { x0, y0, x1: nx == null ? 0 : nx * 2 - 1, y1: nx == null ? 0 : ny * 2 - 1, t: now }; },
    draw(ctx, now) {
      const t = now - t0, th = swing(S.th, t)[0], rad = swing(S.rad, t)[0] * K, [px, py] = point(now), calm = awake(t);
      const tilt = (k, p) => { const o = PARTS[k]; return swing(S[k], t)[0] + p * o.px + calm * o.sway * Math.sin((now / o.ms) * 2 * Math.PI + o.w); };
      const V = mul(rx(VIEW.x - py * 2), ry(VIEW.y + px * 2));
      const Mo = mul(V, about(rx(tilt("outer", -py)))), Mi = mul(Mo, about(ry(tilt("inner", px)))), Mc = mul(Mi, about(rx(tilt("card", -py))));

      const path = (pts, close) => { pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (close) ctx.closePath(); };
      const fill = (c, a = 1) => { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; };
      const line = (c, w, a = 1) => { ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1; };
      const across = (r, a, b, c) => { const g = ctx.createLinearGradient(CX - r, 0, CX + r, 0); g.addColorStop(0, a); g.addColorStop(0.45, b); g.addColorStop(1, c); return g; };
      const text = (M, s, a, r, font, color) => { // lettering lies in the plane of its ring
        const low = a > 98 && a < 262 ? -1 : 1, [x, y] = polar(a, r), c = Math.cos(a * T) * low, n = Math.sin(a * T) * low, o = flat(to(M, x, y, 0.001)), e = flat(to(M, x + c, y + n, 0)), d = flat(to(M, x - n, y + c, 0));
        ctx.save(); ctx.transform(e[0] - o[0], e[1] - o[1], d[0] - o[0], d[1] - o[1], o[0], o[1]); ctx.font = font; ctx.fillStyle = color; ctx.textAlign = "center"; ctx.fillText(s, 0, 4.4); ctx.restore();
      };

      // A flat hoop: r0..r1 wide, h deep. half() draws only the part before or behind the centre as the eye sees it.
      // Hoops are concentric, so back halves, then the card, then front halves is an exact order for any tilt.
      const hoop = (M, r0, r1, h, face, marks) => {
        const g = Array.from({ length: N }, (_, i) => { const a = (i * 360) / N, [x, y] = polar(a, 1), p = to(M, x * r1, y * r1, 0), q = to(M, x * r0, y * r0, 0), n = to(M, x, y, 0); return { a, front: seen(p, p), out: seen(n, p), in: seen(n.map((v) => -v), q), p: flat(p), q: flat(q), p_: flat(to(M, x * r1, y * r1, -h)), q_: flat(to(M, x * r0, y * r0, -h)) }; });
        const front = (a) => g[Math.round((a / 360) * N + N) % N].front;
        return (f) => {
          for (const [side, top, low, paint] of [["in", "q", "q_", across(r0, "#8E9A9C", "#B9C3C3", "#D3DAD9")], ["out", "p", "p_", across(r1, "#DCE2E1", "#B4BFBF", "#7F8C8E")]])
            for (const r of runs(g.map((s) => s.front === f && s[side]))) { ctx.beginPath(); path([...r.map((i) => g[i][top]), ...r.map((i) => g[i][low]).reverse()], true); fill(paint); ctx.beginPath(); path(r.map((i) => g[i][low])); line(INK, 1); }
          for (const r of runs(g.map((s) => s.front === f))) { r.push((r.at(-1) + 1) % N); ctx.beginPath(); path([...r.map((i) => g[i].p), ...r.map((i) => g[i].q).reverse()], true); fill(face); ctx.beginPath(); path(r.map((i) => g[i].p)); path(r.map((i) => g[i].q)); line(INK, 1.2); }
          marks((a, w = 0) => (front(a - w) || front(a + w)) === f);
        };
      };
      const pin = (M, a, r0, r1, z) => { const p = at(M, a, r0, z), q = at(M, a, r1, z); for (const [c, w, o] of [[INK, 12, 0], [LINE, 9.6, 0], ["#E6EBEA", 5, -1.4]]) { ctx.beginPath(); ctx.moveTo(p[0], p[1] + o); ctx.lineTo(q[0], q[1] + o); line(c, w); } };
      const cap = (M, a, r) => { for (const [s, c] of [[5.2, PAPER], [1.6, INK]]) { ctx.beginPath(); path(Array.from({ length: 20 }, (_, i) => { const [x, y] = polar(a, r), [u, v] = polar(i * 18, s); return flat(to(M, x + u, y + v, 0)); }), true); fill(c); if (s > 2) line(INK, 1.1); } };

      const dept = data.depts.find((d) => d.k === C[target].k);
      const outer = hoop(Mo, 366, 390, 24, "#EDF0EF", (ok) => { // one tick for every five courses, a long one for every 25
        for (const long of [false, true]) { ctx.beginPath(); for (const d of data.depts) for (let i = 0; i <= d.n; i += 5) { if ((i % 25 === 0) !== long) continue; const a = d.a + ((d.b - d.a) * i) / d.n; if (!ok(a)) continue; path([at(Mo, a, 366), at(Mo, a, long ? 379 : 373)]); } line(long ? INK : SOFT, long ? 1.1 : 0.8); }
      });
      const inner = hoop(Mi, 322, 352, 22, FACE, (ok) => {
        for (const d of data.depts) { const a = (d.a + d.b) / 2 + ({ "01": -1.7, 46: 1.8, 23: 0.6 }[d.k] ?? 0); if (d.name && ok(a, 9)) text(Mi, d.name, a, 337, `${d === dept ? 700 : 400} 14.5px "Hanken Grotesk"`, d === dept ? INK : MID); }
        for (const q of [0, 90, 180, 270]) if (ok(AXIS + q)) cap(Mi, AXIS + q, 337);
      });
      const pins = (M, r0, r1, z, q, f) => { for (const a of [AXIS + q, AXIS + q + 180]) { const p = to(M, ...polar(a, r1), 0); if (seen(p, p) === f) pin(M, a, r0, r1, z); } };

      ctx.save(); ctx.lineJoin = "round";
      ctx.layer?.("Yoke"); { const arm = Array.from({ length: 61 }, (_, i) => { const u = i * 3 * T, [x, y] = polar(AXIS - 90, Math.cos(u) * 412); return flat(to(V, x, y, -12 - Math.sin(u) * 412)); }); for (const [c, w, o] of [[INK, 15, 0], [LINE, 12.6, 0], ["#E6EBEA", 7, -1.6]]) { ctx.beginPath(); path(arm.map((p) => [p[0], p[1] + o])); line(c, w); } }
      ctx.layer?.("Outer ring, back"); pins(Mo, 390, 412, -12, 90, false); outer(false); pins(Mo, 350, 367, -12, 0, false);
      ctx.layer?.("Inner ring, back"); inner(false); pins(Mi, RC - 2, 323, -11, 90, false);

      // --- card ---
      ctx.layer?.("Card");
      const edge = Array.from({ length: N }, (_, i) => at(Mc, i * 3, RC)), under = Array.from({ length: N }, (_, i) => at(Mc, i * 3, RC, -9));
      ctx.beginPath(); path(under, true); fill(across(RC, "#DCE2E1", "#A9B4B5", "#7F8C8E")); line(INK, 1); ctx.beginPath(); path(edge, true); fill(FACE); line(INK, 1.4);
      for (const g of data.rings) { ctx.beginPath(); path(Array.from({ length: N }, (_, i) => at(Mc, i * 3, g.r * K)), true); ctx.setLineDash(g.w === 3 ? [2, 4] : []); line(g.w === 3 ? SOFT : "#D5DCDB", 1); }
      ctx.setLineDash([]); ctx.beginPath(); for (const d of data.depts) path([at(Mc, d.a - 0.65, RC), at(Mc, d.a - 0.65, 281 * K)]); line(INK, 1.1);
      for (const d of data.depts) if (d.b - d.a > 5) text(Mc, d.k, (d.a + d.b) / 2, 300 * K, '700 14px "Hanken Grotesk"', d === dept || !dept ? INK : MID);

      // Dots are discs lying on the card: one ellipse shape for the whole card, scaled by distance.
      const m = Mc, E = (m[0][0] + m[1][1]) / 2, F = (m[0][0] - m[1][1]) / 2, G = (m[1][0] + m[0][1]) / 2, H = (m[1][0] - m[0][1]) / 2, big = Math.hypot(E, H) + Math.hypot(F, G), small = Math.abs(Math.hypot(E, H) - Math.hypot(F, G)), rot = (Math.atan2(H, E) + Math.atan2(G, F)) / 2;
      const disc = (p, r) => { ctx.moveTo(p[0] + Math.cos(rot) * r * p[2] * big, p[1] + Math.sin(rot) * r * p[2] * big); ctx.ellipse(p[0], p[1], r * p[2] * big, r * p[2] * small, rot, 0, 2 * Math.PI); };
      ctx.layer?.("Courses");
      const tone = {}, up = []; for (let i = 0; i < C.length; i++) { const h = lift(i, t); if (h > 0.05 || on.has(i)) up.push([i, h]); else (tone[Math.round(shade(i, t) * 25) / 25] ??= []).push(i); }
      for (const a in tone) { ctx.beginPath(); for (const i of tone[a]) disc(at(Mc, C[i].th, C[i].rad * K), C[i].r); fill(INK, +a); }

      // --- needle: shadow on the card, matches standing on stems, blade floating at FLOAT ---
      const blade = (side, len, w, z, dx = 0, dy = 0) => { const q = (r, o) => { const [x, y] = polar(th, r), [u, v] = polar(th + 90, o); return flat(to(Mc, x + u + dx, y + v + dy, z)); }; return [q(len, 0), q(0, side * w), q(0, 0)]; };
      const sx = 14, sy = 20; ctx.layer?.("Needle shadow");
      ctx.beginPath(); for (const l of [rad - 9, -72]) { const [a, b] = [blade(1, l, 9, 0, sx, sy), blade(-1, l, 9, 0, sx, sy)]; path([a[0], a[1], b[1]], true); } fill(SOFT, 0.26);
      ctx.layer?.("Matches"); ctx.beginPath(); for (const [i, h] of up) path([at(Mc, C[i].th, C[i].rad * K), at(Mc, C[i].th, C[i].rad * K, h)]); line(INK, 1);
      ctx.beginPath(); for (const [i] of up) disc(at(Mc, C[i].th, C[i].rad * K), 1.8); fill(SOFT);
      const tops = {}; for (const [i, h] of up) (tops[Math.round(shade(i, t) * 25) / 25] ??= []).push([i, h]);
      for (const a in tops) { ctx.beginPath(); for (const [i, h] of tops[a]) disc(at(Mc, C[i].th, C[i].rad * K, h), C[i].r + (Math.max(4.6, C[i].r * 1.25) - C[i].r) * clamp(h / LIFT)); fill(INK, +a); }

      ctx.layer?.("Needle");
      ctx.lineCap = "butt"; { const p = at(Mc, 0, 0), q = at(Mc, 0, 0, FLOAT); for (const [c, w] of [[INK, 9], ["#D5DCDB", 6.6]]) { ctx.beginPath(); path([p, q]); line(c, w); } }
      ctx.beginPath(); if (rad < 240) path([at(Mc, th, rad + 9, FLOAT), at(Mc, th, 262 * K, FLOAT)]); line(RED, 1.2);
      for (const [l, c] of [[-72, INK], [rad - 9, RED]]) { const a = blade(1, l, 9, FLOAT), b = blade(-1, l, 9, FLOAT); ctx.beginPath(); path([a[0], a[1], b[1]], true); fill(c); ctx.beginPath(); path(a, true); fill(l < 0 ? "#FFFFFF" : INK, 0.2); }
      ctx.beginPath(); path(Array.from({ length: 40 }, (_, i) => { const [x, y] = polar(th, rad), [u, v] = polar(i * 9, 9.5); return flat(to(Mc, x + u, y + v, FLOAT)); }), true); line(RED, 2.2);
      ctx.beginPath(); disc(at(Mc, 0, 0, FLOAT + 2), 6.5); fill(FACE); line(INK, 1.5);

      ctx.layer?.("Inner ring, front"); pins(Mi, RC - 2, 323, -11, 90, true); inner(true);
      ctx.layer?.("Outer ring, front and bearings"); pins(Mo, 350, 367, -12, 0, true); outer(true); pins(Mo, 390, 412, -12, 90, true);
      for (const a of [AXIS - 90, AXIS + 90]) { const p = at(V, a, 412, -12); ctx.beginPath(); ctx.ellipse(p[0], p[1], 9, 12, 0, 0, 2 * Math.PI); fill("#D5DCDB"); line(INK, 1.2); ctx.beginPath(); ctx.ellipse(p[0] - 1, p[1] - 1, 4.5, 6.5, 0, 0, 2 * Math.PI); fill(FACE); line(INK, 1); }
      ctx.restore();
    },
  };
}
