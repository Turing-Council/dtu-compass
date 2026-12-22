// Astrolabe: the catalogue is engraved on turning plates; the red rule stays put and each search turns the answer under it.
// Every motion is a sum of closed-form steps, one per search, so an interrupted turn keeps both its position and its speed.
export default function create(data) {
  const CX = 1146, CY = 321, K = 1.22, T = Math.PI / 180, INK = "#10171A", RED = "#DE2C18", PAPER = "#F5F7F6", LIT = "#FCFDFC";
  const PLATE = 346, GRADE = 386, DEPT = 490, RIM = 498, HUB = 57, LENS = 30, ZOOM = 1.8, ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ", WIN = [-DEPT + 14, -28, 124, 56];
  const by = Object.fromEntries(data.courses.map((c) => [c.code, c]));
  const rw = (w) => K * (58 + ((w - 2.3) / 2.4) * 212), short = (d) => ((d % 360) + 540) % 360 - 180;
  const ga = (g) => 315 + (g / 12) * 270; // average grade 0 to 12 on the hub dial
  const clamp = (u) => Math.min(1, Math.max(0, u)), ease = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  // Spring step from rest: w = stiffness in rad/s, z = damping ratio (.82 overshoots about 1%).
  const spring = (ms, w, z = 0.82) => { if (ms <= 0) return 0; const t = ms / 1000, d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t)); };
  const pts = data.courses.map((c) => ({ c, x: Math.sin(c.th * T) * c.rad * K, y: -Math.cos(c.th * T) * c.rad * K, a0: 0.8, a1: 0.8, m0: 0, m1: 0 }));

  let target = by["34753"], base = { a: 270 - target.th, r: target.rad * K, w: target.w, g: ga(target.avg), n: [...target.code].map((x) => ABC.indexOf(x)) }, moves = [], t0 = -1e9;
  const lit = data.depts.map((d) => ({ d, k: d.k, a0: +(d.k === target.k), a1: +(d.k === target.k) })), hand = { a0: 1, a1: 1 }, lv = (p, f) => p.a0 + (p.a1 - p.a0) * f; // fades: from, to
  let par = { x0: 0, y0: 0, x1: 0, y1: 0, t: -1e9 };
  const mix = (now) => ease((now - t0) / 320);

  // The department ring advances one department per click; wide departments get a little longer.
  function clicks(from, to) {
    const dir = Math.sign(to - from), stops = data.depts.flatMap((d) => { const m = (d.a + d.b) / 2, f = (270 - m - from) * dir, s = ((f % 360) + 360) % 360; return s > 4 && s < Math.abs(to - from) - 4 ? [s * dir] : []; }).sort((a, b) => Math.abs(a) - Math.abs(b));
    stops.push(to - from); let p = 0; const seg = stops.map((s) => { const d = s - p, o = { d, k: Math.sqrt(Math.abs(d)) }; p = s; return o; }), sum = seg.reduce((s, o) => s + o.k, 0) || 1, span = Math.min(640, 200 + seg.length * 70);
    let t = 0; for (const o of seg) { o.t = t; o.len = (o.k / sum) * span; t += o.len; } return seg;
  }
  const back = (u) => { u = clamp(u / 0.72); return 1 - (1 - u) ** 3 * (1 - 1.6 * u); }; // fast tooth, slight recoil, then a dwell

  function state(now) {
    const s = { dept: base.a, grade: base.a, plate: base.a, r: base.r, w: base.w, g: base.g, kick: 0, n: base.n.slice() };
    for (const m of moves) {
      const t = now - m.t; if (t <= 0) continue;
      for (const o of m.seg) s.dept += o.d * back((t - o.t) / o.len);
      s.grade += m.a * spring(t - 110, 10); s.plate += m.a * spring(t - 230, 9.5);
      const run = spring(t - 450, 17, 0.78); s.r += m.r * run; s.w += m.w * run; s.g += m.g * spring(t - 550, 15, 0.7);
      const k = Math.max(0, t - 230) / 1000; s.kick += clamp(Math.abs(m.a) / 60) * Math.sign(m.a) * 2.8 * Math.exp(-6 * k) * Math.sin(6.5 * k) * 2; // the turning plate drags the rule along
      m.n.forEach((d, i) => (s.n[i] += d * spring(t - 150 - i * 40, 16, 0.8)));
    }
    return s;
  }

  function setTarget(code, matches, now) {
    const c = by[code], f = mix(now), hit = matches && new Set(matches);
    moves = moves.filter((m) => { if (now - m.t < 5000) return true; base.a += m.a; base.r += m.r; base.w += m.w; base.g += m.g; m.n.forEach((d, i) => (base.n[i] += d)); return false; });
    const end = { a: base.a, n: base.n.slice() }; for (const m of moves) { end.a += m.a; m.n.forEach((d, i) => (end.n[i] += d)); }
    const a = short(target.th - c.th), g = c.avg == null || target.avg == null ? 0 : ga(c.avg) - ga(target.avg);
    if (target.avg == null && c.avg != null) base.g = ga(c.avg) - moves.reduce((s, m) => s + m.g, 0); // hand was hidden, so it may be reset
    moves.push({ t: now, a, g, r: (c.rad - target.rad) * K, w: c.w - target.w, seg: clicks(end.a, end.a + a), n: [...c.code].map((x, i) => { const L = ABC.length, d = (((ABC.indexOf(x) - end.n[i]) % L) + L) % L; return d > L / 2 ? d - L : d; }) });
    for (const p of pts) { p.a0 += (p.a1 - p.a0) * f; p.m0 += (p.m1 - p.m0) * f; const on = hit?.has(p.c.code); p.a1 = !hit ? 0.8 : on ? 1 : 0.2; p.m1 = on ? 1 : 0; }
    for (const p of [...lit, hand]) p.a0 = lv(p, f);
    target = c; t0 = now; for (const p of lit) p.a1 = +(p.k === c.k); hand.a1 = +(c.avg != null);
  }

  function draw(ctx, now) {
    const s = state(now), f = mix(now), pe = 1 - Math.exp(-Math.max(0, now - par.t) / 140), px = par.x0 + (par.x1 - par.x0) * pe, py = par.y0 + (par.y1 - par.y0) * pe;
    const disc = (r, x = 0, y = 0) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); }, fill = (c) => { ctx.fillStyle = c; ctx.fill(); }, line = (c, w = 1) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); };
    const text = (t, x, y, font, c = INK, al = "center") => { ctx.font = font; ctx.textAlign = al; ctx.fillStyle = c; ctx.fillText(t, x, y); };
    const at = (h, fn) => { ctx.save(); ctx.translate(CX + px * h, CY + py * h); fn(); ctx.restore(); }; // h = height of the plate
    const spin = (deg, fn) => { ctx.save(); ctx.rotate(deg * T); fn(); ctx.restore(); };
    // A lower plate seen through the hole above it: the hole's edge throws a flat shade on the upper left.
    const well = (r, c, shade, o) => { disc(r); fill(shade); disc(r - o, o * 0.55, o * 0.83); fill(c); };
    const spokes = (r0, r1) => { ctx.beginPath(); for (const d of data.depts) { const a = (d.a - 0.65) * T, x = Math.sin(a), y = -Math.cos(a); ctx.moveTo(x * r0, y * r0); ctx.lineTo(x * r1, y * r1); } };

    ctx.layer?.("Case"); at(0, () => { disc(RIM, 3, 5); fill("#D5DCDB"); disc(RIM); fill(LIT); line(INK, 1.5); disc(DEPT); line(INK, 0.75); });

    ctx.layer?.("Department ring"); at(0.6, () => {
      disc(DEPT - 1); fill("#E9EEED");
      spin(s.dept, () => {
        for (const p of lit) { const al = lv(p, f), d = p.d; if (al <= 0) continue; const a = (d.a - 90.65) * T, b = (d.b - 89.35) * T; ctx.globalAlpha = al; ctx.beginPath(); ctx.arc(0, 0, DEPT - 1, a, b); ctx.lineTo(0, 0); ctx.closePath(); fill(LIT); }
        ctx.globalAlpha = 1; spokes(GRADE, DEPT - 1); line(INK, 1);
        ctx.textBaseline = "middle";
        for (const d of data.depts) for (let n = Math.ceil((d.b - d.a) / 30), i = 0; i < n; i++) { ctx.save(); const q = d.a + ((i + 0.5) / n) * (d.b - d.a) + 90, u = Math.cos((q + s.dept) * T) < 0 ? 1 : -1, al = u > 0 ? "right" : "left"; ctx.rotate((q + (u > 0 ? 180 : 0)) * T); text(d.k, u * (DEPT - 12), 0.5, '700 13px "Hanken Grotesk"', INK, al); text(d.name.replace("Engineering", "Eng"), u * (DEPT - 32), 0.5, '400 12px "Hanken Grotesk"', "#465257", al); ctx.restore(); }
      });
    });

    ctx.layer?.("Grade ring"); at(0.3, () => {
      disc(GRADE + 3); line("#A9B4B5", 0.75); well(GRADE, "#F1F4F3", "#B9C3C2", 4); disc(GRADE); line(INK, 1);
      spin(s.grade, () => {
        for (const on of [0, 1]) { ctx.beginPath(); let any = 0; for (const { c, m1, x, y } of pts) { if (c.avg == null || m1 !== on) continue; any = 1; const r = c.rad * K, a = (PLATE + 3) / r, b = (PLATE + 3 + (c.avg / 12) * 34) / r; ctx.moveTo(x * a, y * a); ctx.lineTo(x * b, y * b); } if (any) { ctx.globalAlpha = on ? f : 1; line(on ? INK : "#B4BEBF", on ? 2.2 : 0.8); } }
        ctx.globalAlpha = 1;
      });
      disc(PLATE + 3 + (7 / 12) * 34); line("#F1F4F3", 1.2); // grade 7 cut through the bars
    });

    ctx.layer?.("Course plate"); at(0, () => {
      well(PLATE, LIT, "#B9C3C2", 6); disc(PLATE); line(INK, 1);
      for (const g of data.rings) { disc(g.r * K); ctx.setLineDash(g.w === 3 ? [2, 4] : []); line(g.w === 3 ? "#5F6C71" : "#D5DCDB"); } ctx.setLineDash([]);
      spin(s.plate, () => { spokes(HUB + 10, PLATE); line("#E6EBEA"); dots(ctx, f); });
    });

    ctx.layer?.("Rule"); at(1.6, () => spin(s.kick, () => {
      const x0 = -372, bar = (y, h, o, c) => { ctx.beginPath(); ctx.rect(x0 + o, y + o * 1.4, -x0, h); fill(c); };
      ctx.globalAlpha = 0.5; bar(-15, 4, 5, "#A9B4B5"); bar(13, 19, 5, "#A9B4B5"); ctx.globalAlpha = 1;
      bar(-15, 4, 0, LIT); line(INK, 1); bar(13, 19, 0, LIT); line(INK, 1);
      ctx.beginPath(); for (let i = 23; i <= 47; i++) { const x = -rw(i / 10); ctx.moveTo(x, 13); ctx.lineTo(x, i % 5 ? 16.5 : 19); } line(INK, 1);
      ctx.textBaseline = "alphabetic"; for (const g of data.rings) if (Math.abs(g.r * K - 13 - s.r) > LENS + 16) text(g.w.toFixed(1), -g.r * K + 3, 28.5, '400 12px "Hanken Grotesk"', "#465257", "left");
    }));

    ctx.layer?.("Needle"); at(1.6, () => spin(s.kick, () => { ctx.beginPath(); ctx.moveTo(-372, -1.25); ctx.lineTo(-372, 1.25); ctx.lineTo(0, 6.5); ctx.lineTo(0, -6.5); ctx.closePath(); fill(RED); }));

    ctx.layer?.("Slider"); at(1.6, () => spin(s.kick, () => {
      ctx.translate(-s.r, 0); ctx.globalAlpha = 0.5; disc(LENS + 3, 4, 6); fill("#A9B4B5"); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.rect(-23, -LENS - 25, 46, 30); fill(LIT); line(INK, 1.25);
      disc(LENS + 3); fill(LIT); line(INK, 1.25);
      ctx.textBaseline = "alphabetic"; text((s.w + 1e-6).toFixed(1), 0, -LENS - 8, '600 18px "Familjen Grotesk"', RED);
    }));
    ctx.layer?.("Lens view"); at(1.6, () => spin(s.kick, () => {
      ctx.translate(-s.r, 0); ctx.save(); disc(LENS); ctx.clip(); ctx.scale(ZOOM, ZOOM); ctx.translate(s.r, 0);
      for (const g of data.rings) { disc(g.r * K); line("#D5DCDB", 0.4); }
      ctx.rotate((s.plate - s.kick) * T); const a = (270 + s.kick - s.plate) * T, x = Math.sin(a) * s.r, y = -Math.cos(a) * s.r; dots(ctx, f, (p) => Math.hypot(p.x - x, p.y - y) < LENS / ZOOM + 6, 0.62);
      ctx.restore(); disc(LENS); line(INK, 2.5);
      disc(13); line(RED, 2); ctx.beginPath(); for (const q of [-1, 1]) { ctx.moveTo(q * 13, 0); ctx.lineTo(q * LENS, 0); } line(RED, 1.5);
    }));

    ctx.layer?.("Hub dial"); at(2, () => {
      ctx.globalAlpha = 0.5; disc(HUB, 4, 6); fill("#A9B4B5"); ctx.globalAlpha = 1; disc(HUB); fill(LIT); line(INK, 1.5); disc(HUB - 2.5); line("#A9B4B5", 0.75);
      ctx.beginPath(); for (let g = 0; g <= 12; g++) { const a = ga(g) * T, x = Math.sin(a), y = -Math.cos(a), r = [0, 2, 4, 7, 10, 12].includes(g) ? 47 : 50; ctx.moveTo(x * 53, y * 53); ctx.lineTo(x * r, y * r); } line(INK, 1);
      ctx.textBaseline = "middle"; for (const g of [0, 2, 4, 7, 10, 12]) { const a = ga(g) * T; text(g, Math.sin(a) * 38, -Math.cos(a) * 38 + 0.5, '400 12px "Hanken Grotesk"', "#465257"); }
      text("grade", -34, 0.5, '400 12px "Hanken Grotesk"', "#465257");
    });
    ctx.layer?.("Grade hand"); at(2, () => { ctx.globalAlpha = lv(hand, f); spin(s.g, () => { ctx.beginPath(); ctx.moveTo(0, -49); ctx.lineTo(2.6, 0); ctx.lineTo(1.6, 13); ctx.lineTo(-1.6, 13); ctx.lineTo(-2.6, 0); ctx.closePath(); fill(INK); }); ctx.globalAlpha = 1; disc(5); fill(LIT); line(INK, 1.5); });

    ctx.layer?.("Code window"); at(1.8, () => {
      const [x, y, w, h] = WIN; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.rect(x + 4, y + 6, w, h); fill("#A9B4B5"); ctx.globalAlpha = 1; ctx.beginPath(); ctx.rect(x, y - 22, w, 24); fill(LIT); line(INK, 1.25); ctx.beginPath(); ctx.rect(x, y, w, h); fill(LIT);
      ctx.textBaseline = "alphabetic"; for (const p of lit) { const al = 2 * lv(p, f) - 1; if (al <= 0) continue; ctx.globalAlpha = al; text(p.d.name || p.k, x + w / 2, y - 6.5, '700 12px "Hanken Grotesk"'); } ctx.globalAlpha = 1;
    });
    ctx.layer?.("Code numerals"); at(1.8, () => {
      const [x, y, w, h] = WIN; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.textBaseline = "alphabetic";
      s.n.forEach((v, i) => { for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 2; j++) { const a = (j - v) * 62 * T; if (Math.abs(a) > 1.35) continue; ctx.save(); ctx.translate(x + w / 2 + (i - 2) * 22.5, Math.sin(a) * 38); ctx.scale(1, Math.cos(a)); text(ABC[((j % 36) + 36) % 36], 0, 13.5, '600 40px "Familjen Grotesk"'); ctx.restore(); } });
      ctx.restore();
      const g = ctx.createLinearGradient(0, y, 0, -y); g.addColorStop(0, "rgba(70,82,87,.34)"); g.addColorStop(0.3, "rgba(70,82,87,0)"); g.addColorStop(0.7, "rgba(70,82,87,0)"); g.addColorStop(1, "rgba(70,82,87,.24)");
      ctx.beginPath(); ctx.rect(x, y, w, h); fill(g); line(INK, 2);
    });
  }

  // Dots share few paths: one per shade step, match state and pair of start and end values.
  function dots(ctx, f, near, size = 1) {
    const b = new Map(); for (const p of pts) { if (near && !near(p)) continue; const k = (p.a0 + (p.a1 - p.a0) * f).toFixed(2); b.get(k)?.push(p) ?? b.set(k, [p]); }
    ctx.fillStyle = INK; for (const [k, l] of [...b].sort((x, y) => x[0] - y[0])) { ctx.globalAlpha = +k; ctx.beginPath(); for (const p of l) { const m = p.m0 + (p.m1 - p.m0) * f, r = (p.c.r + (Math.max(4.8, p.c.r * 1.3) - p.c.r) * m) * size; ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 2 * Math.PI); } ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  return { setTarget, draw, pointer(nx, ny, now) { const e = 1 - Math.exp(-Math.max(0, now - par.t) / 140); par = { x0: par.x0 + (par.x1 - par.x0) * e, y0: par.y0 + (par.y1 - par.y0) * e, x1: nx == null ? 0 : (0.5 - nx) * 6, y1: nx == null ? 0 : (0.5 - ny) * 6, t: now }; } };
}
