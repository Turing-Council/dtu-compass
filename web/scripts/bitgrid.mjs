// Renders the decorative bit-grid strips to static SVG files in public/brand/, so pages reference a
// cached file instead of inlining hundreds of <rect>s. Run `node scripts/bitgrid.mjs` after changing
// this file; tests/bitgrid.test.mjs fails when the committed files are stale.
import { writeFileSync } from "node:fs";

/** Five intensity levels per study line, 0 to 4 (brand book, 06-pattern). */
export const RAMPS = {
  hcai: ["#17225D", "#533046", "#8C4840", "#C55F3A", "#FC7634"],
  mmc: ["#17225D", "#291563", "#441A72", "#5F1F80", "#79238E"],
  as: ["#17225D", "#0C4D5F", "#12796B", "#19A677", "#1FD082"],
  cse: ["#17225D", "#111E81", "#1B29A4", "#2534C8", "#2F3EEA"],
};
export const ROWS = [3, 4];
export const CELL = 10;
const STEP = CELL * 1.25; // gap = cell / 4
const COLS = 48; // tile width 600 px; repeats horizontally

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function bitgridSvg(line, rows) {
  const rand = mulberry32(25 + Object.keys(RAMPS).indexOf(line));
  const ramp = RAMPS[line];
  let rects = "";
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < rows; y++) {
      const level = Math.min(4, Math.floor(rand() ** 2.2 * 5)); // mostly dim, a few bright bits
      rects += `<rect x="${x * STEP}" y="${y * STEP}" width="${CELL}" height="${CELL}" rx="2" fill="${ramp[level]}"/>`;
    }
  }
  // Width includes the trailing gap so tiles repeat without a seam; height omits the last gap.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${COLS * STEP}" height="${rows * STEP - CELL / 4}"><rect width="100%" height="100%" fill="#030F4F"/>${rects}</svg>\n`;
}

export const fileName = (line, rows) => `bitgrid-${line}-${rows}.svg`;

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const line of Object.keys(RAMPS)) {
    for (const rows of ROWS) {
      writeFileSync(new URL(`../public/brand/${fileName(line, rows)}`, import.meta.url), bitgridSvg(line, rows));
    }
  }
}
