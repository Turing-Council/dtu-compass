// The plain dial: direction = department, distance = workload. The dial stands on the edge of the list, and scrolling unrolls it into a straight scale.
import { follow, near } from "./motion.js?466d67ee";
export default function create(data, box = { w: 1440, h: 744, phone: false }) {
  const T = Math.PI / 180, INK = "#10171A", RED = "#DE2C18", PAPER = "#F5F7F6", by = Object.fromEntries(data.courses.map((c) => [c.code, c]));
  const clamp = (u) => Math.min(1, Math.max(0, u)), phone = box.phone, K = phone ? 0.75 : 1, R = 320 * K, FIT = phone ? 0.52 : 0.36;
  const redo = (f, w, goal, now) => { const g = follow(w, f.at(now)); g.to(goal, now, f.v(now)); return g; }; // same place and speed, other weight

  let found = by["34753"], seen = null, hit = null, top = 0, fade = follow(10), th = follow(11, found.th), rad = follow(14, found.rad * K);
  const roll = follow(15), on = follow(14), mx = follow(26), my = follow(26), lx = follow(11), ly = follow(11), lit = data.depts.map((d) => follow(16, +(d.k === found.k)));
  const light = (k, now) => data.depts.forEach((d, i) => { if (lit[i].goal !== +(d.k === k)) lit[i].to(+(d.k === k), now); });
  const rest = (c) => (phone ? 180 + (c.th > 180 ? -16 : 16) - c.th : 0); // phone: the card turns until the course hangs low on the screen
  const card = follow(7.5, rest(found));

  // Where things are at this moment. d = distance in from the rim, a = angle on the card. k = 1 is a circle, k = 0 a straight line.
  function pose(now) {
    const CX = (phone ? box.w / 2 : 1056) + lx.at(now) * 5, turn = card.at(now), foot = phone ? box.h - 10 : 692;
    let k = 1 - roll.at(now); if (Math.abs(k) < 1e-3) k = 1e-3;
    const base = Math.min(foot, box.h * (1 - top) - (phone ? 10 : 34)) + ly.at(now) * 5, c = FIT + (1 - FIT) * Math.max(0, k) ** 1.6, rho = (R * c) / k, side = phone ? 0 : (1 - clamp(k)) * -34;
    const map = (a, d) => { let s = (180 - a - turn) % 360; s = (s > 180 ? s - 360 : s < -180 ? s + 360 : s) * T * k; return [CX + side + (rho - d) * Math.sin(s), base - rho + (rho - d) * Math.cos(s), s]; };
    return { map, k, c, hub: [CX + side, Math.max(base - R, 26)], turn, cut: -turn, L: clamp(on.at(now)), m: [mx.at(now), my.at(now)] };
  }
  // A flat magnifier: dots near the cursor move apart and grow.
  const lens = (p, x, y) => { const dx = x - p.m[0], dy = y - p.m[1], f = p.L * Math.max(0, 1 - Math.hypot(dx, dy) / (phone ? 86 : 112)) ** 2; return [x + dx * f, y + dy * f, f]; };

  function pointer(nx, ny, now) {
    if (nx == null) { on.to(0, now); lx.to(0, now); ly.to(0, now); return null; }
    const x = nx * box.w, y = ny * box.h, p = pose(now);
    if (on.at(now) < 0.02) for (const [f, g] of [[mx, x], [my, y]]) { f.to(g, now - 1e6); f.to(g, now); } // the glass is put down where the cursor comes in
    mx.to(x, now); my.to(y, now); on.to(1, now); lx.to((x - p.hub[0]) / R, now); ly.to((y - p.hub[1]) / R, now);
    let best = null, d0 = 60; for (const c of data.courses) { const [a, b] = p.map(c.th, R - c.rad * K), d = Math.hypot(a - x, b - y); if (d < d0) { d0 = d; best = { code: c.code, x: a, y: b }; } }
    return best;
  }
  function aim(c, now, w) { th = redo(th, w, near(c.th, th.at(now)), now); rad = redo(rad, phone ? w : Math.max(w, 14), c.rad * K, now); light(c.k, now); }
  function point(code, now) { const c = code == null ? null : by[code]; if (c === seen || (code != null && !c)) return; seen = c; c ? aim(c, now, 21) : aim(found, now, 16); }
  function setTarget(code, matches, now) {
    found = by[code]; seen = null; card.to(near(rest(found), card.at(now) + th.at(now) - near(found.th, th.at(now))), now); aim(found, now, phone ? 7.5 : 11); // on a phone the needle and the card turn as one
    const was = fade.at(now); hit = matches && new Set(matches); fade = follow(10, hit ? was : 0); fade.to(+!!hit, now);
  }

  function draw(ctx, now) {
    const p = pose(now), { map } = p, dim = fade.at(now);
    const run = (d, a0 = p.cut + 0.01, a1 = p.cut + 359.99) => { const n = Math.ceil((a1 - a0) / 3); for (let i = 0; i <= n; i++) { const [x, y] = map(a0 + ((a1 - a0) * i) / n, d); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } };
    const stroke = (c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }, line = (a, d0, d1) => { const [x, y] = map(a, d0), [u, v] = map(a, d1); ctx.moveTo(x, y); ctx.lineTo(u, v); };
    // A sector that contains the place where the dial opens is drawn in two parts.
    const parts = (a, b) => { const c = a + ((((p.cut - a) % 360) + 360) % 360); return c < b ? [[a, c - 0.01], [c + 0.01, b]] : [[a, b]]; };
    ctx.save();
    ctx.layer?.("Department"); data.depts.forEach((d, i) => { const u = clamp(lit[i].at(now)); if (u < 0.01) return; ctx.globalAlpha = u; ctx.beginPath(); for (const [a, b] of parts(d.a - 0.65, d.b + 0.65)) { run(0, a, b); const n = 8; for (let j = 0; j <= n; j++) ctx.lineTo(...map(b + ((a - b) * j) / n, R - 58 * K).slice(0, 2)); ctx.closePath(); } ctx.fillStyle = "#E6EBEA"; ctx.fill(); }); ctx.globalAlpha = 1;
    ctx.layer?.("Rings"); for (const g of data.rings) { ctx.beginPath(); run(R - g.r * K); ctx.setLineDash(g.w === 3 ? [2, 4] : []); stroke(g.w === 3 ? "#8D999B" : "#D5DCDB", 1); } ctx.setLineDash([]);
    ctx.layer?.("Bezel"); ctx.beginPath(); for (let a = 0; a < 360; a += phone ? 5 : 2) line(a, 0, a % 10 ? 5 : 9); stroke("#A9B4B5", 1);
    ctx.beginPath(); for (const d of data.depts) line(d.a - 0.65, 0, phone ? 30 : 40); stroke(INK, 1.2); ctx.beginPath(); run(0); stroke(INK, 1.5);
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
    data.depts.forEach((d, i) => {
      const room = (d.b - d.a) * T * R * p.c, [x, y, s] = map((d.a + d.b) / 2, phone ? 21 : 20), u = lit[i].at(now); if (room < 17 || (phone && (x < 14 || x > box.w - 14))) return;
      const flip = Math.cos(s) < 0, num = `700 ${phone ? 13 : 12}px "Hanken Grotesk", sans-serif`, name = d.name && (!phone || u > 0.5) && room > (d.name.length + 3) * 6.3 + 10 ? d.name : "";
      ctx.save(); ctx.translate(x, y); ctx.rotate(flip ? Math.PI - s : -s); ctx.fillStyle = INK; ctx.font = num;
      if (name) { const w = ctx.measureText?.(d.k)?.width || d.k.length * 7; ctx.textAlign = "left"; const full = w + 4 + name.length * 6.1; ctx.fillText(d.k, -full / 2, 4); ctx.font = '400 12px "Hanken Grotesk", sans-serif'; ctx.fillStyle = u > 0.5 ? INK : "#465257"; ctx.fillText(name, -full / 2 + w + 4, 4); } else ctx.fillText(d.k, 0, 4);
      ctx.restore();
    });

    ctx.layer?.("Courses"); const mark = seen ?? found, near2 = [], sets = [[], []];
    for (const c of data.courses) { const [x, y] = map(c.th, R - c.rad * K), [u, v, f] = lens(p, x, y), m = hit?.has(c.code), r = Math.max(phone ? 1.1 : 1, c.r * (phone ? 0.9 : 1)); if (c === found || c === seen) continue;
      if (f > 0.03) near2.push([u, v, r * (1 + 0.8 * f), f, m]); else sets[+!!m].push([u, v, r]); }
    const dots = (l, col, al) => { ctx.globalAlpha = al; ctx.beginPath(); for (const [x, y, r] of l) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); } ctx.fillStyle = col; ctx.fill(); };
    const big = (r) => r + dim * (Math.max(phone ? 4 : 4.4, r * 1.3) - r), base = (1 - 0.78 * dim) * (1 - 0.3 * p.L);
    dots(sets[0], INK, base); for (const n of near2) if (!n[4]) dots([n], INK, base + (1 - base) * Math.min(1, n[3] * 1.5));
    dots(sets[1].map(([x, y, r]) => [x, y, big(r)]), INK, 1); dots(near2.filter((n) => n[4]).map(([x, y, r]) => [x, y, big(r)]), INK, 1); ctx.globalAlpha = 1;

    // The blade runs from the hub to the place it reads, and stops just short of the dot.
    ctx.layer?.("Needle"); const [hx, hy] = p.hub, [ex, ey] = lens(p, ...map(th.at(now), R - rad.at(now))), len = Math.hypot(ex - hx, ey - hy), a = Math.atan2(ex - hx, hy - ey), w = phone ? 8.5 : 8;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(a);
    for (const [y, c] of [[-Math.max(0, len - 7.5), RED], [Math.max(14, Math.min(phone ? 54 : 70, a > -1.6 && a < 1.6 ? 1e9 : hy - 8)), INK]]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, 0); ctx.lineTo(-w, 0); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); }
    ctx.restore(); dots([[hx, hy, 5]], PAPER, 1); ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); stroke(INK, 1.5);
    ctx.layer?.("Found"); for (const c of new Set([found, mark])) { const [x, y] = lens(p, ...map(c.th, R - c.rad * K)), r = c === mark ? (phone ? 6 : 6.5) : 5; dots([[x, y, r + 2.5]], PAPER, 1); dots([[x, y, r]], INK, 1); }
    ctx.restore();
  }
  const spot = (code, now) => { const p = pose(now), c = by[code], [x, y] = lens(p, ...p.map(c.th, R - c.rad * K)); return { x, y }; }; // where a course is drawn now
  return { setTarget, draw, pointer, point, spot, scroll(p, now) { top = p; roll.to(Math.min(1, p / 0.58), now); } };
}
