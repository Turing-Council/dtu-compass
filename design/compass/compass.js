// The compass as it is today. Reference for the contract: create(data) -> { setTarget, draw, pointer? }.
export default function create(data) {
  const CX = 1056, CY = 372, T = Math.PI / 180, by = Object.fromEntries(data.courses.map((c) => [c.code, c]));
  const home = by["34753"]; let from = home.th, to = home.th, r0 = home.rad, r1 = home.rad, t0 = -1e9, hit = null, target = home;
  const D = 1400, ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.exp(-6.2 * u) * Math.cos(9.5 * u)); // damped swing, closed form
  const at = (now) => { const u = (now - t0) / D; return [from + (to - from) * ease(u), r0 + (r1 - r0) * Math.min(1, Math.max(0, u * 1.8))]; };
  const xy = (c) => [Math.sin(c.th * T) * c.rad, -Math.cos(c.th * T) * c.rad];
  return {
    setTarget(code, matches, now) { [from, r0] = at(now); target = by[code]; let d = ((target.th - from) % 360 + 540) % 360 - 180; to = from + d; r1 = target.rad; hit = matches ? new Set(matches) : null; t0 = now; },
    draw(ctx, now) {
      const [th, rad] = at(now), fade = hit ? Math.min(1, (now - t0) / 350) : 0;
      ctx.save(); ctx.translate(CX, CY); ctx.layer?.("Rings");
      for (const g of data.rings) { ctx.beginPath(); ctx.arc(0, 0, g.r, 0, 7); ctx.strokeStyle = g.w === 3 ? "#8D999B" : "#DCE2E1"; ctx.setLineDash(g.w === 3 ? [2, 4] : []); ctx.lineWidth = 1; ctx.stroke(); }
      ctx.setLineDash([]); ctx.layer?.("Bezel"); ctx.beginPath(); ctx.arc(0, 0, 320, 0, 7); ctx.strokeStyle = "#10171A"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); for (const d of data.depts) { const a = (d.a - 0.65) * T, s = Math.sin(a), c = -Math.cos(a); ctx.moveTo(s * 320, c * 320); ctx.lineTo(s * 280, c * 280); } ctx.lineWidth = 1.2; ctx.stroke();
      ctx.textAlign = "center"; for (const d of data.depts) { const m = (d.a + d.b) / 2, w = (d.b - d.a) * T * 296; if (w < 15) continue; ctx.save(); const low = m > 90 && m < 270; ctx.rotate((low ? m - 180 : m) * T); ctx.fillStyle = "#10171A"; ctx.font = '700 12px "Hanken Grotesk"'; ctx.fillText(d.k, 0, low ? 304 : -295); ctx.restore(); }
      ctx.layer?.("Courses"); for (const on of [false, true]) { ctx.beginPath(); for (const c of data.courses) { if (!!hit?.has(c.code) !== on) continue; const [x, y] = xy(c), r = on ? Math.max(4.4, c.r * 1.3) : c.r; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); } ctx.fillStyle = "#10171A"; ctx.globalAlpha = on ? 1 : 1 - 0.78 * fade; ctx.fill(); }
      ctx.globalAlpha = 1; ctx.layer?.("Needle"); ctx.save(); ctx.rotate(th * T); ctx.beginPath(); ctx.moveTo(0, -rad + 9); ctx.lineTo(8, 0); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fillStyle = "#DE2C18"; ctx.fill(); ctx.beginPath(); ctx.moveTo(0, 70); ctx.lineTo(8, 0); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fillStyle = "#10171A"; ctx.fill();
      ctx.beginPath(); ctx.arc(0, -rad, 9, 0, 7); ctx.strokeStyle = "#DE2C18"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fillStyle = "#F5F7F6"; ctx.fill(); ctx.strokeStyle = "#10171A"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    },
  };
}
