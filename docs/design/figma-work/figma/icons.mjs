// Turns the lucide icons the app already ships into one compact JSON: name -> inner SVG.
import { readFileSync, writeFileSync } from "node:fs";
const dir = "web/node_modules/lucide-react/dist/esm/icons/";
const names = "search bookmark user plus check x chevron-down chevron-right chevron-left chevron-up arrow-right arrow-left arrow-up-right share calendar calendar-plus triangle-alert sliders-horizontal arrow-up-down arrow-left-right ellipsis star info undo-2 clock globe sun moon monitor pencil trash-2 link copy download upload menu lock message-square grip-vertical refresh-cw log-out key-round corner-down-left history wifi-off flag minus loader-circle circle-alert circle-check shuffle list layout-grid book-open arrow-up mail".split(" ");
const load = (n) => { const src = readFileSync(dir + n + ".mjs", "utf8"); const m = src.match(/const __iconData = (\{[\s\S]*?\n\});/); if (m) return eval("(" + m[1] + ")"); const a = src.match(/from '\.\/([\w-]+)\.mjs'/); console.error("alias", n, "->", a?.[1]); return load(a[1]); };
const out = {};
for (const n of names) out[n] = load(n).node.map(([t, a]) => `<${t} ${Object.entries(a).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
writeFileSync("icons.json", JSON.stringify(out)); console.log(Object.keys(out).length, JSON.stringify(out).length); console.log(JSON.stringify(out));
