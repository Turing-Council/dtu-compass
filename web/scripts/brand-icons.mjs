// Renders the brand files (the mark's SVG masters and every icon) from the shapes in lib/brand.ts. Run
// `node scripts/brand-icons.mjs` after changing them; tests/brand-mark.test.mjs fails when a committed SVG is stale. The
// PNG files need the browser of the e2e tests (`pnpm exec playwright install chromium`, or CHROMIUM=<path>).
import { writeFileSync } from "node:fs";
import { BRAND, MARK, MARK_SMALL } from "../lib/brand.ts";

/**
 * One file as SVG. `mark` is the width of the mark in a square of `size`, `ground` the white square behind it with corners of
 * `corner`; without a ground only the inside of the ring is white, so the file works on light and dark bars.
 */
export function iconSvg({ shape = MARK, size = shape.box, mark = size, ground = false, corner = 0, ink = BRAND.ink, red = BRAND.red, disc = !ground }) {
  const c = shape.box / 2;
  const scale = mark / shape.box;
  const offset = (size - mark) / 2;
  const at = scale === 1 && offset === 0 ? "" : ` transform="translate(${offset} ${offset}) scale(${scale})"`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><title>DTU Compass</title>` +
    (ground ? `<rect width="${size}" height="${size}"${corner ? ` rx="${corner}"` : ""} fill="${BRAND.white}"/>` : "") +
    `<g${at}>` +
    (disc ? `<circle cx="${c}" cy="${c}" r="${shape.disc}" fill="${BRAND.white}"/>` : "") +
    `<circle cx="${c}" cy="${c}" r="${shape.ring.r}" fill="none" stroke="${ink}" stroke-width="${shape.ring.width}"/>` +
    `<path d="${shape.red}" fill="${red}"/><path d="${shape.dark}" fill="${ink}"/></g></svg>\n`
  );
}

/** SVG files, by path from web/. */
export const SVGS = {
  "../assets/brand/dtu-compass-mark.svg": iconSvg({}),
  "../assets/brand/dtu-compass-mark-on-dark.svg": iconSvg({ ink: BRAND.white, red: BRAND.redOnDark, disc: false }),
  "app/icon.svg": iconSvg({ shape: MARK_SMALL }),
};

/** PNG files, by path from web/. The sizes are the drawing's: the maskable ring stays inside the safe circle of 409 px. */
export const PNGS = {
  "app/apple-icon.png": { size: 180, mark: 132, ground: true },
  "public/icon-192.png": { size: 192, mark: 144, ground: true, corner: 38 },
  "public/icon-512.png": { size: 512, mark: 384, ground: true, corner: 102 },
  "public/icon-maskable-512.png": { size: 512, mark: 352, ground: true },
};

/** favicon.ico: the small mark up to 32 px, the mark itself at 48. */
export const FAVICON = [
  { shape: MARK_SMALL, size: 16 },
  { shape: MARK_SMALL, size: 32 },
  { size: 48, mark: 54 }, // 54: the ring fills the file
];

/** An .ico holding PNG images. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const page = await browser.newPage();
  const png = async (icon) => {
    await page.setViewportSize({ width: icon.size, height: icon.size });
    await page.setContent(`<style>html,body{margin:0;background:none}svg{display:block}</style>${iconSvg(icon)}`);
    return page.screenshot({ omitBackground: true });
  };
  const write = (path, data) => writeFileSync(new URL(`../${path}`, import.meta.url), data);
  for (const [path, svg] of Object.entries(SVGS)) write(path, svg);
  for (const [path, icon] of Object.entries(PNGS)) write(path, await png(icon));
  const images = [];
  for (const icon of FAVICON) images.push({ size: icon.size, png: await png(icon) });
  write("app/favicon.ico", ico(images));
  await browser.close();
}
