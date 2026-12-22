// Magnetic field: every course is a small compass needle lying in the field of the big one.
// The big needle is a bar magnet with its poles at the found course and at the tail. All motion is a sum of
// spring steps, one per search (`steps`), so draw() is a pure function of `now` and a new search never jumps.
export default function create(data) {
  const CX = 1056, CY = 372, K = 1.09, R = data.R * K, TAIL = 78, T = Math.PI / 180, TAU = 2 * Math.PI;
  const wrap = (a) => a - TAU * Math.round(a / TAU), clamp = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const spring = (ms, w, z) => { if (ms <= 0) return 0; const t = ms / 1000, d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t)); };
  const mix = (a, b, u) => "#" + [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * u).toString(16).padStart(2, "0")).join("");
  const PAPER = [245, 247, 246], INK = [16, 23, 26], RED = "#DE2C18";

  const at = (th, r) => [Math.sin(th * T) * r, -Math.cos(th * T) * r];
  const cs = data.courses.map((c) => { const [x, y] = at(c.th, c.rad * K); return { ...c, x, y, len: 8.5 + 3.6 * c.r, slow: 15.5 - 1.5 * c.r }; });
  const by = Object.fromEntries(cs.map((c) => [c.code, c])), N = cs.length;

  // Two equal, opposite point poles. The vector points along the field towards the found course.
  const field = (m, x, y) => { const ax = m.x - x, ay = m.y - y, bx = m.tx - x, by = m.ty - y, a = Math.hypot(ax, ay) ** -3, b = Math.hypot(bx, by) ** -3; return [ax * a - bx * b, ay * a - by * b]; };
  const inside = (x, y) => x > -520 && x < 460 && y > -440 && y < 440;
  function trace(m) {
    const lines = [], n = 36, axis = Math.atan2(m.y - m.ty, m.x - m.tx);
    for (const [px, py, s] of [[m.x, m.y, -1], [m.tx, m.ty, 1]]) for (let i = 0; i < n; i++) {
      const a = axis + ((i + 0.5) / n) * TAU; let x = px + 9 * Math.cos(a), y = py + 9 * Math.sin(a), closed = false; const p = [[x, y]];
      for (let k = 0; k < 400 && inside(x, y); k++) {
        let [u, v] = field(m, x, y), h = (s * 3.5) / Math.hypot(u, v); [u, v] = field(m, x + u * h, y + v * h); h = (s * 7) / Math.hypot(u, v); x += u * h; y += v * h; p.push([x, y]);
        if (Math.hypot(x - (s < 0 ? m.tx : m.x), y - (s < 0 ? m.ty : m.y)) < 10) { closed = true; break; }
      }
      if (s < 0 || !closed) lines.push(p); // closed lines are already drawn from the other pole
    }
    return lines;
  }

  const FRONT = 640; // the wave needs this long to cross the dial (2R)
  const delay = (d) => 60 + FRONT * (d / (2 * R)) ** 0.85;
  const base = { a: new Float64Array(N), m: new Float64Array(N), tone: new Float64Array(N), th: 0, rad: 0 }, goal = { a: new Float64Array(N), m: new Float64Array(N), tone: new Float64Array(N), th: 0, rad: 0 };
  let steps = [];
  function setTarget(code, matches, now) {
    const c = by[code], hit = matches && new Set(matches), [tx, ty] = at(c.th + 180, TAIL), mag = { x: c.x, y: c.y, tx, ty };
    // Finished searches fold into the base; the newest always stays, it owns the ring and the field lines.
    while (steps.length > 1 && now - steps[1].t0 > 4000) { const s = steps.shift(); for (const k of ["a", "m", "tone"]) for (let i = 0; i < N; i++) base[k][i] += s[k][i]; base.th += s.th; base.rad += s.rad; }
    const s = { t0: now, c, mag, lines: trace(mag), late: new Float64Array(N), a: new Float64Array(N), m: new Float64Array(N), tone: new Float64Array(N) };
    const set = (k, i, v) => { s[k][i] = v - goal[k][i]; goal[k][i] = v; };
    cs.forEach((o, i) => {
      const [u, v] = o === c ? [c.x - tx, c.y - ty] : field(mag, o.x, o.y), near = clamp(0.66 + 0.16 * Math.log10(Math.hypot(u, v) * 2e4)), on = hit?.has(o.code);
      s.late[i] = delay(Math.hypot(o.x - c.x, o.y - c.y));
      set("a", i, goal.a[i] + wrap(Math.atan2(v, u) - goal.a[i])); set("m", i, on ? 1 : 0); set("tone", i, on ? 1 : hit ? 0.42 * near : near);
    });
    s.th = wrap((c.th - goal.th) * T) / T; goal.th += s.th; s.rad = c.rad * K - goal.rad; goal.rad = c.rad * K;
    steps.push(s);
  }
  setTarget("34753", null, -1e9);

  // The pointer is a weak second magnet: it drifts after the cursor and pulls nearby needles, torque ~ sin(angle).
  let ptr = { x: 0, y: 0, g: 0, x0: 0, y0: 0, g0: 0, t0: -1e9 };
  const ptrAt = (now) => { const e = Math.exp(-Math.max(0, now - ptr.t0) / 110); return [ptr.x + (ptr.x0 - ptr.x) * e, ptr.y + (ptr.y0 - ptr.y) * e, ptr.g + (ptr.g0 - ptr.g) * e]; };
  function pointer(nx, ny, now) {
    const [x, y, g] = ptrAt(now), off = nx == null, tx = off ? x : nx * 1440 - CX, ty = off ? y : ny * 744 - CY, fresh = g < 0.02;
    ptr = { x: tx, y: ty, g: off ? 0 : 1, x0: fresh ? tx : x, y0: fresh ? ty : y, g0: g, t0: now };
  }

  const LV = 9;
  function draw(ctx, now) {
    const seen = steps.map((s) => now - s.t0), front = seen.map((e) => (e <= 60 ? 0 : 2 * R * ((e - 60) / FRONT) ** (1 / 0.85)));
    ctx.save(); ctx.translate(CX, CY);

    ctx.layer?.("Workload rings");
    // Dotted, so the scale cannot be mistaken for a needle or a field line.
    for (const g of data.rings) { ctx.beginPath(); ctx.arc(0, 0, g.r * K, 0, TAU); ctx.strokeStyle = g.w === 3 ? "#5F6C71" : "#A9B4B5"; ctx.lineWidth = 1; ctx.setLineDash(g.w === 3 ? [3, 3] : [1, 6]); ctx.stroke(); }
    ctx.setLineDash([]);

    // New lines grow out of the found course; the old ones stand until the front reaches them.
    ctx.layer?.("Field lines"); ctx.beginPath();
    steps.forEach((s, i) => { if (steps[i + 1] && front[i + 1] > 1400) return; for (const l of s.lines) { let pen = false; for (const [x, y] of l) {
      const on = Math.hypot(x - s.mag.tx, y - s.mag.ty) > 70 && Math.hypot(x - s.c.x, y - s.c.y) < front[i] && steps.every((q, j) => j <= i || Math.hypot(x - q.c.x, y - q.c.y) > front[j]);
      if (on) pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = on; } } });
    const g = ctx.createLinearGradient(-430, 0, -330, 0); g.addColorStop(0, "rgba(169,180,181,0)"); g.addColorStop(1, "rgba(169,180,181,0.55)"); ctx.strokeStyle = g; ctx.lineWidth = 0.8; ctx.stroke();

    // Read off on the empty strip beside KU.
    ctx.layer?.("Workload scale"); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = '400 12px "Hanken Grotesk"';
    for (const g of data.rings) { const [x, y] = at(-11, g.r * K); ctx.beginPath(); ctx.ellipse(x, y, 12, 8, 0, 0, TAU); ctx.fillStyle = "#F5F7F6"; ctx.fill(); ctx.fillStyle = "#5F6C71"; ctx.fillText(g.w, x, y + 0.5); }
    ctx.textBaseline = "alphabetic";

    ctx.layer?.("Bezel"); ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.strokeStyle = "#10171A"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); for (const d of data.depts) { const [x, y] = at(d.a - 0.65, 1); ctx.moveTo(x * R, y * R); ctx.lineTo(x * (R - 34), y * (R - 34)); } ctx.lineWidth = 1.2; ctx.stroke();
    ctx.textAlign = "center"; ctx.fillStyle = "#10171A"; ctx.font = '700 12px "Hanken Grotesk"';
    for (const d of data.depts) { const m = (d.a + d.b) / 2, low = m > 90 && m < 270; if ((d.b - d.a) * T * R < 16) continue; ctx.save(); ctx.rotate((low ? m - 180 : m) * T); const y = low ? R - 13 : 21 - R, nw = d.k.length * 7, w = nw + 5 + d.name.length * 6.2; if (d.name && (d.b - d.a) * T * (R - 20) > w + 14) { ctx.textAlign = "left"; ctx.fillText(d.k, -w / 2, y); ctx.font = '400 12px "Hanken Grotesk"'; ctx.fillText(d.name, nw + 5 - w / 2, y); } else ctx.fillText(d.k, 0, y); ctx.restore(); }

    // One bucket per shade, pale first; matches last.
    const [px, py, pg] = ptrAt(now), bins = Array.from({ length: LV + 1 }, () => []);
    const ringed = steps.map((s, j) => seen[j] > 120 && !(seen[j + 1] > 40) && s.c); // hidden under its ring
    for (let i = 0; i < N; i++) {
      const c = cs[i]; if (ringed.includes(c)) continue;
      let a = base.a[i], m = base.m[i], tone = base.tone[i], kick = 0;
      steps.forEach((s, j) => { const e = seen[j] - s.late[i]; if (e <= 0) return; const u = smooth(e / 260); a += s.a[i] * spring(e, c.slow, 0.34); m += s.m[i] * u; tone += s.tone[i] * u; kick = Math.max(kick, clamp(e / 70) * Math.exp(-e / 190)); });
      if (pg > 0.01) { const dx = px - c.x, dy = py - c.y; a += (0.95 * pg * Math.sin(Math.atan2(dy, dx) - a)) / (1 + (dx * dx + dy * dy) / 4200); }
      tone = clamp(tone + 0.55 * kick);
      const L = (c.len + m * (14 + 0.3 * c.len)) * (1 + 0.3 * kick) / 2, w = (1.35 + 0.42 * c.r + 4.6 * m) / 2;
      bins[m > 0.5 ? LV : Math.min(LV - 1, Math.floor(tone * LV))].push([c.x, c.y, Math.cos(a), Math.sin(a), L, w]);
    }
    const paint = (list, k) => {
      const u = k === LV ? 1 : (k + 0.5) / LV;
      for (const s of [-1, 1]) { ctx.beginPath(); for (const [x, y, p, q, L, w] of list) { ctx.moveTo(x + s * p * L, y + s * q * L); ctx.lineTo(x - q * w, y + p * w); ctx.lineTo(x + q * w, y - p * w); ctx.closePath(); } ctx.fillStyle = mix(PAPER, INK, s > 0 ? u : u * (k === LV ? 0.85 : 0.42)); ctx.fill(); }
    };
    ctx.layer?.("Courses"); for (let k = 0; k < LV; k++) if (bins[k].length) paint(bins[k], k);
    // Paper halo, under the magnet so it never cuts the red.
    if (bins[LV].length) { ctx.beginPath(); for (const [x, y, p, q, L] of bins[LV]) { ctx.moveTo(x - p * L, y - q * L); ctx.lineTo(x + p * L, y + q * L); } ctx.strokeStyle = "#F5F7F6"; ctx.lineWidth = 6; ctx.stroke(); }

    // The magnet: heavy, so it starts after the wave and arrives last.
    let th = base.th, rad = base.rad; steps.forEach((s, j) => { th += s.th * spring(seen[j] - 80, 8, 0.7); rad += s.rad * spring(seen[j] - 80, 10, 1 - 1e-9); });
    ctx.layer?.("Needle"); ctx.save(); ctx.rotate(th * T);
    for (const [y, c] of [[10 - rad, RED], [TAIL, "#10171A"]]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); }
    ctx.restore(); ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fillStyle = "#F5F7F6"; ctx.fill(); ctx.strokeStyle = "#10171A"; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.layer?.("Matches"); if (bins[LV].length) paint(bins[LV], LV);
    ctx.layer?.("Target");
    steps.forEach((s, j) => { const e = seen[j], out = steps[j + 1] ? 1 - smooth(seen[j + 1] / 200) : 1, k = smooth(e / 120) * out; if (k < 0.01) return; const r = 10 + 23 * (1 - spring(e, 13, 0.8));
      ctx.save(); ctx.globalAlpha = k; ctx.translate(s.c.x, s.c.y); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = "#F5F7F6"; ctx.fill(); ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, TAU); ctx.fillStyle = "#10171A"; ctx.fill(); ctx.restore(); });
    ctx.restore();
  }
  return { setTarget, draw, pointer };
}
