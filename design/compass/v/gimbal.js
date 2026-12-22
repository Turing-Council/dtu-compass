// Gimbal: a floating compass card hung in two rings on perpendicular pivots, over a fixed yoke. True 3D, perspective, hidden parts removed.
// Local axes: x right, y down, z towards the viewer. Bearings in degrees, 0 = up, clockwise. Angles in degrees.
import { follow, near } from "./motion.js";
export default function create(data, box = { w: 1440, h: 744, phone: false }) {
  const PHONE = box.phone, T = Math.PI / 180, EYE = 1700, K = 0.95, RC = 320 * K, AXIS = 8, LIFT = 17, FLOAT = 30, BOLD = PHONE ? 1.5 : 1;
  const INK = "#10171A", MID = "#465257", SOFT = "#5F6C71", LINE = "#A9B4B5", RED = "#DE2C18", PAPER = "#F5F7F6", FACE = "#FCFDFC";
  const VIEW = PHONE ? { x: 8, y: -5 } : { x: 18, y: -5 };
  // One spring per moving part for the search: rest angle, frequency (rad/s), damping, kick (deg/s, spread over about 0.1 s), sway (deg, ms).
  const PARTS = {
    outer: { rest: 12, w: 3.7, z: 0.5, kick: 60, sway: 0.7, ms: 11300 },
    inner: { rest: -10, w: 4.7, z: 0.46, kick: 65, sway: 0.6, ms: 9100 },
    card: { rest: -1, w: 6.6, z: 0.4, kick: -70, sway: 0.45, ms: 7700 },
  };
  // What the cursor pushes: the outer ring most and first, the inner ring later, the card least and last. x = about the yoke, y = about the upright.
  const PUSHED = PHONE ? 16 : 19, lean = { ox: follow(10, 0.6), oy: follow(10, 0.6), iy: follow(6.5, 0.6), cx: follow(6, 0.7) };
  const open = { outer: follow(10, 0.6), inner: follow(7.5, 0.6), card: follow(6, 0.65) }; // the scroll, as each part feels it
  const felt = (k, now, most) => { const g = open[k].goal; return g + most * Math.tanh((open[k].at(now) - g) / most); }; // swings on behind the scroll, but never lags by more than `most`
  const C = data.courses, idx = Object.fromEntries(C.map((c, i) => [c.code, i])), home = idx["34753"];
  const spring = (x, w, z) => ({ x0: x, x1: x, v0: 0, f: 0, w, z }), PUSH = 9;
  const swing = (s, ms) => { // damped spring under a fading push f, in closed form: [value, speed per second, push left]
    const t = Math.max(0, ms) / 1000, a = s.z * s.w, q = s.w * Math.sqrt(1 - s.z * s.z), k = s.f / (PUSH * PUSH - 2 * a * PUSH + s.w * s.w), g = Math.exp(-PUSH * t);
    const d = s.x0 - s.x1 - k, B = (s.v0 + k * PUSH + a * d) / q, e = Math.exp(-a * t), c = Math.cos(q * t), n = Math.sin(q * t);
    return [s.x1 + k * g + e * (d * c + B * n), e * (q * (B * c - d * n) - a * (d * c + B * n)) - k * PUSH * g, s.f * g];
  };
  // The phone sees the lower half of the card, so there the card turns until the course is near 6 o'clock.
  const heading = (i) => (PHONE ? 180 + 24 * Math.sin(C[i].rad) - C[i].th : 0);
  const S = { th: spring(C[home].th, 6.6, 0.55), rad: spring(C[home].rad, 7, 0.85), turn: spring(heading(home), 4.2, 0.72) };
  for (const k in PARTS) S[k] = spring(PARTS[k].rest, PARTS[k].w, PARTS[k].z);
  let t0 = 0, target = home, on = new Set([home]), eyed = null;
  // The quick look: needle offset from the search, how much each eyed course stands out, how much each department is lit, and the cursor itself.
  const look = { th: follow(20), rad: follow(20) }, marks = new Map(), lit = data.depts.map((d) => follow(24, 1, +(d.k === C[home].k)));
  const hand = { x: follow(26), y: follow(26), on: follow(12) };
  // Per course: shade and lift, from -> to, so an interrupted change goes on from what is on screen.
  const shade0 = new Float32Array(C.length).fill(0.78), shade1 = shade0.slice(), lift0 = new Float32Array(C.length), lift1 = lift0.slice(), wait = new Float32Array(C.length);
  shade0[home] = shade1[home] = 1; lift0[home] = lift1[home] = FLOAT;
  const clamp = (u) => Math.max(0, Math.min(1, u)), smooth = (u) => ((u = clamp(u)), u * u * (3 - 2 * u));
  const eye = (i, now) => marks.get(i)?.at(now) ?? 0;
  const shade = (i, now) => { const s = shade0[i] + (shade1[i] - shade0[i]) * smooth((now - t0) / 380); return s + (1 - s) * eye(i, now); };
  const lift = (i, now) => { const u = clamp((now - t0 - wait[i]) / 520), e = 1 - Math.pow(1 - u, 3) * (1 - 1.1 * u), h = lift0[i] + (lift1[i] - lift0[i]) * e; return h + (FLOAT - h) * eye(i, now); };
  // Ten minutes without a search and the water is still. Reduced motion asks for a far later time, so it gets the same calm.
  const awake = (t) => 1 - smooth((t - 6e5) / 6e4);

  // --- 3D ---
  let CX, CY, ZOOM;
  const lone = () => PHONE && box.h < 240; // a small phone has room for one ring only
  const mul = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
  const rx = (d) => { const c = Math.cos(d * T), s = Math.sin(d * T); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
  const ry = (d) => { const c = Math.cos(d * T), s = Math.sin(d * T); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
  const rz = (d) => { const c = Math.cos(d * T), s = Math.sin(d * T); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
  const A = rz(AXIS), A_ = rz(-AXIS), about = (r) => mul(mul(A, r), A_);
  const to = (M, x, y, z) => M.map((r) => r[0] * x + r[1] * y + r[2] * z);
  const flat = (p) => { const s = (ZOOM * EYE) / (EYE - p[2]); return [CX + p[0] * s, CY + p[1] * s, s]; };
  const polar = (th, r) => [Math.sin(th * T) * r, -Math.cos(th * T) * r];
  const at = (M, th, r, z = 0) => flat(to(M, ...polar(th, r), z));
  const TOP = 6, far = (rad) => (PHONE ? 126 + (rad - 58) * 0.62 : rad) * K; // the card's face above its pivots; on the phone the empty middle is larger, so light courses hang low enough to be seen
  const spot = (M, i, h = 0) => at(M, C[i].th, far(C[i].rad), TOP + h);
  const seen = (n, p) => n[0] * -p[0] + n[1] * -p[1] + n[2] * (EYE - p[2]) > 0; // does a face with normal n at p look at the eye
  const N = 120, runs = (ok) => { // unbroken runs of true around the circle
    if (ok.every(Boolean)) return [Array.from({ length: N + 1 }, (_, i) => i % N)];
    const out = []; for (let i = 0; i < N; i++) if (ok[i] && !ok[(i + N - 1) % N]) { const r = []; for (let j = i; ok[j % N]; j++) r.push(j % N); out.push(r); } return out;
  };
  // How far the unfolded outer ring carries the card's face over, given that the inner ring has rolled by b. The card swings back by as much.
  const carried = (a, b) => Math.atan2(Math.cos(b * T) * Math.sin(a * T), Math.cos(a * T)) / T;

  // Where every part is at `now`. Also sets the view (CX, CY, ZOOM).
  const pose = (now) => {
    const calm = awake(now - t0), part = (k) => { const o = PARTS[k]; return swing(S[k], now - t0)[0] + calm * o.sway * Math.sin((now / o.ms) * 2 * Math.PI + o.w); };
    const R = PARTS, ox = lean.ox.at(now), oy = lean.oy.at(now), turn = swing(S.turn, now - t0)[0], one = lone(), up = felt("outer", now, PHONE ? 0.05 : 0.04);
    const [a, b, c] = [part("outer") + ox, part("inner") + lean.iy.at(now) - oy, part("card") + lean.cx.at(now) - ox + carried(R.outer.rest, R.inner.rest)], V = mul(rx(VIEW.x), ry(VIEW.y + oy));
    const unfold = (at) => { // the rings with each part opened as far as at(part) says
      const p = (k) => { const u = at(k); return u * (1.7 - 0.7 * u); }, oa = 62 * p("outer"), ib = -38 * p("inner"), Mo = mul(V, about(rx(a + oa))), Mi = mul(Mo, about(ry(b + ib)));
      return { Mo, Mi, Mc: mul(Mi, about(rx(c + 4 * p("card") - carried(R.outer.rest + oa, R.inner.rest + ib)))) };
    };
    const foot = (M, r) => { let y = -1e9; for (let a = 90; a <= 270; a += 5) for (const z of [12, -12]) { const q = to(M, ...polar(a, r), z); y = Math.max(y, (q[1] * EYE) / (EYE - q[2])); } return y; };
    const low = (m) => Math.max(one ? 0 : foot(m.Mo, 390), foot(m.Mi, 352), foot(m.Mc, RC));
    const { Mo, Mi, Mc: M } = unfold((k) => felt(k, now, 0.35)), Mc = mul(M, rz(turn));
    // What slides over the hero pushes the instrument up ahead of it. After a jump the rings may still be swinging, but the lowest edge stays near its place.
    const off = low(unfold((k) => open[k].goal)) - low({ Mo, Mi, Mc }), drop = off - 20 * Math.tanh(off / 20);
    if (!PHONE) { ZOOM = 0.93 * (1 - 0.2 * up); CX = 1028; CY = 344 - 215 * up + drop * ZOOM; }
    else { // hung from the top: the lower rim ends 10 px above the title, and moves up rather than into it
      const Ro = mul(mul(rx(VIEW.x), ry(VIEW.y)), about(rx(R.outer.rest))), rest = one ? foot(mul(Ro, about(ry(R.inner.rest))), 352) : foot(Ro, 390), over = Math.max(0, (one ? foot(Mi, 352) : foot(Mo, 390)) - rest);
      ZOOM = one ? 0.56 + (box.h - 210) * 0.0015 : Math.min(0.63, 0.53 + (box.h - 240) * 0.0011); CX = box.w / 2; CY = box.h * (1 - 0.88 * up + 0.26 * up * up) - 10 - (rest + (over * over) / (over + 6) - drop) * ZOOM;
    }
    return { V, Mo, Mi, Mc, turn, th: swing(S.th, now - t0)[0] + look.th.at(now), rad: swing(S.rad, now - t0)[0] + look.rad.at(now) };
  };
  // How far each course stands out of the card: the search and the quick look, then the hill under the cursor.
  const standing = (Mc, now) => {
    const x = hand.x.at(now), y = hand.y.at(now), s = hand.on.at(now), w = (PHONE ? 38 : 58) ** 2;
    return (i) => { const h = lift(i, now); if (s < 0.004) return h; const p = spot(Mc, i), d = ((p[0] - x) ** 2 + (p[1] - y) ** 2) / w; return d > 5 ? h : h + (24 - 0.8 * h) * s * Math.exp(-d); };
  };
  // A department lights up in about 150 ms and is dark again in 80; at most the new one and the brightest old one show.
  const light = (now) => {
    const k = C[eyed ?? target].k, old = data.depts.map((d, i) => (d.k === k ? 0 : lit[i].at(now))), top = old.indexOf(Math.max(...old));
    data.depts.forEach((d, i) => { const g = +(d.k === k); if (!g && i !== top) lit[i] = follow(24); else if (lit[i].goal !== g) { const x = lit[i].at(now); lit[i] = follow(g ? 24 : 60, 1, x); lit[i].to(g, now); } });
  };

  return {
    setTarget(code, matches, now) {
      const t = now - t0, next = idx[code];
      for (let i = 0; i < C.length; i++) { const s = shade(i, now), h = lift(i, now); shade0[i] = s; lift0[i] = h; }
      for (const k in S) { [S[k].x0, S[k].v0, S[k].f] = swing(S[k], t); }
      for (const k in look) { S[k].x0 += look[k].at(now); S[k].v0 += look[k].v(now); look[k] = follow(20); } // the search takes over from a quick look
      marks.clear(); eyed = null;
      const turn = ((C[next].th - S.th.x0) % 360 + 540) % 360 - 180, push = 0.6 + 0.4 * Math.min(1, Math.abs(turn) / 120);
      S.th.x1 = S.th.x0 + turn; S.rad.x1 = C[next].rad; S.turn.x1 = near(heading(next), S.turn.x0); S.th.f += 75 * PUSH * Math.max(0, 1 - Math.abs(turn) / 45); // already there: it still checks, and comes back
      // The heavy outer ring always dips forward and the card leans back against it; the inner ring rolls the way the needle turns.
      for (const k in PARTS) { const j = PARTS[k].kick * PUSH, m = Math.abs(j) * 1.6; S[k].f = Math.max(-m, Math.min(m, S[k].f + j * push * (k !== "inner" ? 1 : turn < 0 ? -1 : 1.5))); }
      target = next; t0 = now; on = new Set((matches ?? [code]).map((c) => idx[c]).filter((i) => i != null)); on.add(next); light(now);
      for (let i = 0; i < C.length; i++) {
        const hit = on.has(i), away = Math.abs(((C[i].th - C[next].th) % 360 + 540) % 360 - 180);
        shade1[i] = hit ? 1 : matches ? 0.24 : 0.78; lift1[i] = i === next ? FLOAT : hit ? LIFT : 0; wait[i] = hit ? 380 + away * 2.6 : 0; // matches stand up outwards from the needle
      }
    },
    pointer(nx, ny, now) {
      const { Mc } = pose(now), x = nx * box.w, y = ny * box.h, u = (x - CX) / (400 * ZOOM), v = (y - CY) / (400 * ZOOM), d = Math.hypot(u, v), hold = nx == null ? 0 : smooth((1.7 - d) / 0.7) / Math.max(1, d);
      for (const [k, g] of [["ox", -v], ["oy", u], ["iy", u * 0.45], ["cx", -v * 0.25]]) lean[k].to(g * PUSHED * hold, now); // the side under the cursor goes down
      if (nx == null || d > 1) { hand.on.to(0, now); return null; }
      if (hand.on.at(now) < 0.02) { hand.x = follow(26, 1, x); hand.y = follow(26, 1, y); }
      hand.x.to(x, now); hand.y.to(y, now); hand.on.to(1, now);
      let best = null, min = 60;
      const high = standing(Mc, now); C.forEach((c, i) => { const p = spot(Mc, i, high(i)), r = Math.hypot(p[0] - x, p[1] - y); if (r < min) { min = r; best = { code: c.code, x: p[0], y: p[1] }; } });
      return best;
    },
    point(code, now) {
      const i = code == null ? null : idx[code] ?? null; if (i === eyed) return;
      for (const [k, m] of marks) if (!m.goal && m.at(now) < 0.002) marks.delete(k);
      marks.get(eyed)?.to(0, now); eyed = i; if (i != null) { if (!marks.has(i)) marks.set(i, follow(18)); marks.get(i).to(1, now); }
      const c = C[i ?? target]; look.th.to(near(c.th, S.th.x1 + look.th.at(now)) - S.th.x1, now); look.rad.to(c.rad - S.rad.x1, now); light(now);
    },
    spot(code, now) { const i = idx[code]; if (i == null) return null; const { Mc } = pose(now), [x, y] = spot(Mc, i, standing(Mc, now)(i)); return { x, y }; },
    scroll(p, now) { for (const k in open) if (open[k].goal !== p) open[k].to(p, now); },
    draw(ctx, now) {
      const { V, Mo, Mi, Mc, turn, th, rad } = pose(now), high = standing(Mc, now), up = C.map((c, i) => high(i)), U = PHONE ? ZOOM * 1.2 : ZOOM / 0.93;

      const path = (pts, close) => { pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (close) ctx.closePath(); };
      const fill = (c, a = 1) => { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; };
      const line = (c, w, a = 1) => { ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1; };
      const across = (r, a, b, c) => { const g = ctx.createLinearGradient(CX - r * ZOOM, 0, CX + r * ZOOM, 0); g.addColorStop(0, a); g.addColorStop(0.45, b); g.addColorStop(1, c); return g; };
      const facing = (M) => smooth((M[2][2] - 0.12) / 0.25); // what is printed on a ring seen from the side fades before it smears
      const text = (M, s, a, r, z, font, color, alpha = 1, spin = 0, side = 0) => { // lettering lies in the plane of its ring
        const b = (((a + spin) % 360) + 360) % 360, low = side || (b > 98 && b < 262 ? -1 : 1), [x, y] = polar(a, r), c = Math.cos(a * T) * low, n = Math.sin(a * T) * low, o = flat(to(M, x, y, z)), e = flat(to(M, x + c, y + n, z)), d = flat(to(M, x - n, y + c, z));
        if (PHONE && (o[0] < 14 || o[0] > box.w - 14 || o[1] < 14)) return;
        ctx.save(); ctx.transform(e[0] - o[0], e[1] - o[1], d[0] - o[0], d[1] - o[1], o[0], o[1]); ctx.globalAlpha = alpha * facing(M); ctx.font = font; ctx.fillStyle = color; ctx.textAlign = "center"; ctx.fillText(s, 0, PHONE ? 4.4 / ZOOM : 4.4); ctx.restore();
      };

      // A flat hoop: r0..r1 wide, h deep, its pivots halfway down. half() draws only the part before or behind the centre as the eye sees it.
      // Hoops are concentric, so back halves, then the card, then front halves is an exact order for any tilt.
      const hoop = (M, r0, r1, h, face, marks) => {
        const up = to(M, 0, 0, 1), down = up.map((v) => -v), z = h / 2;
        const g = Array.from({ length: N }, (_, i) => { const a = (i * 360) / N, [x, y] = polar(a, 1), n = to(M, x, y, 0), c = to(M, x * r1, y * r1, 0), p = to(M, x * r1, y * r1, z), q = to(M, x * r0, y * r0, z), p_ = to(M, x * r1, y * r1, -z), q_ = to(M, x * r0, y * r0, -z); return { front: seen(c, c), out: seen(n, c), in: seen(n.map((v) => -v), to(M, x * r0, y * r0, 0)), top: seen(up, p), low: seen(down, p_), p: flat(p), q: flat(q), p_: flat(p_), q_: flat(q_) }; });
        const shows = (a) => { const s = g[Math.round((a / 360) * N + N) % N]; return s.top ? s.front : null; };
        return (f) => {
          for (const [side, a, b, paint] of [["in", "q", "q_", across(r0, "#8E9A9C", "#B9C3C3", "#D3DAD9")], ["out", "p", "p_", across(r1, "#DCE2E1", "#B4BFBF", "#7F8C8E")], ["low", "p_", "q_", "#C3CCCB"], ["top", "p", "q", face]])
            for (const r of runs(g.map((s) => s.front === f && s[side]))) { r.push((r.at(-1) + 1) % N); ctx.beginPath(); path([...r.map((i) => g[i][a]), ...r.map((i) => g[i][b]).reverse()], true); fill(paint); ctx.beginPath(); path(r.map((i) => g[i][a])); path(r.map((i) => g[i][b])); line(INK, 1.1); }
          marks((a, w = 0) => shows(a - w) === f || shows(a + w) === f);
        };
      };
      const rod = (pts, w) => { for (const [c, k, o] of [[INK, w, 0], [LINE, w - 2.4, 0], ["#E6EBEA", w * 0.42, -w / 9]]) { ctx.beginPath(); path(pts.map((p) => [p[0], p[1] + o])); line(c, k); } };
      const cap = (M, a, r, z) => { const [x] = at(M, a, r, z); if (PHONE && (x < 14 || x > box.w - 14)) return; for (const [s, c] of [[5.2, PAPER], [1.6, INK]]) { ctx.beginPath(); path(Array.from({ length: 20 }, (_, i) => { const [x, y] = polar(a, r), [u, v] = polar(i * 18, s); return flat(to(M, x + u, y + v, z)); }), true); fill(c, facing(M)); if (s > 2) line(INK, 1.1, facing(M)); } };

      const dept = data.depts.find((d) => d.k === C[eyed ?? target].k);
      const outer = hoop(Mo, 366, 390, 24, "#EDF0EF", (ok) => { // one tick for every five courses, a long one for every 25
        for (const long of PHONE ? [true] : [false, true]) { ctx.beginPath(); for (const d of data.depts) for (let i = 0; i <= d.n; i += 5) { if ((i % 25 === 0) !== long) continue; const a = d.a + ((d.b - d.a) * i) / d.n; if (!ok(a)) continue; path([at(Mo, a, 366, 12), at(Mo, a, long ? 379 : 373, 12)]); } line(long ? INK : SOFT, long ? 1.1 : 0.8); }
      });
      const inner = hoop(Mi, 322, 352, 22, FACE, (ok) => {
        if (!PHONE) for (const d of data.depts) { const a = (d.a + d.b) / 2 + ({ "01": -1.7, 46: 1.8, 23: 0.6 }[d.k] ?? 0); if (d.name && ok(a, 9)) text(Mi, d.name, a, 337, 11, `${d === dept ? 700 : 400} 14.5px "Hanken Grotesk", sans-serif`, d === dept ? INK : MID); }
        for (const q of [0, 90, 180, 270]) if (ok(AXIS + q)) cap(Mi, AXIS + q, 337, 11);
      });
      const pins = (M, r0, r1, q, f) => { for (const a of [AXIS + q, AXIS + q + 180]) { const p = to(M, ...polar(a, r1), 0); if (seen(p, p) === f) rod([at(M, a, r0), at(M, a, r1)], 12 * U); } };

      ctx.save(); ctx.lineJoin = "round";
      const one = lone(); ctx.layer?.("Yoke"); if (!one) rod(Array.from({ length: 61 }, (_, i) => { const u = i * 3 * T, [x, y] = polar(AXIS - 90, Math.cos(u) * 412); return flat(to(V, x, y, -Math.sin(u) * 412)); }), 15 * U);
      ctx.layer?.("Outer ring, back"); if (!one) { pins(Mo, 390, 412, 90, false); outer(false); pins(Mo, 350, 367, 0, false); }
      ctx.layer?.("Inner ring, back"); inner(false); pins(Mi, RC - 2, 323, 90, false);

      // --- card ---
      ctx.layer?.("Card"); const on_ = (a, r, z = 0) => at(Mc, a, r, TOP + z), round = (r, z) => Array.from({ length: N }, (_, i) => on_(i * 3, r, z));
      ctx.beginPath(); path(round(RC, -2 * TOP), true); fill(across(RC, "#DCE2E1", "#A9B4B5", "#7F8C8E")); line(INK, 1); ctx.beginPath(); path(round(RC), true); fill(FACE); line(INK, 1.4);
      for (const g of data.rings) { if (PHONE && g.w % 1) continue; ctx.beginPath(); path(round(far(g.r)), true); ctx.setLineDash(g.w === 3 ? [2, 4] : []); line(g.w === 3 ? SOFT : "#D5DCDB", 1); }
      const band = (PHONE ? 270 : 281) * K;
      ctx.setLineDash([]); ctx.beginPath(); for (const d of data.depts) path([on_(d.a - 0.65, RC), on_(d.a - 0.65, band)]); line(INK, 1.1);
      data.depts.forEach((d, j) => {
        const l = lit[j].at(now), n = Math.ceil((d.b - d.a) / 2), arc = Array.from({ length: n + 1 }, (_, i) => d.a - 0.65 + ((d.b - d.a + 1.3) * i) / n), a = (d.a + d.b) / 2, font = `700 ${PHONE ? 13 / ZOOM : 14}px "Hanken Grotesk", sans-serif`, r = (band + RC) / 2;
        if (l > 0.004) { ctx.beginPath(); path([...arc.map((a) => on_(a, RC)), ...arc.map((a) => on_(a, band)).reverse()], true); fill(INK, l); }
        if (d.b - d.a <= 5) return;
        text(Mc, d.k, a, r, TOP, font, d === dept ? INK : MID, 1 - (PHONE ? l : 0), turn); if (l < 0.004) return;
        if (!PHONE) return text(Mc, d.k, a, r, TOP, font, PAPER, l, turn);
        ctx.font = font; const wide = (s) => ctx.measureText(s).width / r / T, full = `${d.k} ${d.name}`, s = wide(full) < d.b - d.a - 2 ? full : d.k, b = (((a + turn) % 360) + 360) % 360, dir = b > 98 && b < 262 ? -1 : 1; // number and name, letter by letter along the rim
        [...s].forEach((ch, i) => text(Mc, ch, a + dir * (wide(s.slice(0, i)) + wide(ch) / 2 - wide(s) / 2), r, TOP, font, PAPER, l, turn, dir));
      });

      // Dots are discs lying on the card: one ellipse shape for the whole card, scaled by distance.
      const m = Mc, E = (m[0][0] + m[1][1]) / 2, F = (m[0][0] - m[1][1]) / 2, G = (m[1][0] + m[0][1]) / 2, H = (m[1][0] - m[0][1]) / 2, big = Math.hypot(E, H) + Math.hypot(F, G), small = Math.abs(Math.hypot(E, H) - Math.hypot(F, G)), rot = (Math.atan2(H, E) + Math.atan2(G, F)) / 2;
      const disc = (p, r) => { ctx.moveTo(p[0] + Math.cos(rot) * r * p[2] * big, p[1] + Math.sin(rot) * r * p[2] * big); ctx.ellipse(p[0], p[1], r * p[2] * big, r * p[2] * small, rot, 0, 2 * Math.PI); };
      ctx.layer?.("Courses");
      const tones = {}, tall = []; C.forEach((c, i) => { if (up[i] > 0.05 || on.has(i)) tall.push(i); else (tones[Math.round(shade(i, now) * 25) / 25] ??= []).push(i); });
      const size = (i) => Math.max(C[i].r, PHONE ? 1.15 / ZOOM : 0);
      for (const a in tones) { ctx.beginPath(); for (const i of tones[a]) disc(spot(Mc, i), size(i)); fill(INK, +a); }

      // --- needle: shadow on the card, courses standing on stems, blade floating at FLOAT ---
      const tip = far(rad) - 9 * BOLD, blade = (side, len, z, dx = 0, dy = 0) => { const q = (r, o) => { const [x, y] = polar(th, r), [u, v] = polar(th + 90, o); return flat(to(Mc, x + u + dx, y + v + dy, TOP + z)); }; return [q(len, 0), q(0, side * 9 * BOLD), q(0, 0)]; };
      const [sx, sy] = [14 * Math.cos(turn * T) + 20 * Math.sin(turn * T), 20 * Math.cos(turn * T) - 14 * Math.sin(turn * T)]; ctx.layer?.("Needle shadow");
      ctx.beginPath(); for (const l of [tip, -72]) { const [a, b] = [blade(1, l, 0, sx, sy), blade(-1, l, 0, sx, sy)]; path([a[0], a[1], b[1]], true); } fill(SOFT, 0.26);
      ctx.layer?.("Matches"); ctx.beginPath(); for (const i of tall) path([spot(Mc, i), spot(Mc, i, up[i])]); line(SOFT, 1);
      ctx.beginPath(); for (const i of tall) if (lift(i, now) > 1) disc(spot(Mc, i), 1.8); fill(SOFT);
      const tops = {}, bump = (i) => clamp((up[i] - lift(i, now)) / 24), dark = (i) => { const s = shade(i, now); return s + (1 - s) * 0.7 * bump(i); }, first = (i) => clamp((lift(i, now) - LIFT) / (FLOAT - LIFT)), head = (i) => { const r = size(i); return r + (Math.max(PHONE ? 5.6 : 4.6, r * 1.25) - r) * clamp(lift(i, now) / LIFT) + (PHONE ? 3 : 1.8) * first(i) + bump(i); };
      for (const i of tall) if (first(i) < 0.01) (tops[Math.round(dark(i) * 25) / 25] ??= []).push(i);
      for (const a in tops) { ctx.beginPath(); for (const i of tops[a]) disc(spot(Mc, i, up[i]), head(i)); fill(INK, +a); }
      for (const i of tall) if (first(i) >= 0.01) { const p = spot(Mc, i, up[i]); ctx.beginPath(); disc(p, head(i) + 1.8 * BOLD * first(i)); fill(FACE); ctx.beginPath(); disc(p, head(i)); fill(INK, shade(i, now)); } // the found one, clear of its neighbours

      ctx.layer?.("Needle");
      for (const [l, c] of [[-72, INK], [tip, RED]]) { const a = blade(1, l, FLOAT), b = blade(-1, l, FLOAT); ctx.beginPath(); path([a[0], a[1], b[1]], true); fill(c); ctx.beginPath(); path(a, true); fill(l < 0 ? "#FFFFFF" : INK, 0.2); }
      ctx.beginPath(); disc(on_(0, 0, FLOAT + 2), 6.5 * BOLD); fill(FACE); line(INK, 1.5);

      ctx.layer?.("Inner ring, front"); pins(Mi, RC - 2, 323, 90, true); inner(true);
      ctx.layer?.("Outer ring, front and bearings"); if (!one) { pins(Mo, 350, 367, 0, true); outer(true); pins(Mo, 390, 412, 90, true);
      for (const a of [AXIS - 90, AXIS + 90]) { const p = at(V, a, 412); ctx.beginPath(); ctx.ellipse(p[0], p[1], 9 * U, 12 * U, 0, 0, 2 * Math.PI); fill("#D5DCDB"); line(INK, 1.2); ctx.beginPath(); ctx.ellipse(p[0] - 1, p[1] - 1, 4.5 * U, 6.5 * U, 0, 0, 2 * Math.PI); fill(FACE); line(INK, 1); } }
      ctx.restore();
    },
  };
}
