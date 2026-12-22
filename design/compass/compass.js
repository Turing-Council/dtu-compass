// The compass as the cap of a globe. Pole = lightest workload, meridians = departments, parallels = workload.
// The globe hangs in a gimbal: it can tilt any way but never spins, so up is always Maths and a bearing always means the same department.
export default function create(data) {
  const CX = 1044, CY = 420, R = 350, T = Math.PI / 180, INK = "#10171A", PAPER = "#F5F7F6", RED = "#DE2C18";
  const PHI = (64 / 270) * T, RIM = 71 * T, FLARE = 60 * T, H = 0.08, LIGHT = [-0.5, -0.6, 0.62];
  const clamp = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => ((u = clamp(u)), u * u * (3 - 2 * u));
  const vec = (th, ph) => [Math.sin(ph) * Math.sin(th), -Math.sin(ph) * Math.cos(th), Math.cos(ph)];
  const RULE = new Float64Array(160 * 181 * 3); for (let i = 0, o = 0; i < 160; i++) for (let j = 0; j <= 180; j++, o += 3) RULE.set(vec(j * 2 * T, (6 + i * 0.9) * T), o);
  const cs = data.courses.map((c) => ({ ...c, g: vec(c.th * T, c.rad * PHI) })), by = Object.fromEntries(cs.map((c, i) => [c.code, i]));

  // Damped spring in closed form; starts from the value and speed on screen, so a new search never jumps.
  const spring = (f, to, t0, w, z, kick = 0) => { const x = f(t0) - to, v = (f(t0) - f(t0 - 4)) / 4 + kick, a = z * w, d = w * Math.sqrt(1 - z * z), b = (v + a * x) / d; return (n) => { const t = Math.max(0, n - t0); return to + Math.exp(-a * t) * (x * Math.cos(d * t) + b * Math.sin(d * t)); }; };
  const aim = (c) => { const k = Math.min(0.56 * c.rad * PHI, 28 * T); return [-k * Math.sin(c.th * T), k * Math.cos(c.th * T)]; };
  let ti = by["34753"], t0 = -1e9, dim0 = 0, dim1 = 0, L0 = cs.map((_, i) => +(i === ti)), L1 = L0, px = () => 0, py = () => 0;
  const [hx, hy] = aim(cs[ti]);
  let tx = () => hx, ty = () => hy, th = () => cs[ti0].th, ph = () => cs[ti0].rad, was = { i: ti, u: 0 }; const ti0 = ti, lock = (n) => smooth((n - t0 - 620) / 250); // the ring closes once the needle has come to rest
  // Idle sway and pointer tilt stop after a minute and a half, which is also the still frame reduced motion gets.
  const live = (n) => 1 - smooth((n - Math.max(t0, 0) - 6e4) / 3e4);
  const extra = (n) => { const k = live(n); return [k * (0.012 * Math.sin(n / 5200) + px(n)), k * (0.009 * Math.sin(n / 7100) + py(n))]; };
  const dim = (n) => dim0 + (dim1 - dim0) * smooth((n - t0) / 350);
  const lift = (i, n) => L0[i] + (L1[i] - L0[i]) * smooth((n - t0 - 80 - cs[i].rad * 1.6) / 380); // pins rise from the pole outwards

  return {
    setTarget(code, matches, now) {
      const e0 = extra(now), d = dim(now); L0 = cs.map((_, i) => lift(i, now)); dim0 = d; dim1 = +!!matches; was = { i: ti, u: lock(now) }; t0 = now; ti = by[code];
      const on = new Set(matches ?? [code]); on.add(code); L1 = cs.map((c) => +on.has(c.code));
      const c = cs[ti], e1 = extra(now), [ax, ay] = aim(c), a = th(now), turn = ((((c.th - a) % 360) + 540) % 360) - 180, tap = Math.max(0, 1 - Math.abs(turn) / 30), keep = (f, k) => (n) => f(n) + (e0[k] - e1[k]);
      tx = spring(keep(tx, 0), ax, now, 0.0055, 0.68, 0.0006 * tap); ty = spring(keep(ty, 1), ay, now, 0.0055, 0.68, 0.0004 * tap);
      th = spring(th, a + turn, now, 0.0075, 0.65, -0.13 * tap); ph = spring(ph, c.rad, now, 0.0075, 0.85);
    },
    pointer(nx, ny, now) { px = spring(px, nx == null ? 0 : (nx - 0.75) * 0.13, now, 0.007, 0.95); py = spring(py, nx == null ? 0 : (ny - 0.6) * 0.1, now, 0.007, 0.95); },
    draw(ctx, now) {
      const [ex, ey] = extra(now), vx = tx(now) + ex, vy = ty(now) + ey, a = Math.hypot(vx, vy) || 1e-9, ux = vx / a, uy = vy / a, s = Math.sin(a), k = Math.cos(a) - 1;
      const rot = ([x, y, z]) => { const p = ux * x + uy * y, q = k * p + s * z; return [x + ux * q, y + uy * q, (k + 1) * z - s * p]; };
      const at = (t, p, h = 1) => rot(vec(t, p)).map((q) => q * R * h), seen = (p) => p[2] > 0 || Math.hypot(p[0], p[1]) > R;
      const line = (pts, ok = seen) => { let pen = false; for (const p of pts) { const o = ok(p); if (o) pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = o; } };
      const par = (p, step = 3) => Array.from({ length: 360 / step + 1 }, (_, i) => at(i * step * T, p));
      const mer = (t, p0, p1) => Array.from({ length: 25 }, (_, i) => at(t, p0 + ((p1 - p0) * i) / 24));
      const ink = (c, w, al = 1) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = al; ctx.stroke(); ctx.globalAlpha = 1; };
      // A point on the flared bezel: base on the sphere at the rim, leaning out 60 degrees so its numbers face the reader anywhere.
      const rim = (t, u) => { const p = at(t, RIM), o = rot([Math.cos(RIM) * Math.sin(t), -Math.cos(RIM) * Math.cos(t), -Math.sin(RIM)]); return p.map((q, i) => q + u * (Math.cos(FLARE) * o[i] + (Math.sin(FLARE) * q) / R)); };
      const W = 36, half = (front) => (p) => (front ? p[2] > -3 : p[2] <= 3);
      const band = (a0, a1, ok) => { const n = Math.ceil((a1 - a0) / 3); let r = []; const end = () => { if (r.length > 1) { r.forEach((t, i) => { const p = rim(t, 0); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); r.reverse().forEach((t) => { const p = rim(t, W); ctx.lineTo(p[0], p[1]); }); ctx.closePath(); } r = []; }; for (let i = 0; i <= n; i++) { const t = (a0 + ((a1 - a0) * i) / n) * T; ok(rim(t, 0)) ? r.push(t) : end(); } end(); };
      const needle = th(now), D = dim(now);
      const dy = vy * R; // when the pole drops, the globe rides up so the near half stays in the picture
      ctx.save(); ctx.translate(CX, CY - 0.1 * (dy + Math.sqrt(dy * dy + 900))); ctx.lineJoin = "round";

      const rd = ((needle % 360) + 360) % 360, under = data.depts.find((d) => rd >= d.a - 0.65 && rd < d.b + 0.65);
      const collar = (front) => {
        const ok = half(front), ring = (u) => { ctx.beginPath(); let pen = false; for (let i = 0; i <= 180; i++) { const o = ok(rim(i * 2 * T, 0)), p = rim(i * 2 * T, u); if (o) pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = o; } };
        const cut = (t, u0, u1) => { if (!ok(rim(t, 0))) return; const p = rim(t, u0), q = rim(t, u1); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
        ctx.beginPath(); band(0, 360, ok); ctx.fillStyle = "#FFFFFF"; ctx.fill();
        ctx.beginPath(); band(under.a - 0.65, under.b + 0.65, ok); ctx.fillStyle = INK; ctx.fill();
        ring(0); ink(INK, 1); ring(W); ink(INK, 1.6);
        ctx.beginPath(); for (const d of data.depts) cut((d.a - 0.65) * T, 0, W); ink(INK, 1.1);
        // One tick per ten courses, so the scale says how big a department is.
        ctx.beginPath(); for (const d of data.depts) for (let i = 10; i < d.n; i += 10) cut((d.a + ((d.b - d.a) * i) / d.n) * T, W, W - (i % 50 ? 4 : 7)); ink("#8D999B", 0.8);
        if (front) for (const d of data.depts) {
          const m = (d.a + d.b) / 2, low = m > 90 && m < 270, g = low ? -1 : 1, c = rim(m * T, W * 0.42), up = rim(m * T, W * 0.42 + 1), sd = rim((m + 0.2) * T, W * 0.42), l = R * Math.sin(RIM) * 0.2 * T;
          if (rim(m * T, 0)[2] <= 0 && Math.hypot(c[0], c[1]) < R + 6) continue;
          const wide = (d.b - d.a) * T * R * 0.95, nw = d.k.length * 7, full = d.name && wide > nw + 14 + d.name.length * 6.6; if (wide < 15) continue;
          ctx.save(); ctx.transform((g * (sd[0] - c[0])) / l, (g * (sd[1] - c[1])) / l, -g * (up[0] - c[0]), -g * (up[1] - c[1]), c[0], c[1]); ctx.fillStyle = d === under ? "#FFFFFF" : INK; ctx.textBaseline = "middle";
          const x0 = full ? -(nw + 5 + d.name.length * 6.2) / 2 : 0; ctx.textAlign = full ? "left" : "center"; ctx.font = '700 12.5px "Hanken Grotesk"'; ctx.fillText(d.k, x0, 0);
          if (full) { ctx.font = '400 12.5px "Hanken Grotesk"'; ctx.fillText(d.name, x0 + nw + 5, 0); } ctx.restore();
        }
      };
      ctx.layer?.("Bezel, far side"); collar(false);
      ctx.layer?.("Globe"); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fillStyle = "#FAFBFB"; ctx.fill(); ink(INK, 1.4);

      // Terminator: the light stays put, the fine rulings belong to the globe and thicken where it turns from the light.
      ctx.layer?.("Shade"); const seg = [[], [], [], []], [X, Y, Z] = [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
      for (let i = 0, o = 0; i < 160; i++) {
        const p = 6 + i * 0.9, dark = (p > 71 && p < 82 ? 0.45 * (1 - (p - 71) / 11) : 0) + 0.3 - [0, 0.14, 0.05, 0.2][i % 4]; let kb = -1, x0 = 0, y0 = 0, s0 = -9; // the offsets feather the edge, as an engraver would
        for (let j = 0; j <= 180; j++, o += 3) {
          const a = RULE[o], b = RULE[o + 1], c = RULE[o + 2], z = a * X[2] + b * Y[2] + c * Z[2]; if (z <= 0) { kb = -1; s0 = -9; continue; }
          const x = a * X[0] + b * Y[0] + c * Z[0], y = a * X[1] + b * Y[1] + c * Z[1], sh = dark - x * LIGHT[0] - y * LIGHT[1] - z * LIGHT[2], n = sh <= 0 ? -1 : Math.min(3, Math.floor(sh * 5));
          if (s0 > -9 && (n >= 0 || kb >= 0)) { const f = s0 * sh < 0 ? s0 / (s0 - sh) : -1, ex = x0 + (x - x0) * f, ey = y0 + (y - y0) * f; if (kb < 0) seg[n].push(1, ex, ey, 0, x, y); else if (n < 0) seg[kb].push(0, ex, ey); else { seg[kb].push(0, x, y); if (n !== kb) seg[n].push(1, x, y); } } else if (n >= 0) seg[n].push(1, x, y);
          kb = n; x0 = x; y0 = y; s0 = sh;
        }
      }
      seg.forEach((l, i) => { ctx.beginPath(); for (let q = 0; q < l.length; q += 3) l[q] ? ctx.moveTo(l[q + 1] * R, l[q + 2] * R) : ctx.lineTo(l[q + 1] * R, l[q + 2] * R); ink("#465257", 0.35 + 0.17 * i, 0.5 + 0.1 * i); });

      ctx.layer?.("Graticule"); ctx.beginPath(); for (const d of data.depts) line(mer((d.a - 0.65) * T, 9 * T, 150 * T)); ink("#A9B4B5", 0.8);
      ctx.beginPath(); for (const g of data.rings) if (g.w !== 3) line(par(g.r * PHI)); for (const p of [9, 90, 110, 130]) line(par(p * T)); ink("#A9B4B5", 0.8);
      ctx.beginPath(); line(par(119.83 * PHI)); ctx.setLineDash([2, 4]); ink(INK, 1.2); ctx.setLineDash([]);

      ctx.font = '400 12px "Hanken Grotesk"'; ctx.textAlign = "center"; ctx.textBaseline = "middle"; for (const g of data.rings) { const q = at(-2.1 * T, g.r * PHI); if (q[2] < R * 0.3) continue; ctx.fillStyle = "#FAFBFB"; ctx.fillRect(q[0] - 10, q[1] - 6, 20, 12); ctx.fillStyle = "#465257"; ctx.fillText(String(g.w), q[0], q[1] + 0.5); }
      ctx.layer?.("Bezel"); collar(true);

      // Every other course lies flat on the surface, so only matches stand up.
      ctx.layer?.("Courses"); const dots = [[], [], [], [], []], pins = [];
      cs.forEach((c, i) => { const l = lift(i, now), p = rot(c.g); if (l > 0.02) { pins.push([c, l, p, i]); return; } const z = p[2], h = R; if (z < 0 && Math.hypot(p[0], p[1]) * h < R) return; dots[Math.min(4, Math.max(0, Math.floor(z * 5)))].push([p[0] * h, p[1] * h, Math.max(0.4, z), c.r * (0.72 + 0.4 * Math.max(0, z))]); });
      dots.forEach((b, i) => { ctx.beginPath(); for (const [x, y, z, r] of b) { const o = Math.atan2(y, x); ctx.moveTo(x + r * z * Math.cos(o), y + r * z * Math.sin(o)); ctx.ellipse(x, y, r * z, r, o, 0, 2 * Math.PI); } ctx.fillStyle = INK; ctx.globalAlpha = (0.38 + 0.13 * i) * (1 - 0.68 * D); ctx.fill(); }); ctx.globalAlpha = 1;

      // Matches: ball pins standing out of the surface, with a foot shadow away from the light.
      ctx.layer?.("Matches"); pins.sort((a, b) => a[2][2] - b[2][2]); const vis = [];
      for (const [c, l, p, i] of pins) { const h = R * (1 + H * l), q = p.map((v) => v * h); if (seen(q)) vis.push([q, p.map((v) => v * R), l, 2.4 + 2.6 * l, i]); }
      ctx.beginPath(); for (const [, f, l] of vis) if (f[2] > 0) { ctx.moveTo(f[0], f[1]); ctx.lineTo(f[0] + 22 * l * 0.6, f[1] + 26 * l * 0.6); } ctx.lineCap = "round"; ink("#A9B4B5", 2.2, 0.55); ctx.lineCap = "butt";
      ctx.beginPath(); for (const [q, f] of vis) { ctx.moveTo(f[0], f[1]); ctx.lineTo(q[0], q[1]); } ink(INK, 1.1);
      ctx.beginPath(); for (const [q, , , r, i] of vis) if (i !== ti) { ctx.moveTo(q[0] + r, q[1]); ctx.arc(q[0], q[1], r, 0, 7); } ink(PAPER, 2); ctx.fillStyle = INK; ctx.fill();

      // Needle: a folded blade that follows the globe along one meridian, from the pole to the best match.
      const len = ph(now) * PHI, nt = needle * T, blade = (p0, p1, w, sd, h) => { const o = [], n = 28; for (let i = 0; i <= n; i++) { const p = p0 + ((p1 - p0) * i) / n, m = vec(nt, p), e = [Math.cos(nt), Math.sin(nt), 0], q = rot(m.map((v, j) => v * R * h + e[j] * sd * w * (1 - (0.88 * i) / n))); if (seen(q)) o.push(q); } return o; };
      const face = (p1, w, sd, h, col, al = 1) => { const c = blade(0, p1, w, 0, h), e = blade(0, p1, w, sd, h).reverse(); ctx.beginPath(); line([...c, ...e], () => true); ctx.closePath(); ctx.fillStyle = col; ctx.globalAlpha = al; ctx.fill(); ctx.globalAlpha = 1; };
      const top = 1 + H, tail = -17 * T, gap = 11 / R;
      ctx.layer?.("Needle shadow"); ctx.save(); ctx.translate(13, 16); ctx.beginPath(); line([...blade(tail, 0, 0, 0, 1).slice(0, 1), ...blade(0, len, 9, 1, 1), ...blade(0, len, 9, -1, 1).reverse()], () => true); ctx.closePath(); ctx.fillStyle = "#465257"; ctx.globalAlpha = 0.16; ctx.fill(); ctx.restore();
      ctx.layer?.("Needle"); face(tail, 9, 1, top, INK); face(tail, 9, -1, top, "#465257"); face(len - gap, 9, -1, top, RED); face(len - gap, 9, 1, top, "#B32111");
      const hub = rot([0, 0, R * top]); ctx.beginPath(); ctx.arc(hub[0], hub[1], 5.5, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ink(INK, 1.6);
      ctx.layer?.("Reading"); const hit = vis.find((v) => v[4] === ti); if (hit) { const [q, , l] = hit, r = hit[3]; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ink(PAPER, 2); ctx.fillStyle = INK; ctx.fill(); }
      const mark = (i, u, al) => { if (al < 0.01) return; const q = rot(cs[i].g).map((v) => v * R * (1 + H * lift(i, now))); if (!seen(q)) return; ctx.beginPath(); ctx.arc(q[0], q[1], 34 - 23 * u, 0, 7); ink(RED, 2.2, al); };
      mark(was.i, was.u, was.u * (1 - smooth((now - t0) / 220))); mark(ti, lock(now), lock(now));
      ctx.restore();
    },
  };
}
