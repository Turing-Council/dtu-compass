// Each compass lives in v/<name>.js: create(data, box) -> { setTarget, pointer, point, scroll, draw }.
const DOT = "Every dot is a course students have rated. Its direction is the department, and the further out it sits, the heavier the workload. On the dashed ring, it is what students expected.";
const LIST = [["globe", "Globe"], ["gimbal", "Gimbal"], ["field", "Field"], ["astrolabe", "Astrolabe"], ["flat", "Flat"]];
const HUB = { globe: [960, 500], gimbal: [1019, 326], field: [1055, 371], astrolabe: [1146, 321], flat: [1056, 372] }, RIM = { globe: 330, gimbal: 260, field: 325, astrolabe: 420, flat: 300 }; // where the needle turns and how far out the names stand: near enough to keep the label off them
// Codes the catalogue's own search returns for this sentence, best first.
const ML = ["02451", "02477", "02460", "02463", "02195", "02501", "02465", "02510", "30760", "62533"], DEMO = "machine learning in spring";
const START = ["02451", "02105", "02456", "01017", "02452", "02561", "02805", "02582", "02471", "02402", "34753", "10060"];
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri"], TIME = ["8–12", "13–17", "18–22"], SLOT = { "1A": [0, 0], "2A": [0, 1], "3A": [1, 0], "4A": [1, 1], "5A": [2, 0], "5B": [2, 1], "2B": [3, 0], "1B": [3, 1], "4B": [4, 0], "3B": [4, 1] };
const $ = (id) => document.getElementById(id), hero = $("hero"), cv = $("stage"), ctx = cv.getContext("2d"), tip = $("tip"), root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)"), narrow = matchMedia("(max-width:760px),(max-width:900px) and (max-aspect-ratio:11/10)");
const data = await (await fetch("data.json?466d67ee")).json(), by = Object.fromEntries(data.courses.map((c) => [c.code, c]));
let miss = "", picked = "", v, box, name = "", clock = 0, last = 0, speed = 1, query = "", found = "34753", hits = null, cursor = null, moved = 0, touched = false, H = 1, scale = 1, left = 0, dpr = 1, turn = 0;

/* ---------- words and small drawings ---------- */
const TERM = { autumn: "Autumn", spring: "Spring", jan: "January", jun: "June", jul: "July", aug: "August" }, cap = (s) => s.split("/").map((t) => TERM[t]).filter(Boolean).join(" or "), slots = (c) => (c.slots ?? "").split("/").map((s) => SLOT[s.slice(1)]).filter(Boolean);
const when = (c) => { const s = slots(c), t = s.length === 2 && s[0][0] === s[1][0] ? `${DAY[s[0][0]]} 8–17` : s.slice(0, 2).map(([d, h]) => `${DAY[d]} ${TIME[h]}`).join(", "); return [cap(c.term ?? ""), t].filter(Boolean).join(", "); };
const facts = (c) => `Workload ${c.w.toFixed(1)}/5${c.avg == null ? "" : `, average ${c.avg.toFixed(1)}`}`;
const week = (c) => { const on = new Set(slots(c).map(String)); let s = ""; for (let t = 0; t < 2; t++) for (let d = 0; d < 5; d++) s += `<rect x="${d * 11}" y="${t * 11}" width="9" height="9" fill="${on.has(`${d},${t}`) ? "#10171A" : "#DCE2E1"}"/>`; return `<svg width="53" height="20" aria-hidden="true">${s}</svg>`; };
function bars(c, w = 150, h = 60) { // bars stand at their true place on the 7-step scale; not passed is hollow
  const g = data.grades[c.code]; if (!g || c.avg == null) return ""; const X = (n) => 10 + ((n + 3) / 15) * (w - 20), top = Math.max(...g.pct), b = h - 9; let s = "";
  g.pct.forEach((p, i) => { const y = Math.max((p / top) * (b - 2), p ? 2 : 0), x = X([-3, 0, 2, 4, 7, 10, 12][i]) - 6.3; s += i < 2 ? `<rect x="${x + 0.5}" y="${b - y + 0.5}" width="11.6" height="${Math.max(y - 1, 0.5)}" fill="none" stroke="#5A676C"/>` : `<rect x="${x}" y="${b - y}" width="12.6" height="${y}" fill="#10171A"/>`; });
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Grades, average ${c.avg.toFixed(1)}">${s}<path d="M0 ${b + 0.5}H${w}" stroke="#10171A"/><path d="M${X(c.avg) - 4.5} ${b + 9}h9l-4.5-8z" fill="#DE2C18"/></svg>`;
}
const cell = (c) => `<article class="cell" data-c="${c.code}">${c.code === picked ? '<p class="tag small">You picked</p>' : ""}<p class="code">${c.code}</p><h3>${c.title}</h3><p class="when small">${week(c)}<span>${when(c)}</span><span>${c.ects} ECTS</span></p><div class="nums">${bars(c)}${c.avg == null ? "" : `<p class="num"><b>${c.avg.toFixed(1)}</b>average</p>`}${c.pass == null ? "" : `<p class="num"><b>${Math.round(c.pass)}%</b>pass rate</p>`}<p class="num"><b>${c.w.toFixed(1)}<i>/5</i></b>workload</p></div></article>`;
const read = (code, label) => { const c = by[code]; miss = ""; $("n").textContent = label; $("code").textContent = code; $("title").textContent = c.title; $("meta").textContent = narrow.matches ? [`Workload ${c.w.toFixed(1)}/5`, when(c)].filter(Boolean).join(", ") : [when(c), facts(c), ""].filter((t, i) => t || i).join(". ").trim(); };
const aimMark = (code) => { const a = by[code].th; turn = a + 360 * Math.round((turn - a) / 360); $("mark").style.transform = `rotate(${turn}deg)`; }; // the small compass in the header is live too
const label = () => (found === picked ? "You picked" : hits?.length > 1 && hits[0] === found ? `Best of ${hits.length} matches` : hits ? "Found" : "Pointing at");

/* ---------- search ---------- */
const find = (q) => {
  if (!q) return null;
  if (/^machine learning/.test(q)) return ML.filter((c) => by[c]);
  const spring = /spring/.test(q), pool = data.courses.filter((c) => !spring || /spring/i.test(c.term ?? "")).sort((a, b) => b.students - a.students);
  if (/light/.test(q)) return pool.filter((c) => c.w < 2.6).map((c) => c.code);
  const w = q.replace(/something with |in autumn|in spring/g, "").replace(/s$/, "").split(/\s+/).filter(Boolean);
  return pool.filter((c) => w.every((x) => (c.code + " " + c.title).toLowerCase().includes(x))).map((c) => c.code);
};
const fill = () => { $("count").innerHTML = hits ? `${hits.length} ${hits.length === 1 ? "match" : "matches"}<span></span>` : `${(1761).toLocaleString("en")} courses`; if (hits) $("count").lastChild.textContent = ` for “${query}”`; const show = (hits ?? START).slice(0, 24); $("cells").innerHTML = (picked ? [picked, ...show.filter((c) => c !== picked)] : show).filter((c) => by[c]).map((c) => cell(by[c])).join(""); };
const go = (q, quiet) => {
  query = q.trim(); const m = find(query.toLowerCase());
  if (m && !m.length) { // nothing found: every course goes grey and the reading says so instead of keeping the last answer
    hits = m; v.setTarget(found, m, clock); $("n").textContent = "No match"; $("code").textContent = ""; $("title").textContent = miss = `No course matches “${query}”`; $("meta").textContent = "Try a code, a name or a topic."; $("say").textContent = $("count").textContent = miss; $("cells").innerHTML = ""; return; }
  hits = m; picked = ""; found = m ? m[0] : "34753"; v.setTarget(found, m, clock); if (quiet && !calm.matches) setTimeout(() => { if (!cursor && !miss && !picked) read(found, label()); }, 600); else read(found, label()); aimMark(found); fill(); if (quiet) $("q").placeholder = $("q2").placeholder = query; else $("q").value = $("q2").value = query; // the opening search is only an example, so it never fills the field
  if (!quiet) $("say").textContent = `${label()}: ${found}, ${by[found].title}`;
};
const submit = (e) => { e.preventDefault(); touched = true; const q = e.target.querySelector("input"); q.blur(); go(q.value); if (scrollY > H * 0.3) scrollTo({ top: e.target.id === "f2" ? $("list").offsetTop - $("top").offsetHeight : 0, behavior: calm.matches ? "auto" : "smooth" }); };
$("f").onsubmit = $("f2").onsubmit = submit;
document.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { touched = true; go(b.dataset.q); }));

/* ---------- choosing a compass ---------- */
const pick = async (k) => {
  if (!LIST.some((x) => x[0] === k)) k = LIST[0][0];
  if (name === k) return; name = k; const { default: create } = await import(`./v/${k}.js?466d67ee`); if (name !== k) return;
  size(); box = { w: 1440, h: 744, phone: false }; fit(); v = create(data, box); v.setTarget(found, hits, clock - 1e6); if (!calm.matches) v.scroll(progress(), clock);
  $("key").textContent = k === "field" ? DOT.replace("Every dot", "Every small needle") : DOT;
  root.classList.toggle("flow", k === "field" || k === "astrolabe"); // these two read badly half covered, so on a phone they scroll away whole
  for (const b of $("bar").querySelectorAll("[data-v]")) { const on = b.dataset.v === k; b.setAttribute("aria-pressed", on); b.title = on ? "Play the search again" : ""; }
};
const again = () => { const q = query || DEMO; v.setTarget("34753", null, clock - 1e6); clock += 1; go(q, true); };
$("bar").innerHTML = LIST.map(([k, t]) => `<button type="button" data-v="${k}" aria-pressed="false">${t}<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2v3.2H9.8"/></svg></button>`).join("") + `<button type="button" id="slow" aria-pressed="false">Slow motion</button>`;
$("bar").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; touched = true;
  if (b.id === "slow") { speed = speed === 1 ? 0.325 : 1; b.setAttribute("aria-pressed", speed !== 1); } else if (b.dataset.v === name) again(); else location.hash = b.dataset.v; };
addEventListener("hashchange", () => pick(location.hash.slice(1)));
addEventListener("keydown", (e) => { if (e.target.tagName !== "INPUT" && !e.metaKey && !e.ctrlKey && !e.altKey && LIST[+e.key - 1]) location.hash = LIST[+e.key - 1][0]; });

/* ---------- size: a wide window shows more to the right of the 1440 drawing, a phone gets its own drawing ---------- */
function size() { dpr = Math.min(3, devicePixelRatio || 1); cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr); H = cv.clientHeight; const w = narrow.matches ? cv.clientWidth : Math.min(cv.clientWidth, 1440); left = narrow.matches ? 0 : (cv.clientWidth - w) / 2; scale = w / (narrow.matches ? 390 : 1440); }
function fit() { box.phone = narrow.matches; box.w = box.phone ? 390 : 1440; box.h = H / scale; }
new ResizeObserver(() => { size(); if (!box) return; const was = box.phone; fit(); if (was !== box.phone) { name = ""; pick(location.hash.slice(1)); } if (!miss) read(found, label()); }).observe(cv);

/* ---------- cursor and finger ---------- */
let held = null; // after a click the dial turns under a resting hand: keep the pick until the hand moves again
let spot = null, since = 0, corner = 0; // spot = where the hand was when the course under it was taken
const look = () => {
  if (!cursor || !v || held) return; const [cx, cy] = cursor; let h = v.pointer((cx - left) / scale / box.w, cy / scale / box.h, clock); if (calm.matches) v.pointer(null, null, clock);
  // The drawing leans under a resting hand: keep the course until the hand itself moves.
  if (spot && cursor[2] && h?.code !== cursor[2] && Math.hypot(cx - spot[0], cy - spot[1]) < 4) { const at = v.spot?.(cursor[2], clock); h = at ? { code: cursor[2], ...at } : h; }
  if (h?.code !== cursor[2]) { tip.classList.toggle("on", !!h && last - since > 70); since = last; spot = [cx, cy]; } else if (h && last - since > 90) tip.classList.add("on"); // a fast sweep shows no labels
  v.point(h?.code ?? null, clock); cursor[2] = h?.code; cv.style.cursor = h ? "pointer" : ""; if (!h) { tip.classList.remove("on"); if (box.phone && !miss) read(found, label()); return aimMark(found); } aimMark(h.code);
  if (box.phone) return read(h.code, "Under your finger"); const c = by[h.code]; if (tip.dataset.c !== c.code) { tip.dataset.c = c.code; tip.innerHTML = `<b>${c.code}</b>${c.title}<br><span>${facts(c)}</span>`; }
  // The label takes the corner where it covers least: never the needle or the found course, and no words if it can.
  const w = tip.offsetWidth, t = tip.offsetHeight, x = h.x * scale, y = h.y * scale, g = name === "astrolabe" ? 46 : 18, hub = HUB[name].map((n) => n * scale), f = v.spot?.(found, clock), W = cv.clientWidth - left;
  const cost = (k) => { const X = k % 2 ? x - g - w : x + g, Y = k < 2 ? y - g - t : y + g, hit = (px, py, m) => px > X - m && px < X + w + m && py > Y - m && py < Y + t + m; let n = k === corner ? -6 : 0;
    for (let i = 0; i < 24; i++) if (hit(hub[0] + ((x - hub[0]) * i) / 24, hub[1] + ((y - hub[1]) * i) / 24, 4)) n += 30;
    if (f && found !== h.code && hit(f.x * scale, f.y * scale, 14)) n += 60; if (X < 620 * scale) n += 80 + 620 * scale - X; if (X + w > W - 8) n += 200; if (Y < 6 || Y + t > H - 6) n += 200;
    const a = Math.atan2(y - hub[1], x - hub[0]), rim = RIM[name] * scale; if (hit(hub[0] + rim * Math.cos(a), hub[1] + rim * Math.sin(a), 6)) n += 20; return [n, X, Y, k]; };
  const best = [0, 1, 2, 3].map(cost).sort((a, b) => a[0] - b[0])[0]; corner = best[3]; tip.style.transform = `translate(${Math.round(best[1] + left - hero.offsetLeft)}px,${Math.round(best[2])}px)`;
};
const leave = () => { held = spot = null; if (!cursor) return; cursor = null; v?.pointer(null, null, clock); v?.point(null, clock); tip.classList.remove("on"); aimMark(found); if (!miss) read(found, label()); };
const choose = (code) => { if (!code) return; touched = true; found = picked = code; if (hits && !hits.length) hits = null; v.setTarget(code, hits, clock); read(code, "You picked"); aimMark(code); fill(); };
$("open").onclick = () => scrollTo({ top: $("list").offsetTop - $("top").offsetHeight, behavior: calm.matches ? "auto" : "smooth" });
const place = (e) => { if (held && Math.hypot(e.clientX - held[0], e.clientY - held[1]) < 8) return; held = null; const b = cv.getBoundingClientRect(); cursor = [e.clientX - b.x, e.clientY - b.y, cursor?.[2]]; moved = last; };
let press = null; // a finger: sideways or resting = look around, up or down = the page scrolls
cv.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") return place(e); if (!press || press.id !== e.pointerId) return; if (!press.on && Math.abs(e.clientX - press.x) < 6) return; press.on = true; place(e); });
cv.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch" || press) return; press = { id: e.pointerId, x: e.clientX, on: false, wait: setTimeout(() => { if (press) { press.on = true; place(e); } }, 130) }; });
const lift = (e) => { if (press?.id !== e.pointerId) return; clearTimeout(press.wait); press = null; if (e.type === "pointerup") { place(e); look(); const c = cursor?.[2]; cursor = null; v.pointer(null, null, clock); choose(c); } else leave(); };
cv.addEventListener("pointerup", (e) => (e.pointerType === "touch" ? lift(e) : null)); cv.addEventListener("pointercancel", lift);
cv.addEventListener("click", (e) => { if (e.pointerType === "touch") return; place(e); look(); if (!cursor[2]) return; choose(cursor[2]); held = [e.clientX, e.clientY]; v.point(null, clock); tip.classList.remove("on"); });
cv.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") leave(); });
// A course in the list turns the compass and the small one in the header.
$("cells").addEventListener("pointerover", (e) => { const c = e.pointerType === "touch" ? null : e.target.closest(".cell")?.dataset.c; if (c) { v.point(c, clock); aimMark(c); } });
$("cells").addEventListener("pointerleave", () => { v.point(null, clock); aimMark(found); });

/* ---------- scroll ---------- */
const progress = () => Math.min(1, Math.max(0, scrollY / H));
addEventListener("scroll", () => {
  const p = progress(); if (!calm.matches) v?.scroll(p, clock); moved = last; root.classList.toggle("past", box?.phone ? $("f").getBoundingClientRect().bottom < $("top").offsetHeight : p > 0.62); if (p > 0.02) touched = true;
  if (box?.phone && p === 1 && !matchMedia("(hover:hover)").matches) { const y = innerHeight * 0.42; let b = null, d0 = 1e9; for (const a of $("cells").children) { const r = a.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - y); if (d < d0) { d0 = d; b = a; } } if (b) aimMark(b.dataset.c); }
}, { passive: true });

/* ---------- frames ---------- */
const frame = (t) => {
  clock += Math.min(64, t - last) * speed; last = t; if (cursor && t - moved < 900) look(); // the drawing may still move under a resting cursor
  if (v && cv.width && scrollY < H + 4) { const s = scale * dpr; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(s, 0, 0, s, left * dpr, 0); ctx.save(); v.draw(ctx, calm.matches ? clock + 1e6 : clock); ctx.restore(); }
  requestAnimationFrame(frame);
};
// The labels are drawn once per frame, so give the letters a moment; after that the drawing starts without them and they appear in the next frame.
await Promise.race([Promise.all(['400 12px "Hanken Grotesk"', '600 12px "Hanken Grotesk"', '700 12px "Hanken Grotesk"', '600 20px "Familjen Grotesk"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 400))]);
size(); fill(); await pick(location.hash.slice(1)); read(found, label()); aimMark(found); root.dataset.ready = "1";
requestAnimationFrame((t) => { last = t; frame(t); });
for (const e of [$("q"), $("q2")]) e.addEventListener("focus", () => (touched = true));
cv.addEventListener("pointerdown", () => (touched = true));
setTimeout(() => { if (!touched) go(DEMO, true); }, 1300);
// On a phone nothing says the dial can be touched, so the needle visits two more matches by itself, once.
if (narrow.matches && !calm.matches) [1, 2, 0].forEach((i, k) => setTimeout(() => { if (!touched && scrollY < 20 && hits?.length > 2) { v.point(i ? hits[i] : null, clock); aimMark(hits[i]); read(hits[i], i ? `Match ${i + 1} of ${hits.length}` : label()); } else if (k) { v.point(null, clock); } }, 3500 + k * 520));
