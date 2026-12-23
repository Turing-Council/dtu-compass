// Writes the CSS token file for the code handoff from tokens.mjs. Run: node css.mjs <out.css>
import { writeFileSync } from "node:fs";
import { TOKENS, ALIAS, VALUES } from "./tokens.mjs";

const cssVar = Object.fromEntries(TOKENS.map(([n, v]) => [n, v]));
const low = (h) => h.toLowerCase();
const groups = { surface: "Surfaces", text: "Text", press: "Press: what you can press and where you are", focus: "Focus", line: "Lines", good: "Good and information (blue)", bad: "Bad or heavy (orange). Red is never bad news", check: "Warnings you can live with (yellow)", star: "Stars", data: "Numbers", scale: "Answer scale, from worst to best", degree: "Parts of the degree", shadow: "Shadow colours, used by --shadow-low/mid/high" };
const line = (p, n) => (ALIAS[n] ? `  ${cssVar[n]}: var(${cssVar[ALIAS[n]]});` : `  ${cssVar[n]}: light-dark(${low(VALUES[`${p} light`][n])}, ${low(VALUES[`${p} dark`][n])});`);

let last = "", main = [];
for (const [n, , , why] of TOKENS) {
  const g = n.split("/")[0];
  if (g !== last) main.push(`${last ? "\n" : ""}  /* ${groups[g]} */`);
  last = g;
  main.push(`${line("Campus", n)} /* ${why} */`);
}
const palette = (p) => {
  const id = p.toLowerCase(), sel = `[data-palette="${id}"]`;
  const diff = TOKENS.map(([n]) => n).filter((n) => !ALIAS[n] && ["light", "dark"].some((m) => VALUES[`${p} ${m}`][n] !== VALUES[`Campus ${m}`][n]));
  return `${sel},\n${sel} .scheme-light,\n${sel} .scheme-dark {\n${diff.map((n) => line(p, n)).join("\n")}\n}`;
};
const rem = (px) => `${+(px / 16).toFixed(4)}rem`;
// A text size may not share its name with a colour: Tailwind would then build only the colour (check-css.mjs tests it).
// name: phone size, phone line, desktop size, desktop line, letter spacing em, weight
const TYPE = [
  ["display", 44, 46, 72, 72, -0.025, 600], ["title", 30, 36, 40, 48, -0.015, 600], ["section", 24, 30, 28, 36, -0.01, 600], ["card-title", 20, 26, 22, 28, -0.005, 600],
  ["number", 24, 30, 30, 36, -0.02, 600], ["number-sm", 19, 26, 22, 28, -0.01, 600], ["course", 17, 24, 17, 24, 0, 600], ["control-lg", 16, 24, 17, 24], ["control", 16, 22, 15, 20],
  ["body", 15, 22, 15, 22], ["button", 15, 20, 15, 20, 0, 600], ["detail", 14, 20, 14, 20], ["small", 13, 18, 13, 18], ["tiny", 12, 16, 12, 16], ["code", 13, 20, 13, 20],
];
const typeBase = TYPE.map(([n, s, l, , , ls, w]) => [`  --text-${n}: ${rem(s)};`, `  --text-${n}--line-height: ${rem(l)};`, ls ? `  --text-${n}--letter-spacing: ${ls}em;` : "", w ? `  --text-${n}--font-weight: ${w};` : ""].filter(Boolean).join("\n")).join("\n");
const bigger = TYPE.filter(([n, s, l, S, L]) => (s !== S || l !== L) && !n.startsWith("control")).map(([n, , , S, L]) => `    --text-${n}: ${rem(S)};\n    --text-${n}--line-height: ${rem(L)};`).join("\n");

const out = `/*
 * DTU Compass redesign: every colour, size, shadow and text size of the Figma file, ready for the code.
 * Made from the Figma variables on 23 December 2026. Nothing imports this file yet.
 *
 * How to use it:
 * 1. Copy it to web/app/tokens.css and import it in globals.css, after the other imports.
 * 2. In globals.css delete the two blocks with colour values (keep color-scheme: it says light until the dark theme
 *    ships, see the code handoff), the two @theme blocks and the utility label-mono. Everything else there can stay.
 * 3. The block "Old names" at the end keeps pages alive that are not rebuilt yet. Delete a line when its last use is gone.
 *
 * Theme: html[data-theme] as today. Palette: html[data-palette="evergreen|signal|harbour|plum"], nothing for Campus.
 * Fonts: load Inter as --font-inter and Outfit as --font-outfit in app/layout.tsx, in place of Poppins. JetBrains Mono
 * stays, for code text only.
 */

/* Declared on every scheme root, because the build turns light-dark() into variables per element. */
:root,
.scheme-light,
.scheme-dark {
${main.join("\n")}

  /* Names shadcn/ui expects */
  --card-foreground: var(--foreground);
  --popover: var(--card);
  --popover-foreground: var(--foreground);
  --secondary: var(--muted);
  --accent-foreground: var(--foreground);
  --destructive: var(--bad);
}

/* Other palettes: only what differs from Campus */
${["Evergreen", "Signal", "Harbour", "Plum"].map(palette).join("\n")}

/* Sizes. Phone first. Everything grows once, at 1024 px. Only the space at the sides has more steps: 16 px, 32 from 768,
   80 from 1280 (Figma: Foundations, Widths and layouts). */
:root {
  --radius: 0.625rem;
  --header-height: 3.5rem;
  --gutter: 1rem;
  --page-end: 2.5rem;
  --card-pad: 1rem;
  --control-sm: 2.75rem;
  --control-md: 2.75rem;
  --control-lg: 3.125rem;
  --control-hero: 3.625rem;
  --checkbox: 1.5rem;
  --icon-sm: 1rem;
  --icon-md: 1.25rem;
  --icon-lg: 1.5rem;
  --duration-fast: 120ms;
  --duration-base: 180ms;
  --duration-slow: 260ms;
}
@media (width >= 48rem) {
  :root {
    --gutter: 2rem;
  }
}
@media (width >= 64rem) {
  :root {
    --header-height: 4.5rem;
    --page-end: 4.5rem;
    --card-pad: 1.25rem;
${bigger}
  }
}
@media (width >= 80rem) {
  :root {
    --gutter: 5rem;
  }
}
/* Buttons and fields get smaller only where there is a mouse: a tablet keeps 44 px for fingers. */
@media (width >= 64rem) and (pointer: fine) {
  :root {
    --control-sm: 2.25rem;
    --control-md: 2.5rem;
    --control-lg: 3rem;
    --control-hero: 4rem;
    --checkbox: 1.25rem;
    --text-control: 0.9375rem;
    --text-control--line-height: 1.25rem;
    --text-control-lg: 1.0625rem;
  }
}

/* Text sizes: text-display, text-title, text-body, … Add every name to \`cn\` in lib/utils.ts.
   text-code goes with font-mono, only for addresses, commands, formulas and tokens. */
@theme {
${typeBase}

  --container-content: 80rem;
  --container-reading: 42.5rem;

  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --default-transition-timing-function: var(--ease-out);
}

@theme inline {
  --font-sans: var(--font-inter, Arial), Arial, sans-serif;
  --font-heading: var(--font-outfit, Arial), Arial, sans-serif;
  --font-mono: var(--font-jetbrains-mono), ui-monospace, monospace;

  --radius-xs: 0.25rem;
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: var(--radius);
  --radius-xl: 0.75rem;
  --radius-2xl: 0.875rem;
  --radius-full: 9999px;

  /* Only things that float above the page have a shadow. */
  --shadow-low: 0 6px 20px var(--shadow-ink-1);
  --shadow-mid: 0 10px 30px var(--shadow-ink-2);
  --shadow-high: 0 24px 60px var(--shadow-ink-3);

${[...TOKENS.map(([, v]) => v).filter((v) => !v.startsWith("--shadow-ink")), "--card-foreground", "--popover", "--popover-foreground", "--secondary", "--accent-foreground", "--destructive"].map((v) => `  --color-${v.slice(2)}: var(${v});`).join("\n")}
}

/* Old names, so pages that are not rebuilt yet keep working. Delete a line when its last use is gone. */
:root,
.scheme-light,
.scheme-dark {
  --glass: var(--card);
  --glass-hover: var(--card);
  --surface-raised: var(--card);
  --border-hover: var(--border-strong);
  --success: var(--good);
  --warning: var(--check);
  --error: var(--bad);
  --chart-bar: var(--chart-pass);
  --glow: var(--ring);
  --focus-shadow: transparent;
  --tc-navy: var(--foreground);
  --tc-lilac: var(--border-strong);
  --accent-hcai: var(--chart-pass);
  --accent-mmc: var(--cat-thesis);
  --accent-as: var(--cat-foundation);
  --accent-cse: var(--footer);
  /* Planned, not yet passed ECTS in today's programme ring (components/programme-ring.tsx). There are no tints any more:
     the card colour under the ring's own stripes keeps planned apart from passed (solid) and from the empty track. */
  --cat-programme-tint: var(--card);
  --cat-foundation-tint: var(--card);
  --cat-elective-tint: var(--card);
  --cat-thesis-tint: var(--card);
  --terrain-lit: light-dark(#6ba6e5, #a5cbf3);
  --terrain-shade: light-dark(#1f5288, #316baf);
  --terrain-fail-lit: light-dark(#ddd3d3, #b9aeae);
  --terrain-fail-shade: light-dark(#8c8282, #5f5757);
  --terrain-floor: light-dark(#e9e2e2, #2a2526);
  --terrain-edge: light-dark(#1a171733, #00000080);
}
@theme inline {
${["glass", "glass-hover", "surface-raised", "border-hover", "success", "warning", "error", "chart-bar", "glow", "accent-hcai", "accent-mmc", "accent-as", "accent-cse"].map((v) => `  --color-${v}: var(--${v});`).join("\n")}
  --color-lilac: var(--tc-lilac);
  --color-navy: var(--footer);

${[["h1", "title", 1], ["h2", "section", 1], ["caption", "small"], ["label", "tiny"]].map(([o, n, h]) => [`  --text-${o}: var(--text-${n});`, `  --text-${o}--line-height: var(--text-${n}--line-height);`, h ? `  --text-${o}--letter-spacing: var(--text-${n}--letter-spacing);\n  --text-${o}--font-weight: var(--text-${n}--font-weight);` : ""].filter(Boolean).join("\n")).join("\n")}

  --shadow-sm: var(--shadow-low);
  --shadow-md: var(--shadow-mid);
  --shadow-lg: var(--shadow-high);
  --shadow-float: var(--shadow-high);
}
/* Was JetBrains Mono in capitals. Now a plain small text. */
@utility label-mono {
  font-size: var(--text-tiny);
  line-height: var(--text-tiny--line-height);
}
`;
writeFileSync(process.argv[2], out);
console.log(out.split("\n").length, "lines");
