// Writes docs/design/2026-12-23-figma-map.md from components.json and screens.json, the two exports next to this file.
// Run (from any folder): node docs/design/figma-work/figma/export/map.mjs
// New exports: replace the two JSON files (same shape, pull.mjs shows it), then run again.
import { readFileSync, writeFileSync } from "node:fs";
const here = (f) => new URL(f, import.meta.url); // paths count from this file, not from where node is started
const comps = JSON.parse(readFileSync(here("components.json"))), screens = JSON.parse(readFileSync(here("screens.json")));
const TAG = /^(After launch|Launch if there is time|Launch)/;
// An address counts only right after the launch tag. An address later in a note is where something on the screen leads.
const address = (note) => {
  const rest = note.replace(TAG, "").replace(/^[^·/]*·\s*/, "").replace(/^\s*(?:route\s+)?/, "");
  return (rest.match(/^\/search\?q=[^·]*?(?= ·)|^\/\S*/)?.[0] ?? "").replace(/[.,]+$/, "");
};
const NONE = "opens on top of a page";
// The thesis is for launch, but the server has to learn it first.
const when = (note) => (/^Launch, the thesis needs work on the server/.test(note) ? "Launch, after work on the server" : note.match(TAG)?.[1] ?? "?");
// This repo is public: the map gives layer ids, never the address of our file.
const link = (id) => "`" + id + "`", esc = (s) => s.replace(/\|/g, " / ");
const order = ["Find courses", "Course page", "Compare and saved", "Planner", "Info pages", "Account and assistant"];
let out = `# Figma map: screens and components

Made from the Figma file by script on 23 December 2026. Read [the code handoff notes](2026-12-23-code-handoff.md) first.
How to open one: ask the team for the address of our Figma file, then put \`?node-id=\` and the number after it
(\`106:14695\` becomes \`?node-id=106-14695\`).
Every screen has a note above it in Figma: what happens on a press, what is saved, what a screen reader hears.
Every component has a description in Figma with the same file name as here.
The address is the one the note gives right after its launch tag. "${NONE}" means the note gives none there: a window,
sheet or menu, or a page without a fixed address (page not found, site unavailable, something broke).

## Screens

`;
let total = 0;
for (const p of order) {
  const s = screens[p], rows = new Map();
  for (const [sec, name, id, note] of s.rows) { total++; const r = rows.get(name) ?? { d: "", p: "", url: "", tag: "" }; r[sec.startsWith("Phone") ? "p" : "d"] = link(id); r.tag ||= when(note); r.url ||= address(note); r.none = /no address, a reference/.test(note) ? "a list for developers, not a page" : NONE; rows.set(name, r); }
  const tags = new Set([...rows.values()].map((r) => r.tag));
  out += `### ${p} (${s.rows.length} screens, page ${link(s.pageId)})\n\n${tags.size === 1 ? `All: **${[...tags][0]}**.\n\n` : ""}| Screen | Desktop | Phone | Address |${tags.size > 1 ? " When |" : ""}\n|---|---|---|---|${tags.size > 1 ? "---|" : ""}\n`;
  for (const [n, r] of rows) out += `| ${n} | ${r.d} | ${r.p} | ${r.url ? "`" + r.url + "`" : r.none} |${tags.size > 1 ? ` ${r.tag} |` : ""}\n`;
  out += "\n";
}
for (const p of ["Danish and small screens", "Dark"]) {
  const s = screens[p]; total += s.rows.length;
  out += `### ${p} (${s.rows.length} screens, page ${link(s.pageId)})\n\nCopies of screens above, to check long words, narrow windows and dark colours. Nothing new to build.\n\n| Screen | Layer | Shown as |\n|---|---|---|\n`;
  for (const [sec, name, id] of s.rows) out += `| ${name} | ${link(id)} | ${sec} |\n`;
  out += "\n";
}
out += `## Components\n\n${comps.length} components on the page Components. "new" means that the file does not exist yet. The variants are the props.\n\n`;
for (const g of ["Brand", "Actions", "Inputs", "Navigation", "Messages and windows", "Courses and data", "Compass", "Menus", "Page parts", "Planner", "Account and assistant"]) {
  out += `### ${g}\n\n| In Figma | Layer | Variants | Can be set | File in web/ |\n|---|---|---|---|---|\n`;
  for (const [n, id, , count, vars, props, code] of comps.filter((c) => c[2] === g)) out += `| ${n} | ${link(id)} | ${count > 1 ? `${count}: ${esc(vars.replace(/=/g, ": ").replace(/\|/g, ", "))}` : "1"} | ${props} | ${code} |\n`;
  out += "\n";
}
const missing = comps.filter((c) => !["Brand", "Actions", "Inputs", "Navigation", "Messages and windows", "Courses and data", "Compass", "Menus", "Page parts", "Planner", "Account and assistant"].includes(c[2])); if (missing.length) console.log("no board", missing.map((m) => [m[0], m[2]]));
writeFileSync(here("../../../2026-12-23-figma-map.md"), out);
console.log(total, "screens", out.length, "chars");
