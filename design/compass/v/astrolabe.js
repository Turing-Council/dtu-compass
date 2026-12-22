// Astrolabe: the catalogue is engraved on turning plates under a red rule with a sliding lens.
// A search turns the plates and brings the answer under the rule; the cursor swings the rule by hand over plates that stay still;
// the scroll drives the plates like geared wheels: the course plate carries the found course round with the rule clamped to it.
import { follow, near } from "./motion.js";
export default function create(data, box = { w: 1440, h: 744, phone: false }) {
  const T = Math.PI / 180, INK = "#10171A", RED = "#DE2C18", LIT = "#FCFDFC", DARK = "#465257", SHADE = "#A9B4B5", ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const phone = box.phone, HOME = phone ? 180 : 270; // where the rule rests: 6 o'clock on the phone, 9 o'clock on the desktop
  const RIM = phone ? 245 : 498, DEPT = phone ? 241 : 490, GRADE = phone ? 209 : 386, PLATE = phone ? 189 : 346, LENS = phone ? 25 : 30, ZOOM = 1.8, DOT = phone ? 0.8 : 1;
  const WIN = phone ? { x: -54, y: 187, w: 108, h: 34, size: 28, step: 16, name: 34, tab: 17 } : { x: -476, y: -28, w: 124, h: 56, size: 40, step: 22.5, name: -22, tab: 24 };
  const by = Object.fromEntries(data.courses.map((c) => [c.code, c])), mid = Object.fromEntries(data.depts.map((d) => [d.k, (d.a + d.b) / 2]));
  const pts = data.courses.map((c) => ({ c, x: 0, y: 0, a0: 0.8, a1: 0.8, m0: 0, m1: 0 }));
  // The phone has room for one broad bar per 3 degrees: the mean grade of the courses there.
  const means = phone ? Array.from({ length: 120 }, (_, i) => { const l = data.courses.filter((c) => c.avg != null && Math.floor(c.th / 3) === i); return { m1: 0, c: { th: i * 3 + 1.5, avg: l.length ? l.reduce((s, c) => s + c.avg, 0) / l.length : null } }; }) : [];
  const clamp = (u, a = 0, b = 1) => Math.min(b, Math.max(a, u)), ease = (u) => { u = clamp(u); return u * u * (3 - 2 * u); }, polar = (a, r) => [Math.sin(a * T) * r, -Math.cos(a * T) * r];

  // Layout. On the phone the lower rim keeps its place above the title and the scale starts where it can still be seen.
  let CX, CY, R0, R1, HUB, NUM, DIAL, seen; // R0 leaves room for the blade between the hub and the lens, even at the lightest course
  const rr = (rad) => R0 + ((rad - 58) / 212) * (R1 - R0); // radius in the data -> radius on the plate
  function layout() {
    if (seen === box.h) return; seen = box.h;
    if (phone) { CX = box.w / 2; CY = box.h - 10 - RIM; R0 = Math.max(84, 0.36 * box.h - CY); R1 = 172; HUB = R0 - 42; NUM = HUB - 17; DIAL = Math.min(105, Math.acos(clamp((9 - CY) / NUM, -1)) / T); }
    else { CX = 1146; CY = 321; R0 = 104; R1 = 329.4; HUB = 46; NUM = 28; }
    for (const p of pts) [p.x, p.y] = polar(p.c.th, rr(p.c.rad));
  }
  const ga = (g) => (phone ? 180 + DIAL * (1 - g / 6) : 315 + (g / 12) * 270); // grade 0 to 12 on the hub dial

  let target = by["34753"], base = HOME - target.th, p = 0, quick = null, free = null, clamped = false, t0 = -1e9, soon = [];
  const plate = follow(9.5, 0.82, base), grade = follow(10, 0.82, base), dept = follow(30, 0.7, base), lens = follow(23, 0.8, target.rad), hand = follow(15, 0.7, target.avg), shown = follow(14, 1, 1);
  const code = [...target.code].map((x) => follow(20, 0.85, ABC.indexOf(x))), lit = data.depts.map((d) => ({ d, f: follow(24, 1, +(d.k === target.k)) })), marks = new Map([[target, follow(18, 1, 1)]]);
  const px = follow(9, 0.8), py = follow(9, 0.8), held = follow(12, 0.8); // plate parallax, and how firmly the rule is held

  // The rule is fixed to the case (waiting for a search to bring its answer), or glued to the plate while it points at a course there.
  let rule = follow(26, 0.9, HOME), glued = false;
  const angle = (now) => rule.at(now) + (glued ? plate.at(now) : 0);
  function aim(a, glue, now, kick = 0) {
    if (glue !== glued) { const s = glue ? -1 : 1, x = rule.at(now) + s * plate.at(now); kick += rule.v(now) + s * plate.v(now); rule = follow(26, 0.9, x); glued = glue; }
    rule.to(near(a, rule.at(now)), now, kick);
  }

  // Goals of the scroll: the plate lifts the found course and the rule, the grade ring turns the other way, the department ring follows in clicks.
  const turn = () => (phone ? 70 : 100) * p, plateGoal = () => base + turn(), gradeGoal = () => base - 2.3 * turn(), deptGoal = (now) => near(base + Math.round(turn() / 10) * 10, dept.at(now));
  const nearest = (x, y, a, max) => { const c = Math.cos(a * T), s = Math.sin(a * T), u = x * c + y * s, v = y * c - x * s; let best = null, d = max * max; for (const q of pts) { if (q.off) continue; const e = (q.x - u) ** 2 + (q.y - v) ** 2; if (e < d) { d = e; best = q; } } return best?.c; };
  const run = (now) => { while (soon[0]?.t <= now) { const s = soon.shift(); s.go(s.t); } }; // the later stages of a search

  function steer(now, kick) {
    if (quick) aim(quick.th, true, now); else if (free) aim(free.a, false, now); else if (clamped) aim(target.th, true, now); else aim(HOME + turn(), false, now, kick);
    held.to(quick || free ? 1 : 0, now);
  }
  const readLens = (now) => lens.to(!quick && free ? free.rad : (quick ?? target).rad, now), readHand = (now) => { const { avg } = quick ?? target; if (avg != null) hand.to(avg, now); shown.to(+(avg != null), now); };
  const readCode = (now, i) => { const v = ABC.indexOf((quick ?? target).code[i]), a = code[i].at(now); code[i].to(v + 36 * Math.round((a - v) / 36), now); };
  function mark(now) {
    const c = quick ?? target; for (const l of lit) l.f.to(+(l.d.k === c.k), now);
    for (const [m, f] of marks) if (!f.goal && f.at(now) < 0.01) marks.delete(m);
    for (const m of [c, target]) if (!marks.has(m)) marks.set(m, follow(18));
    for (const [m, f] of marks) f.to(+(m === c || m === target), now);
  }
  const read = (now) => { mark(now); readLens(now); readHand(now); code.forEach((_, i) => readCode(now, i)); };

  function setTarget(to, matches, now) {
    run(now); layout();
    const c = by[to], f = ease((now - t0) / 320), hits = matches && new Set(matches), was = base;
    base = near(HOME - c.th, base); target = c; t0 = now; free = null; clamped = false; if (quick !== c) quick = null; // a clicked course keeps the rule and rides home with it
    for (const q of pts) { q.a0 += (q.a1 - q.a0) * f; q.m0 += (q.m1 - q.m0) * f; const on = hits?.has(q.c.code); q.a1 = !hits ? 0.8 : on ? 1 : 0.2; q.m1 = on ? 1 : 0; q.off = phone && !on && q.c.students < 40; }
    mark(now); steer(now); soon = [];
    const at = (ms, go) => soon.push({ t: now + ms, go });
    // The department ring advances one department per click.
    const from = dept.at(now), end = deptGoal(now), dir = Math.sign(end - from), len = Math.abs(end - from);
    const stops = data.depts.map((d) => ((((HOME - mid[d.k] - from) * dir) % 360) + 360) % 360).filter((s) => s > 4 && s < len - 4).sort((a, b) => a - b), gap = Math.min(80, 560 / (stops.length + 1));
    [...stops, len].forEach((s, i) => at(i * gap, (t) => dept.to(from + dir * s, t)));
    at(110, (t) => grade.to(gradeGoal(), t)); at(230, (t) => { plate.to(plateGoal(), t); if (!quick && !free) steer(t, clamp((base - was) / 60, -1, 1) * 150); }); // the turning plate knocks the rule
    code.forEach((_, i) => at(150 + i * 40, (t) => readCode(t, i))); at(450, readLens); at(550, readHand); soon.sort((a, b) => a.t - b.t);
  }

  function scroll(to, now) {
    run(now); layout(); to = clamp(to); if (to === p) return; p = to; clamped = true; soon = [];
    plate.to(plateGoal(), now); grade.to(gradeGoal(), now); dept.to(deptGoal(now), now); steer(now); read(now);
  }

  function spot(to, now) { run(now); layout(); const c = by[to], [x, y] = polar(c.th + plate.at(now), rr(c.rad)); return { x: CX + x, y: CY + y }; } // where a course is drawn now

  function pointer(nx, ny, now) {
    run(now); layout(); free = null; let hit;
    if (nx != null) {
      const x = nx * box.w - CX, y = ny * box.h - CY, r = Math.hypot(x, y);
      if (r <= RIM) {
        px.to((-x / RIM) * 8, now); py.to((-y / RIM) * 8, now);
        free = r < HUB ? { a: angle(now), rad: lens.goal } : { a: Math.atan2(x, -y) / T, rad: clamp(58 + ((r - R0) / (R1 - R0)) * 212, 58, 270) };
        if (r > HUB) hit = nearest(x, y, plate.at(now), 44);
      }
    }
    if (!free) { px.to(0, now); py.to(0, now); }
    if (!quick) { steer(now); readLens(now); }
    return hit ? { code: hit.code, ...spot(hit.code, now) } : null;
  }
  function point(to, now) { run(now); const c = by[to] ?? null; if (c === quick) return; quick = c; steer(now); read(now); }

  function draw(ctx, now) {
    run(now); layout();
    const f = ease((now - t0) / 320), a = angle(now), pa = plate.at(now), da = dept.at(now), rad = lens.at(now), r = rr(rad), qx = px.at(now), qy = py.at(now), h = held.at(now), LR = LENS + (phone ? 9 : 5) * h, [lx, ly] = polar(a, r);
    const u = Math.abs(Math.cos(a * T)), w = 23 - 8 * u, d = 25 + 9 * u; // the workload tab: its text stays upright, so the tab grows deeper as the rule stands up
    const disc = (r, x = 0, y = 0) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); }, rect = (x, y, w, h) => { ctx.beginPath(); ctx.rect(x, y, w, h); }, fill = (c) => { ctx.fillStyle = c; ctx.fill(); }, line = (c, w = 1) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); };
    const text = (t, x, y, font, c = INK, al = "center") => { ctx.font = font; ctx.textAlign = al; ctx.fillStyle = c; ctx.fillText(t, x, y); };
    const at = (k, fn, x = 0, y = 0) => { ctx.save(); ctx.translate(CX + qx * k + x, CY + qy * k + y); fn(); ctx.restore(); }; // k = height above the course plate
    const spin = (deg, fn) => { ctx.save(); ctx.rotate(deg * T); fn(); ctx.restore(); }, along = (fn) => spin(a - 270, fn); // along the rule: outwards is -x
    const upright = (t, x, y, font, c) => { ctx.save(); ctx.translate(x, y); ctx.rotate((270 - a) * T); text(t, 0, 0.5, font, c); ctx.restore(); };
    const cast = (fn) => { ctx.globalAlpha = 0.5; fn(); fill(SHADE); ctx.globalAlpha = 1; };
    // A lower plate seen through the hole above it: the hole's edge throws a flat shade, and moves over the plate with the cursor.
    const well = (r, c, shade, o, k) => { disc(r); fill(shade); ctx.save(); disc(r); ctx.clip(); disc(r - o * 0.4, o * 0.55 - qx * k, o * 0.83 - qy * k); fill(c); ctx.restore(); };
    const spokes = (r0, r1) => { ctx.beginPath(); for (const d of data.depts) { const [x, y] = polar(d.a - 0.65, 1); ctx.moveTo(x * r0, y * r0); ctx.lineTo(x * r1, y * r1); } };

    const x0 = phone ? -196 : -347; // outer end of the rule

    ctx.layer?.("Case"); at(1, () => { disc(RIM, 3, phone ? 3 : 5); fill("#D5DCDB"); disc(RIM); fill(LIT); line(INK, 1.5); disc(DEPT); line(INK, 0.75); });

    ctx.layer?.("Department ring"); at(1, () => {
      disc(DEPT - 1); fill("#E9EEED");
      spin(da, () => {
        for (const l of lit) { const al = clamp(l.f.at(now)), d = l.d; if (al < 0.01) continue; ctx.globalAlpha = al; ctx.beginPath(); ctx.arc(0, 0, DEPT - 1, (d.a - 90.65) * T, (d.b - 89.35) * T); ctx.lineTo(0, 0); ctx.closePath(); fill(LIT); }
        ctx.globalAlpha = 1; spokes(GRADE, DEPT - 1); line(INK, 1);
      });
      ctx.textBaseline = "middle";
      if (phone) for (const d of data.depts) { const [x, y] = polar(mid[d.k] + da, (DEPT + GRADE) / 2), e = Math.min(CX + x, box.w - CX - x, CY + y, y > 0 ? Math.abs(x) - 50 : 99), al = clamp((e - 14) / 8); if (al && d.b - d.a > 5) { ctx.globalAlpha = al; text(d.k, x, y + 0.5, '700 14px "Hanken Grotesk", sans-serif'); } }
      else spin(da, () => { for (const d of data.depts) for (let n = Math.ceil((d.b - d.a) / 30), i = 0; i < n; i++) { ctx.save(); const q = d.a + ((i + 0.5) / n) * (d.b - d.a) + 90, u = Math.cos((q + da) * T) < 0 ? 1 : -1, al = u > 0 ? "right" : "left"; ctx.rotate((q + (u > 0 ? 180 : 0)) * T); text(d.k, u * (DEPT - 12), 0.5, '700 13px "Hanken Grotesk", sans-serif', INK, al); text(d.name.replace("Engineering", "Eng"), u * (DEPT - 32), 0.5, '400 12px "Hanken Grotesk", sans-serif', DARK, al); ctx.restore(); } });
      ctx.globalAlpha = 1;
    });

    const ga0 = grade.at(now), behind = (th) => { const [x, y] = polar(th + ga0, PLATE); return phone ? y > 0 && Math.abs(x) < 62 : x < 0 && y > -56 && y < 38; }; // bars behind the code window would stick out as crumbs
    ctx.layer?.("Grade ring"); at(0.5, () => {
      const bar = GRADE - PLATE - 6; disc(GRADE + 3); line(SHADE, 0.75); well(GRADE, "#F1F4F3", "#B9C3C2", 4, -0.5); disc(GRADE); line(INK, 1);
      spin(ga0, () => {
        for (const on of [0, 1]) { ctx.beginPath(); let any = 0; for (const { c, m1 } of phone && !on ? means : pts) { if (c.avg == null || m1 !== on || behind(c.th)) continue; any = 1; const [x, y] = polar(c.th, 1), a = PLATE + 3, b = a + (c.avg / 12) * bar; ctx.moveTo(x * a, y * a); ctx.lineTo(x * b, y * b); } if (any) { ctx.globalAlpha = on ? f : 1; line(on ? INK : "#B4BEBF", on ? 2.2 : phone ? 3 : 0.8); } }
        ctx.globalAlpha = 1;
      });
      if (!phone) { disc(PLATE + 3 + (7 / 12) * bar); line("#F1F4F3", 1.2); } // grade 7 cut through the bars
      well(PLATE, LIT, "#B9C3C2", 6, 0.5); disc(PLATE); line(INK, 1);
    });

    ctx.layer?.("Course plate"); at(0, () => {
      for (const g of data.rings) { if (phone && g.w % 1) continue; disc(rr(g.r)); ctx.setLineDash(g.w === 3 ? [2, 4] : []); line(g.w === 3 ? "#5F6C71" : "#D5DCDB"); } ctx.setLineDash([]);
      spin(pa, () => { spokes(HUB + 10, PLATE - 6); line("#E6EBEA"); dots(); });
    });

    const bars = () => { ctx.beginPath(); ctx.rect(x0, -15, -x0, 4); ctx.rect(x0, 13, -x0, 19); ctx.rect(x0 - 5, -15, 7, 47); };
    ctx.layer?.("Rule"); at(0, () => along(() => cast(bars)), 5, 7); at(0, () => along(() => {
      bars(); fill(LIT); line(INK, 1);
      ctx.beginPath(); for (let i = 23; i <= 47; i++) { if (phone && i % 5) continue; const x = -rr(58 + ((i / 10 - 2.3) / 2.4) * 212); ctx.moveTo(x, 13); ctx.lineTo(x, i % 5 ? 16.5 : 19); } line(INK, 1);
      ctx.textBaseline = "middle"; for (const g of data.rings) { const x = 11 - rr(g.r); if (Math.abs(x + r) > LR + 11 && -x > HUB + 10 && (!phone || g.w % 1 === 0)) upright(g.w.toFixed(1), x, 24 - 1.6 * Math.abs(Math.cos(a * T)), '400 12px "Hanken Grotesk", sans-serif', DARK); }
    }));

    ctx.layer?.("Slider"); at(0, () => { cast(() => disc(LR + 3)); }, lx + 4 + 3 * h, ly + 6 + 5 * h); at(0, () => along(() => {
      ctx.translate(-r, 0); rect(-w, -LR - d, w * 2, d); fill(LIT); line(INK, 1.25);
      disc(LR + 3); fill(LIT); line(INK, 1.25);
      ctx.textBaseline = "middle"; upright((2.3 + ((rad - 58) / 212) * 2.4 + 1e-3).toFixed(1), 0, -LR - 1.5 - d / 2, `600 ${phone ? 17 : 18}px "Familjen Grotesk", sans-serif`, RED);
    }));
    ctx.layer?.("Lens view"); at(0, () => {
      ctx.translate(lx, ly); ctx.save(); disc(LR); ctx.clip(); ctx.scale(ZOOM, ZOOM); ctx.translate(-lx, -ly);
      for (const g of data.rings) { disc(rr(g.r)); line("#D5DCDB", 0.6); }
      const [x, y] = polar(a - pa, r); ctx.rotate(pa * T); glass(x, y);
      ctx.restore(); disc(LR); line(INK, 2.5);
    });

    // A lance: broad enough to stay a blade under the glass, its point ends just before the course.
    ctx.layer?.("Needle"); at(0, () => along(() => { const x = -r + 12, n = Math.min(-HUB, x + LR); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(n, 5); ctx.lineTo(0, 6.5); ctx.lineTo(0, -6.5); ctx.lineTo(n, -5); ctx.closePath(); fill(RED); }));

    ctx.layer?.("Hub dial"); at(0, () => {
      cast(() => disc(HUB, 4, 6)); disc(HUB); fill(LIT); line(INK, 1.5); disc(HUB - 2.5); line(SHADE, 0.75);
      ctx.beginPath(); for (let g = 0; g <= 12; g++) { const [x, y] = polar(ga(g), 1), r = [0, 2, 4, 7, 10, 12].includes(g) ? HUB - 10 : HUB - 7; ctx.moveTo(x * (HUB - 4), y * (HUB - 4)); ctx.lineTo(x * r, y * r); } line(INK, 1);
      ctx.textBaseline = "middle"; for (const g of phone ? [0, 4, 7, 12] : [0, 2, 4, 7, 10, 12]) { const [x, y] = polar(ga(g), NUM); text(g, x, y + 0.5, '400 12px "Hanken Grotesk", sans-serif', DARK); }
      const y = Math.max(-24, 10 - CY); if (!phone || y < NUM - 22) text("grade", phone ? 0 : -26, phone ? y : 0.5, '400 12px "Hanken Grotesk", sans-serif', DARK);
    });
    ctx.layer?.("Grade hand"); at(0, () => { ctx.globalAlpha = clamp(shown.at(now)); spin(ga(hand.at(now)), () => { ctx.beginPath(); ctx.moveTo(0, 8 - HUB); ctx.lineTo(2.6, 0); ctx.lineTo(1.6, 9); ctx.lineTo(-1.6, 9); ctx.lineTo(-2.6, 0); ctx.closePath(); fill(INK); }); ctx.globalAlpha = 1; disc(5); fill(LIT); line(INK, 1.5); });

    const { x, y, w: ww, h: wh, size, step, name, tab } = WIN, cy = y + wh / 2;
    ctx.layer?.("Code window"); at(0, () => {
      cast(() => rect(x + 4, y + (phone ? 4 : 6), ww, wh)); rect(x, y + name, ww, tab); fill(LIT); line(INK, 1.25); rect(x, y, ww, wh); fill(LIT);
      ctx.textBaseline = "middle"; for (const l of lit) { const al = 2 * l.f.at(now) - 1; if (al <= 0) continue; ctx.globalAlpha = clamp(al); text(l.d.name || l.d.k, x + ww / 2, y + name + tab / 2 - (phone ? 0 : 1), '700 12px "Hanken Grotesk", sans-serif'); } ctx.globalAlpha = 1;
    });
    ctx.layer?.("Code numerals"); at(0, () => {
      ctx.save(); rect(x, y, ww, wh); ctx.clip(); ctx.textBaseline = "alphabetic";
      code.forEach((s, i) => { const v = s.at(now); for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 2; j++) { const a = (j - v) * 62 * T; if (Math.abs(a) > 1.35) continue; ctx.save(); ctx.translate(x + ww / 2 + (i - 2) * step, cy + Math.sin(a) * wh * 0.68); ctx.scale(1, Math.cos(a)); text(ABC[((j % 36) + 36) % 36], 0, size * 0.34, `600 ${size}px "Familjen Grotesk", sans-serif`); ctx.restore(); } });
      ctx.restore();
      const g = ctx.createLinearGradient(0, y, 0, y + wh); g.addColorStop(0, "rgba(70,82,87,.34)"); g.addColorStop(0.3, "rgba(70,82,87,0)"); g.addColorStop(0.7, "rgba(70,82,87,0)"); g.addColorStop(1, "rgba(70,82,87,.24)");
      rect(x, y, ww, wh); fill(g); line(INK, 2);
    });

    function dot(x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 2 * Math.PI); }
    // A dot may be as big as `room` lets it, or it is left out: nothing is ever cut in half.
    function fit(x, y, z, room) { if (room > 0.6 * z) dot(x, y, Math.min(z, room)); }
    // Dots share few paths, one per shade. Courses around a held lens grow; the course being read and the found one are the big dark dots.
    function dots() {
      const b = new Map(), t = (a - pa - 270) * T, c = Math.cos(t), s = Math.sin(t), big = [...marks].map(([m, s]) => [...polar(m.th, rr(m.rad)), clamp(s.at(now))]);
      const out = (x, y, x0, x1, y0, y1) => Math.max(x0 - x, x - x1, y0 - y, y - y1);
      const clear = (x, y) => { const u = x * c + y * s, v = y * c - x * s; return Math.min(out(u, v, x0 - 5, 0, -15, 32), Math.hypot(u + r, v) - LR - 3, out(u, v, -r - w, -r + w, -LR - d, 0)); }; // distance to the rail, the lens and its tab
      for (const q of pts) { if (q.off) continue; const k = (q.a0 + (q.a1 - q.a0) * f).toFixed(2); b.get(k)?.push(q) ?? b.set(k, [q]); }
      const [hx, hy] = polar(a - pa, r); ctx.fillStyle = INK;
      for (const [k, l] of [...b].sort((x, y) => x[0] - y[0])) {
        ctx.globalAlpha = +k; ctx.beginPath();
        for (const { c, x, y, m0, m1 } of l) { const m = m0 + (m1 - m0) * f, s = Math.max(c.r * DOT, 1.1), e = Math.max(0, 1 - ((x - hx) ** 2 + (y - hy) ** 2) / 8100); let room = clear(x, y); for (const [bx, by, u] of big) if (u > 0.01) room = Math.min(room, Math.hypot(x - bx, y - by) - (6.4 * DOT + 2) * u); fit(x, y, (s + (Math.max(4.8 * DOT, s * 1.3) - s) * m) * (1 + 0.9 * h * e * e), room); }
        ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.beginPath(); for (const [x, y, u] of big) if (u > 0.01) fit(x, y, 6.4 * DOT * u, clear(x, y)); fill(INK);
    }
    // Under the glass: only the course being read; its neighbours show, pale, while a hand moves the lens.
    function glass(x, y) {
      const [cx, cy] = polar((quick ?? target).th, rr((quick ?? target).rad));
      if (h > 0.01) { ctx.beginPath(); for (const q of pts) if (!q.off && Math.hypot(q.x - x, q.y - y) < LR / ZOOM + 8) { const z = Math.max(q.c.r * DOT, 1.1) * clamp(h); fit(q.x, q.y, z, Math.hypot(q.x - cx, q.y - cy) - 6.9); } fill("#C3CACB"); }
      ctx.beginPath(); for (const [m, s] of marks) if (m !== target || !quick || quick === target) { const u = clamp(s.at(now)); if (u > 0.01) dot(...polar(m.th, rr(m.rad)), (4.6 + h) * u); } fill(INK);
    }
  }
  for (const q of pts) q.off = phone && q.c.students < 40;
  return { setTarget, pointer, point, spot, scroll, draw };
}
