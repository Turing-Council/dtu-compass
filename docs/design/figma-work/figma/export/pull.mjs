// Takes the last exports of components and screens out of this session's transcript, so nothing has to be typed over.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const lines = readFileSync(process.argv[2], "utf8").split("\n");
let comps, screens = {};
const texts = (v, out = []) => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach((x) => texts(x, out)); else if (v && typeof v === "object") Object.values(v).forEach((x) => texts(x, out)); return out; };
for (const l of lines) { if (!l.includes("EXPORT_")) continue; let j; try { j = JSON.parse(l); } catch { continue; } const c = j.message?.content; if (!Array.isArray(c)) continue; for (const b of c) if (b.type === "tool_result") for (const t of texts(b.content)) if (t.startsWith('{"marker":"EXPORT_')) { try { const d = JSON.parse(t); if (d.marker.startsWith("EXPORT_COMP")) comps = d.rows; else screens[d.page] = d; } catch (e) { console.log("bad", e.message); } } }
writeFileSync("components.json", JSON.stringify(comps)); writeFileSync("screens.json", JSON.stringify(screens));
console.log(comps?.length, "components;", Object.entries(screens).map(([k, v]) => k + " " + v.rows.length).join(", "));
const web = "web/";
for (const r of comps) { const m = [...r[6].matchAll(/((?:components|app|lib)\/[\w()\/\[\].-]+\.tsx?)(, new)?/g)]; for (const [, f, isNew] of m) { const has = existsSync(web + f); if (!has && !isNew) console.log("not there, not marked new:", r[0], "->", f, "|", r[6]); if (has && isNew) console.log("there already, marked new:", r[0], "->", f); } if (!m.length) console.log("no path:", r[0], r[6]); }
