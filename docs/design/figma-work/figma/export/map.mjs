// Writes docs/design/2026-12-23-figma-map.md from the exports. Run pull.mjs first, then: node map.mjs
import { readFileSync, writeFileSync } from "node:fs";
const comps = JSON.parse(readFileSync("components.json")), screens = JSON.parse(readFileSync("screens.json"));
const FILE = "https://www.figma.com/design/DLq0KMn7CnHkYqAPLe6yQg?node-id=", link = (id) => `[${id}](${FILE}${id.replace(":", "-")})`, esc = (s) => s.replace(/\|/g, " / ");
const order = ["Find courses", "Course page", "Compare and saved", "Planner", "Info pages", "Account and assistant"];
let out = `# Figma map: screens and components

Made from the Figma file by script on 23 December 2026. Read [the handoff notes](2026-12-23-figma-handoff.md) first.
Every screen has a note above it in Figma: what happens on a press, what is saved, what a screen reader hears.
Every component has a description in Figma with the same file name as here.

## Screens

`;
let total = 0;
for (const p of order) {
  const s = screens[p], rows = new Map();
  for (const [sec, name, id, note] of s.rows) { total++; const r = rows.get(name) ?? { d: "", p: "", url: "", tag: "" }; r[sec.startsWith("Phone") ? "p" : "d"] = link(id); r.tag ||= note.match(/^(After launch|Launch if there is time|Launch)/)?.[1] ?? "?"; r.url ||= (note.replace(/ below 768 px/, "").match(/(?:^|[\s(])(\/(?:[\w\[\]…-]+(?:\/[\w\[\]…-]+)*)?(?:\?[^\s·]*[^\s·.,])?(?:#[\w-]+)?)(?=[\s.,·)]|$)/) ?? [])[1] ?? ""; rows.set(name, r); }
  const tags = new Set([...rows.values()].map((r) => r.tag));
  out += `### ${p} (${s.rows.length} screens, page ${link(s.pageId)})\n\n${tags.size === 1 ? `All: **${[...tags][0]}**.\n\n` : ""}| Screen | Desktop | Phone | Address |${tags.size > 1 ? " When |" : ""}\n|---|---|---|---|${tags.size > 1 ? "---|" : ""}\n`;
  for (const [n, r] of rows) out += `| ${n} | ${r.d} | ${r.p} | ${r.url ? "`" + r.url + "`" : ""} |${tags.size > 1 ? ` ${r.tag} |` : ""}\n`;
  out += "\n";
}
out += `## Components\n\n${comps.length} components on the page Components. "new" means that the file does not exist yet. The variants are the props.\n\n`;
for (const g of ["Brand", "Actions", "Inputs", "Navigation", "Messages and windows", "Courses and data", "Compass", "Menus", "Page parts", "Planner", "Account and assistant"]) {
  out += `### ${g}\n\n| In Figma | Variants | Can be set | File in web/ |\n|---|---|---|---|\n`;
  for (const [n, id, , count, vars, props, code] of comps.filter((c) => c[2] === g)) out += `| [${n}](${FILE}${id.replace(":", "-")}) | ${count > 1 ? `${count}: ${esc(vars.replace(/=/g, ": ").replace(/\|/g, ", "))}` : "1"} | ${props} | ${code} |\n`;
  out += "\n";
}
const missing = comps.filter((c) => !["Brand", "Actions", "Inputs", "Navigation", "Messages and windows", "Courses and data", "Compass", "Menus", "Page parts", "Planner", "Account and assistant"].includes(c[2])); if (missing.length) console.log("no board", missing.map((m) => [m[0], m[2]]));
writeFileSync("docs/design/2026-12-23-figma-map.md", out);
console.log(total, "screens", out.length, "chars");
