// Magnetic field: every course is a small compass needle lying in the field of the big one.
// The big needle is a bar magnet with its poles at the found course and at the tail. The cursor is a second magnet,
// the page that slides over the dial a third one. Every needle chases the sum of the three with its own inertia
// (follow), so draw() is a pure function of `now` and no input can make it jump.
import { follow, near } from "./motion.js?466d67ee";
export default function create(data, box = { w: 1440, h: 744, phone: false }) {
  const T = Math.PI / 180, TAU = 2 * Math.PI, phone = box.phone, R = phone ? 240 : data.R * 1.09, TAIL = phone ? 62 : 78, BAND = phone ? 30 : 34, REACH = phone ? 130 : 200;
  const PAPER = [245, 247, 246], INK = [16, 23, 26], RED = "#DE2C18", FOUND = phone ? 7.5 : 6.5, GAP = 3.5, GROW = phone ? 0.3 : 0.65;
  const wrap = (a) => a - TAU * Math.round(a / TAU), clamp = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const mix = (a, b, u) => "#" + [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * u).toString(16).padStart(2, "0")).join("");
  const at = (th, r) => [Math.sin(th * T) * r, -Math.cos(th * T) * r];

  // A follow() that can change its stiffness and that can take a goal later on: until `t1` it keeps chasing `old`.
  const lag = (w, x0 = 0) => {
    let a, b = follow(w, x0), bw = w, t1 = -Infinity; const cur = (now) => (now < t1 ? a : b);
    const turn = (f, g, t, w1) => { const n = follow(w1, f.at(t)); n.to(g, t, f.v(t)); return n; };
    return {
      at: (now) => cur(now).at(now), get goal() { return b.goal; },
      go(g, now, w1 = w) { if (now >= t1 && w1 === bw) b.to(g, now); else { b = turn(cur(now), g, now, w1); bw = w1; t1 = -Infinity; } },
      late(g, when, now, old) { a = cur(now); if (old != null) a.to(old, now); b = turn(a, g, when, w); bw = w; t1 = when; },
    };
  };

  // Phone: the dial hangs from the top, and the workload scale starts further out when the hub is above the screen.
  let CX, CY, r0, r1, size;
  const radius = (rad) => r0 + ((rad - 58) / 212) * (r1 - r0);
  const cs = data.courses.map((c, i) => ({ ...c, len: phone ? 13 + 4 * c.r : 8.5 + 3.6 * c.r, wide: phone ? 2.1 + 0.6 * c.r : 1.35 + 0.42 * c.r, show: true,
    a: lag((22 - 2 * c.r) * (0.85 + 0.3 * ((i * 0.618) % 1))), m: lag(18), tone: lag(18), near: lag(24), rest: 0, was: 0, old: 0, hit: -1e9, hit0: -1e9 }));
  const by = Object.fromEntries(cs.map((c) => [c.code, c]));
  function layout(now) {
    if (size === box.h) return; size = box.h;
    if (phone) { CX = box.w / 2; CY = box.h - 10 - R; r0 = Math.max(46, 0.38 * box.h - CY); r1 = R - 38; } else { CX = 1056; CY = 372; r0 = 58 * 1.09; r1 = 270 * 1.09; }
    for (const c of cs) [c.x, c.y] = at(c.th, radius(c.rad));
    for (const s of steps) magnet(s);
    if (steps.length) { settle(steps.at(-1)); steer(now); }
  }

  // Two equal, opposite point poles. The vector points along the field towards the found course.
  const field = (m, x, y) => { const ax = m.x - x, ay = m.y - y, bx = m.tx - x, by = m.ty - y, a = Math.hypot(ax, ay) ** -3, b = Math.hypot(bx, by) ** -3; return [ax * a - bx * b, ay * a - by * b]; };
  // One step of `h` along it, bent by the hand g = { x, y, g }.
  const step = (m, g, x, y, h) => { let [u, v] = field(m, x, y), n = Math.hypot(u, v); if (g) { const dx = g.x - x, dy = g.y - y, d = Math.hypot(dx, dy) + 1, k = (n * g.g * (REACH / d) ** 3) / d; u += dx * k; v += dy * k; n = Math.hypot(u, v); } return [x + (u * h) / n, y + (v * h) / n]; };
  const inside = phone ? (x, y) => Math.hypot(x, y) < R - 8 : (x, y) => x > -520 && x < 460 && y > -440 && y < 440;
  function trace(m, px, py, s, a, g, most = 400) {
    let x = px + 9 * Math.cos(a), y = py + 9 * Math.sin(a), closed = false; const p = [[x, y]], ex = s < 0 ? m.tx : m.x, ey = s < 0 ? m.ty : m.y, h = 7;
    for (let k = 0; k < most && inside(x, y) && !closed; k++) { const [u, v] = step(m, g, x, y, (s * h) / 2); const [e, f] = step(m, g, u, v, s * h); x += e - u; y += f - v; p.push([x, y]); closed = Math.hypot(x - ex, y - ey) < 10; }
    return { p, closed };
  }
  const RAYS = phone ? 22 : 36;
  function magnet(s) {
    const c = s.c, [tx, ty] = at(c.th + 180, TAIL), m = (s.mag = { x: c.x, y: c.y, tx, ty }), axis = Math.atan2(c.y - ty, c.x - tx); s.lines = [];
    // Closed lines are already drawn from the other pole.
    for (const [x, y, k] of [[c.x, c.y, -1], [tx, ty, 1]]) for (let i = 0; i < RAYS; i++) { const l = trace(m, x, y, k, axis + ((i + 0.5) / RAYS) * TAU); if (k < 0 || !l.closed) s.lines.push(l.p); }
  }
  // Direction and strength at every needle in the field of search s alone.
  function settle({ c, mag }) { for (const o of cs) { const [u, v] = o === c ? [c.x - mag.tx, c.y - mag.ty] : field(mag, o.x, o.y); o.rest = Math.atan2(v, u); o.pull = clamp(0.66 + 0.16 * Math.log10(Math.hypot(u, v) * 2e4)); } }

  let steps = [], found, look = null, touch = null, hand = null, p = 0; // touch = the hand on the screen, hand = the same on the card
  const card = lag(7), side = lag(7, 1), lean = lag(7, 160); // phone: how the card is turned
  const hx = lag(20), hy = lag(20), grip = lag(9), flow = lag(14), th = lag(phone ? 7 : 10), len = lag(phone ? 7 : 10, 160);
  const lit = Object.fromEntries(data.depts.map((d) => [d.k, lag(22)])), marks = new Map();
  // The found course hangs a little beside 6 o'clock, further if it would sink below 80% of the box.
  const hang = (get) => (phone ? get(card) + get(side) * Math.max(13, Math.acos(clamp((0.8 * box.h - CY) / radius(get(lean)))) / T) : 0), goal = (f) => f.goal;

  // The page edge is at box.h * (1 - p); its pole lies deeper, and its pull runs ahead of the edge.
  const edge = (p) => box.h * (1 - p) - CY, front = (p) => edge(p) - 2.2 * R * Math.min(1, 1.8 * p), DEEP = 2.2 * R;
  function want(c, rest, phi) {
    let a = rest;
    if (p) { const [x, y] = phone ? at(c.th + phi, radius(c.rad)) : [c.x, c.y]; a += smooth((y - front(p)) / (0.5 * R)) * wrap(Math.atan2(edge(p) + DEEP - y, -x) - phi * T - a); }
    if (!hand) return a;
    const dx = hand[0] - c.x, dy = hand[1] - c.y, d = Math.hypot(dx, dy) + 1, k = (REACH / d) ** 3 / d;
    return Math.atan2(Math.sin(a) + dy * k, Math.cos(a) + dx * k);
  }
  // The hand's pole sits on the picked course, so there is one centre; far from any course it follows the bare cursor, weaker and never onto the rim.
  function grab(now) {
    if (!touch) return; const phi = hang(goal), t = grip.at(now) < 0.02 ? now - 1e6 : now;
    hand = look ? [look.x, look.y] : turned(touch.map((v) => v * Math.min(1, r1 / Math.hypot(...touch))), -phi); const [x, y] = turned(hand, phi);
    hx.go(x, t); hy.go(y, t); grip.go(look ? 1 : 0.5, now); steer(now);
  }
  const turned = ([x, y], deg) => { const c = Math.cos(deg * T), s = Math.sin(deg * T); return [x * c - y * s, x * s + y * c]; };
  function steer(now) {
    const phi = hang(goal);
    for (const c of cs) {
      const last = c.a.goal, g = last + wrap(want(c, c.rest, phi) - last);
      if (now < c.hit) c.a.late(g, c.hit, now, (c.old += wrap(want(c, c.was, phi) - c.old))); else if (Math.abs(g - last) > 1e-9) c.a.go(g, now);
      let h = 0;
      if (hand) { const d = Math.hypot(hand[0] - c.x, hand[1] - c.y) / (1.1 * REACH); if (d < 1) h = (1 - d * d) ** 2; }
      if (p) { const d = (edge(p) - (phone ? at(c.th + phi, radius(c.rad))[1] : c.y)) / (0.55 * R); if (d < 1) h = Math.max(h, 0.7 * smooth(1 - d) * Math.min(1, 6 * p)); }
      if (h !== c.near.goal) c.near.go(h, now, h > c.near.goal ? 24 : 6); // takes hold fast, lets go slowly: the wake
    }
  }
  // The big needle: the course under the hand, else the found one. Scrolling never moves it off a course.
  function aim(now, w, wait) {
    const c = look ?? found, g = near(c.th, th.goal);
    if (wait) { th.late(g, now + wait, now); len.late(c.rad, now + wait, now); } else { th.go(g, now, w); len.go(c.rad, now, w); }
    for (const [o, r] of marks) if (!r.goal && Math.abs(r.at(now)) < 0.01) marks.delete(o);
    for (const o of [found, c]) if (!marks.has(o)) marks.set(o, lag(24));
    for (const [o, r] of marks) { const g = o === found ? FOUND : o === look ? FOUND - 1 : 0; r.go(g, now, g ? 20 : 34); }
    for (const d in lit) lit[d].go(d === (look ?? found).k ? 1 : 0, now);
  }

  const FRONT = 640; // the wave of a search needs this long to cross the dial (2R)
  function setTarget(code, matches, now) {
    layout(now);
    const c = (found = by[code]), hit = matches && new Set(matches), s = { t0: now, c }; look = null;
    while (steps.length > 1 && now - steps[1].t0 > 2500) steps.shift(); // the newest always stays, it owns the field lines
    magnet(s); steps.push(s);
    if (phone) { const g = near(180 - c.th, card.goal + th.goal - near(c.th, th.goal)), when = now + 60; // the needle and the card turn as one, so the needle never swings out and back
      side.late(g > card.at(now) ? -1 : 1, when, now); card.late(g, when, now); lean.late(c.rad, when, now); }
    for (const o of cs) if (now >= o.hit) o.was = o.rest;
    settle(s); grab(now); const phi = hang(goal);
    for (const o of cs) {
      const when = now + 60 + FRONT * (Math.hypot(o.x - c.x, o.y - c.y) / (2 * R)) ** 0.85, on = hit?.has(o.code) ? 1 : 0;
      if (now >= o.hit) { o.old = o.a.goal; o.hit0 = o.hit; o.hit = when; } else o.hit = Math.min(o.hit, when);
      o.a.late(o.old + wrap(want(o, o.rest, phi) - o.old), o.hit, now); o.m.late(on, o.hit, now); o.tone.late(on ? 1 : hit ? 0.42 * o.pull : o.pull, o.hit, now);
    }
    aim(now, 8, phone ? 60 : 80);
  }

  function pointer(nx, ny, now) {
    layout(now);
    const X = nx * box.w - CX, Y = ny * box.h - CY, off = nx == null || Math.hypot(X, Y) > R;
    if (off) { if (hand) { touch = hand = null; grip.go(0, now, 45); steer(now); } return null; }
    const phi = hang((f) => f.at(now)), [u, v] = turned([X, Y], -phi);
    touch = [X, Y]; grab(now);
    let best = null, d = 60;
    for (const c of cs) if (c.show || c.m.goal || c === found) { const e = Math.hypot(c.x - u, c.y - v); if (e >= d) continue; const [x, y] = turned([c.x, c.y], phi); if (Math.abs(x) < box.w - CX && y > -CY) { d = e; best = { code: c.code, x: CX + x, y: CY + y }; } }
    return best;
  }
  function point(code, now) { const c = by[code] ?? null; if (c === look) return; layout(now); look = c; aim(now, 20); grab(now); }
  function spot(code, now) { const c = by[code]; if (!c) return null; layout(now); const [x, y] = turned([c.x, c.y], hang((f) => f.at(now))); return { x: CX + x, y: CY + y }; }
  function scroll(q, now) { q = clamp(q); if (q === p) return; layout(now); p = q; flow.go(q, now); steer(now); }

  const LV = 9;
  function draw(ctx, now) {
    layout(now);
    const seen = steps.map((s) => now - s.t0), grown = seen.map((e) => (e <= 60 ? 0 : 2 * R * ((e - 60) / FRONT) ** (1 / 0.85))), phi = hang((f) => f.at(now)), q = flow.at(now);
    ctx.save(); ctx.translate(CX, CY);

    // New lines grow out of the found course; the old ones stand until the front reaches them. The hand bends them.
    ctx.layer?.("Field lines"); ctx.save(); ctx.rotate(phi * T); ctx.beginPath();
    const hold = grip.at(now), [u, v] = turned([hx.at(now), hy.at(now)], -phi), hand = hold > 0.01 && { x: u, y: v, g: hold };
    steps.forEach((s, i) => { if (steps[i + 1] && grown[i + 1] > 1400) return; for (const l of s.lines) { let pen = false; for (const [x, y] of l) {
      const on = Math.hypot(x - s.mag.tx, y - s.mag.ty) > 0.9 * TAIL && Math.hypot(x - s.c.x, y - s.c.y) < grown[i] && steps.every((q, j) => j <= i || Math.hypot(x - q.c.x, y - q.c.y) > grown[j]);
      if (on) pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = on; } } });
    const g = ctx.createLinearGradient(-430, 0, -330, 0); g.addColorStop(0, "rgba(169,180,181,0)"); g.addColorStop(1, "rgba(169,180,181,0.55)"); ctx.strokeStyle = g; ctx.lineWidth = phone ? 1 : 0.8; ctx.globalAlpha = 1 - 0.6 * clamp(hold); ctx.stroke(); ctx.globalAlpha = 1;
    if (hand) { // lines of its own, growing out of the finger and bending away from the found course
      ctx.beginPath(); for (let i = 0; i < RAYS; i++) trace(steps.at(-1).mag, hand.x, hand.y, -1, (i / RAYS) * TAU, hand, (hold * REACH) / 5).p.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      const g = ctx.createRadialGradient(hand.x, hand.y, 10, hand.x, hand.y, 1.25 * REACH); g.addColorStop(0, "rgba(95,108,113,0.8)"); g.addColorStop(1, "rgba(169,180,181,0)"); ctx.strokeStyle = g; ctx.globalAlpha = clamp(hold) * (phone ? 0.7 : 1); ctx.stroke();
    }
    ctx.restore();
    // Scroll: the pull of the page wipes these lines and leaves straight ones that run down to its pole.
    if (q > 0.001) {
      const y = front(q), pole = edge(q) + DEEP, fade = (rgb, a) => { const f = ctx.createLinearGradient(0, y, 0, y + 0.6 * R); f.addColorStop(0, `rgba(${rgb},0)`); f.addColorStop(1, `rgba(${rgb},${a})`); return f; };
      ctx.fillStyle = fade("245,247,246", 1); ctx.fillRect(-530, y, 1000, 3 * R + 460);
      ctx.layer?.("Stream"); ctx.beginPath();
      for (let i = -14; i <= 14; i++) { const e = i * 0.034, dx = Math.sin(e), dy = Math.cos(e), b = pole * dy, k = Math.sqrt(b * b - pole * pole + R * R); if (k > 0) { ctx.moveTo((b - k) * dx, pole - (b - k) * dy); ctx.lineTo((b + k) * dx, pole - (b + k) * dy); } }
      ctx.strokeStyle = fade("169,180,181", 0.6); ctx.stroke();
    }

    ctx.layer?.("Workload rings");
    // Dotted, so the scale cannot be mistaken for a needle or a field line.
    for (const g of data.rings) { if (phone && g.w % 1) continue; ctx.beginPath(); ctx.arc(0, 0, radius(g.r), 0, TAU); ctx.strokeStyle = g.w === 3 ? "#5F6C71" : "#A9B4B5"; ctx.lineWidth = 1; ctx.setLineDash(g.w === 3 ? [3, 3] : [1, 6]); ctx.stroke(); }
    ctx.setLineDash([]);
    if (!phone) { // Read off on the empty strip beside KU.
      ctx.layer?.("Workload scale"); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = '400 12px "Hanken Grotesk", sans-serif';
      for (const g of data.rings) { const [x, y] = at(-11, radius(g.r)); ctx.beginPath(); ctx.ellipse(x, y, 12, 8, 0, 0, TAU); ctx.fillStyle = "#F5F7F6"; ctx.fill(); ctx.fillStyle = "#5F6C71"; ctx.fillText(g.w, x, y + 0.5); }
      ctx.textBaseline = "alphabetic";
    }

    ctx.layer?.("Bezel"); const dial = phi;
    ctx.fillStyle = "#10171A";
    data.depts.forEach((d, i) => { const u = clamp(lit[d.k].at(now)), a = (d.a - 0.65 + dial - 90) * T, b = ((data.depts[i + 1]?.a ?? data.depts[0].a + 360) - 0.65 + dial - 90) * T; if (u < 0.01) return; ctx.beginPath(); ctx.arc(0, 0, R, a, b); ctx.lineTo(Math.cos(b) * (R - BAND), Math.sin(b) * (R - BAND)); ctx.arc(0, 0, R - BAND, b, a, true); ctx.closePath(); ctx.globalAlpha = u; ctx.fill(); });
    ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.strokeStyle = "#10171A"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); for (const d of data.depts) { const [x, y] = at(d.a - 0.65 + dial, 1); ctx.moveTo(x * R, y * R); ctx.lineTo(x * (R - BAND), y * (R - BAND)); } ctx.lineWidth = 1.2; ctx.stroke();
    for (const d of data.depts) {
      const m = (d.a + d.b) / 2 + dial, up = near(m, 180), low = up > 90 && up < 270, arc = (d.b - d.a) * T, u = clamp(lit[d.k].at(now)); if (arc * R < 16) continue;
      if (phone) { const [x, y] = at(m, R - 15); if (Math.abs(x) > CX - 14 || y + CY < 14) continue; }
      ctx.save(); ctx.rotate((low ? m - 180 : m) * T); ctx.fillStyle = mix(INK, PAPER, u); ctx.font = '700 12px "Hanken Grotesk", sans-serif';
      const y = low ? R - (phone ? 11 : 13) : (phone ? 19 : 21) - R, nw = d.k.length * 7, w = nw + 5 + d.name.length * 6.2;
      if (d.name && arc * (R - 20) > w + 14 && (!phone || u > 0.5)) { ctx.textAlign = "left"; ctx.fillText(d.k, -w / 2, y); ctx.font = '400 12px "Hanken Grotesk", sans-serif'; ctx.fillText(d.name, nw + 5 - w / 2, y); } else { ctx.textAlign = "center"; ctx.fillText(d.k, 0, y); }
      ctx.restore();
    }

    // One bucket per shade, pale first; matches last.
    ctx.rotate(phi * T);
    const bins = Array.from({ length: LV + 1 }, () => []), flash = (e) => (e <= 0 ? 0 : clamp(e / 70) * Math.exp(-e / 190));
    const dots = [...marks].map(([c, r]) => [c, r.at(now) + GAP - 40 * (1 - clamp(r.at(now) / 4))]), room = (c) => dots.reduce((l, [o, r]) => (o === c ? l : Math.min(l, Math.max(0, Math.hypot(o.x - c.x, o.y - c.y) - r))), 99); // nothing reaches into the gap around a dot
    const [ux, uy] = at(th.at(now), 1), tip = radius(len.at(now)) - FOUND - GAP; // the blade clears the needles it covers, or their ends would poke out beside it
    const clear = (c, m) => { const s = Math.min(tip, Math.max(-TAIL, c.x * ux + c.y * uy)); return smooth((Math.hypot(c.x - s * ux, c.y - s * uy) - 7 - 6 * m) / 7); };
    for (const c of cs) {
      const m = c.m.at(now), mark = marks.get(c), size = (c.show ? 1 : m) * (mark ? 1 - clamp(mark.at(now) / (FOUND - 1)) : 1) * clear(c, m); if (size < 0.02) continue;
      const a = c.a.at(now), h = c.near.at(now), kick = Math.max(flash(now - c.hit), flash(now - c.hit0)), tone = clamp(c.tone.at(now) + 0.55 * kick + 0.6 * h);
      const l = Math.min((size * (c.len + m * (phone ? 10 : 14 + 0.3 * c.len)) * (1 + GROW * h)) / 2, room(c)), L = l * smooth(l / 5), w = Math.min((size * (c.wide + (phone ? 3.4 : 4.6) * m) * (1 + 0.7 * GROW * h)) / 2, 0.3 * L);
      bins[m > 0.5 ? LV : Math.min(LV - 1, Math.floor(tone * LV))].push([c.x, c.y, Math.cos(a), Math.sin(a), L, w, phone ? 1.3 * w * (c.r > 2 ? 1 : m) : 0]);
    }
    const paint = (list, k) => {
      const u = k === LV ? 1 : (k + 0.5) / LV;
      for (const s of [-1, 1]) { ctx.beginPath(); for (const [x, y, p, q, L, w] of list) { ctx.moveTo(x + s * p * L, y + s * q * L); ctx.lineTo(x - q * w, y + p * w); ctx.lineTo(x + q * w, y - p * w); ctx.closePath(); } ctx.fillStyle = mix(PAPER, INK, s > 0 ? u : u * (k === LV ? 0.85 : 0.42)); ctx.fill(); }
      if (phone) { ctx.beginPath(); for (const [x, y, , , , , r] of list) if (r > 0.5) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } ctx.fill(); } // a hub on the most taken ones and on the matches: something to tap
    };
    ctx.layer?.("Courses"); for (let k = 0; k < LV; k++) if (bins[k].length) paint(bins[k], k);
    ctx.layer?.("Matches"); // on a paper halo
    if (bins[LV].length) { ctx.beginPath(); for (const [x, y, p, q, L] of bins[LV]) { ctx.moveTo(x - p * L, y - q * L); ctx.lineTo(x + p * L, y + q * L); } ctx.strokeStyle = "#F5F7F6"; ctx.lineWidth = 6; ctx.stroke(); paint(bins[LV], LV); }
    const discs = (gap) => { ctx.beginPath(); for (const [c, r] of marks) { const k = r.at(now); if (k > 1) { ctx.moveTo(c.x + k + gap * clamp(k / 3), c.y); ctx.arc(c.x, c.y, k + gap * clamp(k / 3), 0, TAU); } } ctx.fillStyle = gap ? "#F5F7F6" : "#10171A"; ctx.fill(); };
    discs(GAP);

    // The magnet: heavy, so it starts after the wave and arrives last.
    ctx.layer?.("Needle"); ctx.save(); ctx.rotate(th.at(now) * T); const wide = phone ? 8 : 7;
    for (const [y, c] of [[FOUND + GAP - radius(len.at(now)), RED], [TAIL, "#10171A"]]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(wide, 0); ctx.lineTo(-wide, 0); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); }
    ctx.restore(); ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fillStyle = "#F5F7F6"; ctx.fill(); ctx.strokeStyle = "#10171A"; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.layer?.("Target"); discs(0);
    ctx.restore();
  }

  layout(0);
  // Phone: the most taken courses only, and none closer than 12 px to another.
  if (phone) { const kept = []; for (const c of [...cs].sort((a, b) => b.students - a.students)) { c.show = kept.every((k) => Math.hypot(k.x - c.x, k.y - c.y) > 12); if (c.show) kept.push(c); } }
  setTarget("34753", null, -1e9);
  return { setTarget, draw, pointer, point, scroll, spot };
}
