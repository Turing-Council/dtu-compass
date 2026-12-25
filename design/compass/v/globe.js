// The compass as a globe. Bearing = department on both halves; top half: distance from the pole = workload, bottom half: distance from the pole = average grade.
// The cursor only moves the needle; a search turns the globe a little. Scrolling turns it on its axis on a desktop, and rolls it to its lower half on a phone. On a desktop up is always Maths until the page moves; a phone spins it to bring the found course to the bottom.
import { follow, near } from "./motion.js?4864a9ec";
export default function create(data, box = { w: 1440, h: 744, phone: false }) {
  const T = Math.PI / 180, INK = "#10171A", GREY = "#465257", LINE = "#A9B4B5", PAPER = "#F5F7F6", RED = "#DE2C18";
  const PHI = (64 / 270) * T, RIM = 71 * T, FLARE = 60 * T, H = 0.08, ROLL = 90 * T, LIGHT = [-0.5, -0.6, 0.62];
  const clamp = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => ((u = clamp(u)), u * u * (3 - 2 * u)), mix = (a, b, u) => a + (b - a) * u;
  const vec = (th, ph) => [Math.sin(ph) * Math.sin(th), -Math.sin(ph) * Math.cos(th), Math.cos(ph)], grade = (g) => (166 - (12 - g) * 8.5) * T;
  const ROWS = 192, RULE = new Float64Array(ROWS * 181 * 3); for (let i = 0, o = 0; i < ROWS; i++) for (let j = 0; j <= 180; j++, o += 3) RULE.set(vec(j * 2 * T, (6 + i * 0.9) * T), o);
  const cs = data.courses, by = Object.fromEntries(cs.map((c, i) => [c.code, i]));
  const sites = [...cs.map((c, i) => ({ i, c, g: vec(c.th * T, c.rad * PHI) })), ...cs.flatMap((c, i) => (c.avg == null ? [] : [{ i, c, g: vec(c.th * T, grade(c.avg)), south: true }]))];

  // Orientation: spin about the pole, tilt the pole towards (vx, vy), then roll the front upwards.
  const turn = (vx, vy, roll, spin) => {
    const a = Math.hypot(vx, vy) || 1e-9, ux = vx / a, uy = vy / a, s = Math.sin(a), k = Math.cos(a) - 1, sr = Math.sin(roll), cr = Math.cos(roll), sp = Math.sin(spin * T), cp = Math.cos(spin * T);
    const f = (x, y, z) => { const p = ux * x + uy * y, q = k * p + s * z, Y = y + uy * q, Z = (k + 1) * z - s * p; return [x + ux * q, Y * cr - Z * sr, Y * sr + Z * cr]; };
    const X = f(cp, sp, 0), Y = f(-sp, cp, 0), Z = f(0, 0, 1), m = ([x, y, z]) => [x * X[0] + y * Y[0] + z * Z[0], x * X[1] + y * Y[1] + z * Z[1], x * X[2] + y * Y[2] + z * Z[2]];
    return Object.assign(m, { X, Y, Z });
  };
  const frame = () => (box.phone ? { R: Math.min(236, Math.max(205, 0.72 * box.h)), W: 30 } : { R: Math.min(350, Math.max(250, (box.h - 52) / 2)), W: 36 });
  // Height of the lowest point under the centre: the ball, or the ring where that hangs lower.
  const drop = (zy) => { const { R, W } = frame(), a = R * Math.cos(RIM) + W * Math.sin(FLARE - RIM), b = R * Math.sin(RIM) + W * Math.cos(FLARE - RIM); return Math.max(R, a * zy + b * Math.sqrt(1 - zy * zy)); };
  // Resting tilt [x, y] and spin for a found course. Desktop: the pole always leans up and only sways a little away from the course, so the globe never looks down. Phone: the course comes to the visible lower half.
  const aim = (c, spin0) => {
    if (!box.phone) return [-7 * T * Math.sin(c.th * T), -Math.max(8 * T, Math.min(17 * T, 68 * T - c.rad * PHI * Math.cos(c.th * T))), 0]; // 18 in all, so the whole ring stays in front; a course far out at the top gets less lean, or it would slip over the horizon
    const d = near(c.th - 180, 0), side = Math.sign(d || 1) * Math.min(24, Math.max(9, Math.abs(d))), ph = c.rad * PHI; let y = 0;
    for (let i = 0; i < 4; i++) { const cy = box.h - 10 - drop(Math.sin(y)), low = (f) => Math.asin(clamp((f * box.h - cy) / frame().R)); const hub = Math.asin(Math.max(-1, Math.min(1, (30 - cy) / (frame().R * (1 + H))))); y = Math.min(low(0.77), Math.max(low(0.5), ph - 15 * T, ph + hub)) - ph; } // hub: the whole hub shows, if the course still lands well
    return [0.1 * Math.sign(side), y, near(180 + side - c.th, spin0)];
  };

  // How far the page turns the globe: on a desktop until the course is up at 50 degrees left or right, whichever is further, so there is always a clear turn and the course ends above the list.
  const away = (c) => (box.phone ? ROLL : [-50, 50].map((g) => near(g - c.th, 0)).sort((x, y) => Math.abs(y) - Math.abs(x))[0]);

  let page = 0, found = by["34753"], quick = null, t0 = -1e9, dim0 = 0, dim1 = 0, L0 = cs.map((_, i) => +(i === found)), L1 = L0, shape = "";
  const a0 = aim(cs[found], 0), tx = follow(7, a0[0]), ty = follow(7, a0[1]), spin = follow(8, a0[2]);
  let th = follow(10, cs[found].th), len = follow(8.5, cs[found].rad), hand = [0, 0];
  const swing = (c, w, now) => { const go = (f, g) => { const n = follow(w, f.at(now)); n.to(g, now, f.v(now)); return n; }; th = go(th, near(c.th, th.at(now))); len = go(len, c.rad); };
  const look = follow(24), turns = follow(8, away(cs[found])); // look = a course is under the cursor
  const big = new Map([[found, follow(20, 1)]]); // the course the needle is on is the biggest dot
  const mark = (i, now) => { if (!big.has(i)) big.set(i, follow(20)); for (const [k, f] of big) { if (f.goal !== +(k === i)) f.to(+(k === i), now); if (!f.goal && k !== i && Math.abs(f.at(now)) < 1e-4) big.delete(k); } };

  const dim = (now) => mix(dim0, dim1, smooth((now - t0) / 350));
  const lift = (i, now) => mix(L0[i], L1[i], smooth((now - t0 - 80 - cs[i].rad * 1.6) / 380)); // pins rise from the pole outwards
  const pose = (now) => {
    const { R, W } = frame(), moved = turns.at(now) * (1 - (1 - page) ** 2), rolled = box.phone ? moved : 0, ball = turn(tx.at(now), ty.at(now), rolled, spin.at(now) + (box.phone ? 0 : moved)), fold = mix(FLARE, 22 * T, smooth((0.85 - ball.Z[2]) / 0.7));
    // The lower edge, ball or ring, closes just above what lies below: the list, or the title on a phone.
    return { R, W, ball, fold, rolled, turned: box.phone ? 0 : moved, cx: box.phone ? box.w / 2 : box.w - 396, cy: box.h - 10 - drop(ball.Z[1]), H: H * (1 - 0.6 * smooth(rolled / ROLL)) };
  };
  // Where a course is drawn: foot on the surface, head on its stem. still = where it stands without a cursor, which is what the cursor picks from, so a pick never moves the next pick.
  const place = (s, now, P, still) => {
    const p = P.ball(s.g); if (s.south && p[2] < 0) return null; const show = s.south ? smooth(Math.abs(P.rolled) / (18 * T)) : 1; if (show < 0.02) return null;
    // Pins lie down into flat dots in the last degrees before the horizon and the ring, so nothing ever stands on the rim.
    const edge = Math.min(smooth((Math.asin(Math.min(1, p[2])) - 8 * T) / (10 * T)), smooth(Math.abs(Math.acos(Math.max(-1, Math.min(1, p[0] * P.ball.Z[0] + p[1] * P.ball.Z[1] + p[2] * P.ball.Z[2]))) - RIM - (s.south ? 5 * T : 0)) / (7 * T)));
    const m = edge * (still ? L1[s.i] : lift(s.i, now)), f = still ? 0 : edge * (big.get(s.i)?.at(now) ?? 0) * (s.south ? look.at(now) : 1);
    const up = 1 - (1 - (s.south ? 0 : m)) * (1 - f), h = P.R * Math.min(1 + P.H * up, Math.max(1, 0.95 / Math.hypot(p[0], p[1])));
    return { s, p, up, m, f, show, x: p[0] * h, y: p[1] * h };
  };

  return {
    setTarget(code, matches, now) {
      if (by[code] == null) return;
      const D = dim(now), n0 = th.at(now); L0 = cs.map((_, i) => lift(i, now)); dim0 = D; dim1 = +!!matches; t0 = now; found = by[code];
      const on = new Set(matches ?? [code]); on.add(code); L1 = cs.map((c) => +on.has(c.code));
      const c = cs[found], to = near(c.th, n0), a = aim(c, spin.at(now) + n0 - to); // on a phone the needle and the globe turn as one, so the needle never swings out and back
      tx.to(a[0], now); ty.to(a[1], now); spin.to(a[2], now);
      swing(c, box.phone ? 8 : 10, now); quick = null; look.to(0, now); mark(found, now); turns.to(away(c), now);
    },
    pointer(nx, ny, now) {
      if (nx == null) return null; const P = pose(now), x = nx * box.w - P.cx, y = ny * box.h - P.cy; if (Math.hypot(x, y) > P.R + P.W * 0.9) return null; hand = [x + P.cx, y + P.cy];
      let best = null, d = Infinity; // inside the dial there is always a nearest course: a gap in the dots must not send the needle home and back
      for (const s of sites) { if (hush(s, now)) continue; const q = place(s, now, P, true); if (!q || q.p[2] <= 0.12) continue; const e = Math.hypot(q.x - x, q.y - y); if (e < d) { d = e; best = q; } }
      return best && { code: best.s.c.code, x: best.x + P.cx, y: best.y + P.cy };
    },
    point(code, now) {
      const i = by[code] ?? null; if (i === quick) return; quick = i; mark(i ?? found, now); look.to(+(i != null), now); swing(cs[i ?? found], i == null ? 12 : 20, now);
    },
    spot(code, now) {
      const P = pose(now), q = sites.filter((s) => s.c.code === code).map((s) => place(s, now, P)).filter((q) => q?.p[2] > 0), far = (q) => Math.hypot(q.x + P.cx - hand[0], q.y + P.cy - hand[1]);
      if (by[code] === quick) q.sort((a, b) => far(a) - far(b)); // both halves in sight: the one under the hand
      return q[0] ? { x: q[0].x + P.cx, y: q[0].y + P.cy } : null;
    },
    scroll(p) { page = p; },
    draw(ctx, now) {
      if (shape !== (shape = `${box.w} ${box.h} ${box.phone}`) && box.phone) { const a = aim(cs[found], spin.goal); tx.to(a[0], now); ty.to(a[1], now); spin.to(a[2], now); }
      const P = pose(now), { R, W, ball, fold, H } = P, phone = box.phone, seen = (p) => p[2] > 0 || Math.hypot(p[0], p[1]) > R, D = dim(now), bear = th.at(now), reach = len.at(now);
      const at = (t, p, h = 1) => ball(vec(t, p)).map((q) => q * R * h);
      const line = (pts, ok = seen) => { let pen = false; for (const p of pts) { const o = ok(p); if (o) pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = o; } };
      const par = (p) => Array.from({ length: 121 }, (_, i) => at(i * 3 * T, p)), mer = (t, p0, p1) => Array.from({ length: 31 }, (_, i) => at(t, p0 + ((p1 - p0) * i) / 30));
      const ink = (c, w, al = 1) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al; ctx.stroke(); ctx.globalAlpha = 1; };
      // A point on the flared ring: base on the sphere, leaning out so its numbers face the reader; it closes like a collar as the ring rolls over to the front.
      const rim = (t, u) => { const p = ball(vec(t, RIM)), o = ball([Math.cos(RIM) * Math.sin(t), -Math.cos(RIM) * Math.cos(t), -Math.sin(RIM)]); return p.map((q, i) => q * R + u * (Math.cos(fold) * o[i] + Math.sin(fold) * q)); };
      const half = (front) => (p) => (front ? p[2] > -3 : p[2] <= 3);
      const band = (a0, a1, ok) => { const n = Math.ceil((a1 - a0) / 3); let r = []; const end = () => { if (r.length > 1) { r.forEach((t, i) => { const p = rim(t, 0); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); r.reverse().forEach((t) => { const p = rim(t, W); ctx.lineTo(p[0], p[1]); }); ctx.closePath(); } r = []; }; for (let i = 0; i <= n; i++) { const t = (a0 + ((a1 - a0) * i) / n) * T; ok(rim(t, 0)) ? r.push(t) : end(); } end(); };
      ctx.save(); ctx.translate(P.cx, P.cy); ctx.lineJoin = "round";

      const rd = ((bear % 360) + 360) % 360, under = data.depts.find((d) => rd >= d.a - 0.65 && rd < d.b + 0.65) ?? data.depts[0];
      const collar = (front) => {
        const ok = half(front), edge = (u) => { ctx.beginPath(); let pen = false; for (let i = 0; i <= 180; i++) { const o = ok(rim(i * 2 * T, 0)), p = rim(i * 2 * T, u); if (o) pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = o; } };
        const cut = (t, u0, u1) => { if (!ok(rim(t, 0))) return; const p = rim(t, u0), q = rim(t, u1); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
        ctx.beginPath(); band(0, 360, ok); ctx.fillStyle = "#FFFFFF"; ctx.fill();
        ctx.beginPath(); band(under.a - 0.65, under.b + 0.65, ok); ctx.fillStyle = INK; ctx.fill();
        edge(0); ink(INK, 1); edge(W); ink(INK, 1.6);
        ctx.beginPath(); for (const d of data.depts) cut((d.a - 0.65) * T, 0, W); ink(INK, 1.1);
        // One tick per ten courses, so the scale says how big a department is.
        if (!phone) { ctx.beginPath(); for (const d of data.depts) for (let i = 10; i < d.n; i += 10) cut((d.a + ((d.b - d.a) * i) / d.n) * T, W, W - (i % 50 ? 4 : 7)); ink("#8D999B", 0.8); }
        if (front) for (const d of data.depts) {
          const m = (d.a + d.b) / 2, v = W * (phone ? 0.5 : 0.42), c = rim(m * T, v), up = rim(m * T, v + 1), sd = rim((m + 0.2) * T, v), l = R * Math.sin(RIM) * 0.2 * T;
          if (rim(m * T, 0)[2] <= 0 && Math.hypot(c[0], c[1]) < R + 6) continue;
          const wide = (d.b - d.a) * T * R * 0.95, nw = d.k.length * 7, full = d.name && (!phone || (d === under && Math.abs(c[0]) < box.w / 2 - 50)) && wide > nw + 14 + d.name.length * 6.6; if (wide < 15) continue;
          if (phone && (Math.abs(c[0]) > box.w / 2 - 14 || P.cy + c[1] < 14)) continue;
          const tip = Math.cos((m + P.turned) * T), low = phone ? up[1] > c[1] : tip < 0, g = low ? -1 : 1; ctx.save(); // names turn upright as they pass the side, unseen
          ctx.globalAlpha = 1 - (1 - smooth(Math.abs(tip) / 0.14)) * clamp(Math.abs(P.turned) / 8);
          if (phone && !full) ctx.translate(c[0], c[1]); else ctx.transform((g * (sd[0] - c[0])) / l, (g * (sd[1] - c[1])) / l, -g * (up[0] - c[0]), -g * (up[1] - c[1]), c[0], c[1]);
          ctx.fillStyle = d === under ? "#FFFFFF" : INK; ctx.textBaseline = "middle";
          const x0 = full ? -(nw + 5 + d.name.length * 6.2) / 2 : 0; ctx.textAlign = full ? "left" : "center"; ctx.font = '700 12.5px "Hanken Grotesk", sans-serif'; ctx.fillText(d.k, x0, 0);
          if (full) { ctx.font = '400 12.5px "Hanken Grotesk", sans-serif'; ctx.fillText(d.name, x0 + nw + 5, 0); } ctx.restore();
        }
      };
      ctx.layer?.("Bezel, far side"); collar(false);
      ctx.layer?.("Globe"); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fillStyle = "#FAFBFB"; ctx.fill(); ink(INK, 1.4);

      // Terminator: the light stays in the room, the fine rulings belong to the globe and thicken where it turns from the light. The ring throws its shade too.
      ctx.layer?.("Shade"); const seg = [[], [], [], []], { X, Y, Z } = ball, N = Z, s0c = Math.cos(82 * T), s1c = Math.cos(RIM);
      for (let i = 0, o = 0; i < ROWS; i++) {
        const dark = 0.3 - [0, 0.14, 0.05, 0.2][i % 4]; let kb = -1, x0 = 0, y0 = 0, s0 = -9; // the offsets feather the edge, as an engraver would
        for (let j = 0; j <= 180; j++, o += 3) {
          const a = RULE[o], b = RULE[o + 1], c = RULE[o + 2], z = a * X[2] + b * Y[2] + c * Z[2]; if (z <= 0) { kb = -1; s0 = -9; continue; }
          const x = a * X[0] + b * Y[0] + c * Z[0], y = a * X[1] + b * Y[1] + c * Z[1], r = x * N[0] + y * N[1] + z * N[2], sh = dark + (r < s1c && r > s0c ? (0.45 * (r - s0c)) / (s1c - s0c) : 0) - x * LIGHT[0] - y * LIGHT[1] - z * LIGHT[2], n = sh <= 0 ? -1 : Math.min(3, Math.floor(sh * 5));
          if (s0 > -9 && (n >= 0 || kb >= 0)) { const f = s0 * sh < 0 ? s0 / (s0 - sh) : -1, ex = x0 + (x - x0) * f, ey = y0 + (y - y0) * f; if (kb < 0) seg[n].push(1, ex, ey, 0, x, y); else if (n < 0) seg[kb].push(0, ex, ey); else { seg[kb].push(0, x, y); if (n !== kb) seg[n].push(1, x, y); } } else if (n >= 0) seg[n].push(1, x, y);
          kb = n; x0 = x; y0 = y; s0 = sh;
        }
      }
      seg.forEach((l, i) => { ctx.beginPath(); for (let q = 0; q < l.length; q += 3) l[q] ? ctx.moveTo(l[q + 1] * R, l[q + 2] * R) : ctx.lineTo(l[q + 1] * R, l[q + 2] * R); ink(GREY, 0.35 + 0.17 * i, 0.5 + 0.1 * i); });

      const hair = phone ? 1 : 0.8, some = phone ? data.rings.filter((g) => g.w % 1 === 0) : data.rings, marks = [10, 7, 4];
      ctx.layer?.("Graticule"); ctx.beginPath(); for (const d of data.depts) line(mer((d.a - 0.65) * T, 9 * T, 171 * T)); ink(LINE, hair, phone ? 0.7 : 1);
      ctx.beginPath(); for (const g of some) if (g.w !== 3) line(par(g.r * PHI)); for (const p of [9 * T, 90 * T, ...marks.map(grade), 171 * T]) line(par(p)); ink(LINE, hair);
      ctx.beginPath(); line(par(119.83 * PHI)); ctx.setLineDash([2, 4]); ink(INK, 1.2); ctx.setLineDash([]);
      ctx.font = '400 12px "Hanken Grotesk", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const note = (q, s, w) => { if (q[2] < R * 0.3 || Math.abs(q[0]) > box.w / 2 - 14) return; ctx.fillStyle = "#FAFBFB"; ctx.fillRect(q[0] - w / 2, q[1] - 6, w, 12); ctx.fillStyle = GREY; ctx.fillText(s, q[0], q[1] + 0.5); };
      for (const g of some) note(at(-2.1 * T, g.r * PHI), String(g.w), 20);
      if (P.rolled > 0.1) for (const g of marks) note(at(183.46 * T, grade(g)), `grade ${g}`, 54);

      // Every other course lies flat on the surface, so only matches and the course being read stand up.
      ctx.layer?.("Courses"); const dots = [[], [], [], [], []], pins = Array.from({ length: 6 }, () => []);
      for (const s of sites) {
        if (hush(s, now)) continue; const q = place(s, now, P); if (!q || !seen([q.x, q.y, q.p[2]])) continue; const z = q.p[2], r = Math.max(phone ? 1.1 : 0, s.c.r * (phone ? 0.85 : 1) * (0.72 + 0.4 * Math.max(0, z))) * q.show * (few(s) ? smooth(4 * Math.max(q.m, q.f)) : 1);
        if (q.up < 0.02 && q.m < 0.02) dots[Math.min(4, Math.max(0, Math.floor(z * 5)))].push([q.x, q.y, Math.max(0.4, z), r]);
        else { const k = clamp(Math.max(q.up, q.m) * 1.25); pins[Math.min(5, Math.floor(k * 6))].push({ ...q, r: mix(mix(r, 4.4, q.m), 6.4, q.f) * mix(1, q.show, 0.8), k }); }
      }
      dots.forEach((b, i) => { ctx.beginPath(); for (const [x, y, z, r] of b) { const o = Math.atan2(y, x); ctx.moveTo(x + r * z * Math.cos(o), y + r * z * Math.sin(o)); ctx.ellipse(x, y, r * z, r, o, 0, 2 * Math.PI); } ctx.fillStyle = INK; ctx.globalAlpha = (0.38 + 0.13 * i) * (1 - 0.68 * D); ctx.fill(); }); ctx.globalAlpha = 1;

      // Risen courses: ball pins standing out of the surface, with a foot shadow away from the light. Under the needle's tip the stem is left out.
      ctx.layer?.("Matches"); let top = null; ctx.lineCap = "round";
      ctx.beginPath(); for (const b of pins) for (const q of b) if (q.p[2] > 0) { const x = q.p[0] * R, y = q.p[1] * R; ctx.moveTo(x, y); ctx.lineTo(x + 13 * q.up, y + 16 * q.up); } ink(LINE, 2, 0.45); ctx.lineCap = "butt";
      pins.forEach((b, i) => { const u = (i + 0.5) / 6; ctx.beginPath(); for (const q of b) { ctx.moveTo(mix(q.p[0] * R, q.x, q.f), mix(q.p[1] * R, q.y, q.f)); ctx.lineTo(q.x, q.y); } ink(INK, 1.1, u); });
      pins.forEach((b, i) => {
        const u = i / 5; ctx.beginPath(); for (const q of b) { if (q.f > 0.5 && !(top?.f > q.f)) top = q; ctx.moveTo(q.x + q.r, q.y); ctx.arc(q.x, q.y, q.r, 0, 7); }
        if (i) ink(PAPER, 2 * u); ctx.fillStyle = INK; ctx.globalAlpha = mix(0.8 * (1 - 0.68 * D), 1, u); ctx.fill(); ctx.globalAlpha = 1;
      });

      // Needle: a folded blade that follows the globe along one meridian, from the pole to the course; its tip ends at the dot.
      const nt = bear * T, side = [Math.cos(nt), Math.sin(nt), 0], thick = phone ? 8 : 9;
      const blade = (p1, w, sd, h) => { const o = [], n = 40; for (let i = 0; i <= n; i++) { const m = vec(nt, (p1 * i) / n), q = ball(m.map((v, j) => v * R * h + side[j] * sd * w * (1 - i / n))); if (p1 < 0 ? Math.hypot(q[0], q[1]) < R && q[2] > 0 : seen(q)) o.push(q); } return o; }; // the tail goes under at the horizon
      const face = (p1, sd, col) => { const c = blade(p1, thick, 0, 1 + H), e = blade(p1, thick, sd, 1 + H).reverse(); if (c.length < 2) return; ctx.beginPath(); line([...c, ...e], () => true); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
      const end = Math.max(0, reach * PHI - 7.5 / R), run = (p) => blade(p, 0, 0, 1 + H).reduce((l, q, i, a) => l + (i ? Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) : 0), 0), red = run(end);
      let tail = -17 * T; for (let i = 0; i < 3; i++) tail *= Math.min(1, red / (1.35 * run(tail) + 1e-9)); // seen at a slant the red half shortens: the tail never looks longer
      ctx.layer?.("Needle shadow"); ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.clip(); ctx.translate(13, 16); ctx.beginPath(); line([...blade(tail, 0, 0, 1).reverse().slice(0, 1), ...blade(end, thick, 1, 1), ...blade(end, thick, -1, 1).reverse()], () => true); ctx.closePath(); ctx.fillStyle = GREY; ctx.globalAlpha = 0.16; ctx.fill(); ctx.restore();
      ctx.layer?.("Needle"); face(tail, 1, INK); face(tail, -1, GREY); face(end, -1, RED); face(end, 1, "#B32111");
      const hub = ball([0, 0, R * (1 + H)]); if (seen(hub)) { ctx.beginPath(); ctx.arc(hub[0], hub[1], 5.5, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ink(INK, 1.6); }
      ctx.layer?.("Reading"); if (top) { ctx.beginPath(); ctx.arc(top.x, top.y, top.r, 0, 7); ink(PAPER, 2); ctx.fillStyle = INK; ctx.fill(); }
      ctx.layer?.("Bezel"); collar(true); // last, so whatever rolls out goes under the rim
      ctx.restore();
    },
  };
  function few(s) { return box.phone && s.c.students < 14; } // a phone leaves out the least-taken courses, unless they are found
  function hush(s, now) { return few(s) && !lift(s.i, now) && !big.has(s.i); }
}
