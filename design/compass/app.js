import create from "./compass.js";
// compass.js: create(data) -> { setTarget(code, matches, now), draw(ctx, now), pointer?(x, y, now) }.
const DOT = "Every dot is a course students have rated. Its direction is the department, and the further out it sits, the heavier the workload. On the dashed ring, it is what students expected.";
// Codes the catalogue's own search returns for this sentence, best first.
const ML = ["02451", "02477", "02460", "02463", "02195", "02501", "02465", "02510", "30760", "62533"];
const DAY = { "1A": "Mon 8–12", "2A": "Mon 13–17", "3A": "Tue 8–12", "4A": "Tue 13–17", "5A": "Wed 8–12", "5B": "Wed 13–17", "2B": "Thu 8–12", "1B": "Thu 13–17", "4B": "Fri 8–12", "3B": "Fri 13–17" };
const $ = (id) => document.getElementById(id), hero = $("hero"), cv = $("stage"), ctx = cv.getContext("2d"), calm = matchMedia("(prefers-reduced-motion: reduce)");
const data = await (await fetch("data.json")).json(), by = Object.fromEntries(data.courses.map((c) => [c.code, c]));
let v, clock = 0, last = 0, speed = 1, query = "";

const find = (q) => {
  if (!q) return null;
  if (/^machine learning/.test(q)) return ML.filter((c) => by[c]);
  const spring = /spring/.test(q), pool = data.courses.filter((c) => !spring || /spring/i.test(c.term ?? "")).sort((a, b) => b.students - a.students);
  if (/light/.test(q)) return pool.filter((c) => c.w < 2.6).map((c) => c.code);
  const w = q.replace(/something with |in autumn|in spring/g, "").replace(/s$/, "").split(/\s+/).filter(Boolean);
  return pool.filter((c) => w.every((x) => (c.code + " " + c.title).toLowerCase().includes(x))).map((c) => c.code);
};
const read = (code, n) => {
  const c = by[code], when = DAY[c.slots?.slice(1)];
  $("n").textContent = n > 1 ? `Best of ${n} matches` : n ? "Found" : "Pointing at"; $("code").textContent = code; $("title").textContent = c.title;
  $("meta").textContent = `${[(c.term ?? "").replace(/^./, (x) => x.toUpperCase()), when].filter(Boolean).join(", ")}. Workload ${c.w.toFixed(1)}/5${c.avg == null ? "" : `, average ${c.avg.toFixed(1)}`}.`;
};
const go = (q) => {
  query = q.trim().toLowerCase(); const m = find(query);
  if (m && !m.length) { $("n").textContent = `No course matches “${q.trim()}”`; return; }
  v.setTarget(m ? m[0] : "34753", m, clock); read(m ? m[0] : "34753", m?.length);
};
const start = () => {
  v = create(data); read("34753");
  $("key").textContent = DOT.replace("Every dot", "Every small needle");
};
$("f").onsubmit = (e) => { e.preventDefault(); go($("q").value); };
document.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { $("q").value = b.dataset.q; go(b.dataset.q); }));
const again = () => { const q = query || "machine learning in spring"; v.setTarget("34753", null, clock - 1e6); $("q").value ||= q; clock += 1; go(q); };
$("again").onclick = again;
$("slow").onclick = (e) => { speed = speed === 1 ? 0.25 : 1; e.currentTarget.setAttribute("aria-pressed", speed !== 1); };
// The drawing is 1440 x 744. A narrow screen shows its right 800 only, under the text.
const view = () => (cv.clientWidth && getComputedStyle(cv).position === "relative" ? [640, 800] : [0, 1440]);
const size = () => { const d = Math.min(3, devicePixelRatio || 1); cv.width = Math.round(cv.clientWidth * d); cv.height = Math.round(cv.clientHeight * d); };
const watch = new ResizeObserver(size); watch.observe(cv); size();
hero.onpointermove = (e) => { if (e.pointerType === "touch") return; const b = cv.getBoundingClientRect(), [x, w] = view(); v?.pointer?.((x + ((e.clientX - b.x) / b.width) * w) / 1440, (e.clientY - b.y) / b.height, clock); };
hero.onpointerleave = () => v?.pointer?.(null, null, clock);
const frame = (t) => {
  clock += Math.min(64, t - last) * speed; last = t;
  if (v && cv.width) { const [x, w] = view(), s = cv.width / w; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(s, 0, 0, s, -x * s, 0); ctx.save(); v.draw(ctx, calm.matches ? clock + 1e6 : clock); ctx.restore(); }
  requestAnimationFrame(frame);
};
start(); requestAnimationFrame((t) => { last = t; frame(t); });
setTimeout(() => { if (!query) { $("q").value = "machine learning in spring"; go("machine learning in spring"); } }, 1400);
