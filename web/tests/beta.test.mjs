// The Beta tag (UX-06) and its one switch, `BETA` in lib/beta.ts. The parts are run for real, with the switch on and off;
// what they stand on (popover, link, page frame) is a stand-in that shows its text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import ts from "typescript";
import * as beta from "../lib/beta.ts";
import { makeI18n } from "../lib/i18n.ts";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** Runs a server component's file, with stand-ins for what it imports from the project. */
function load(path, on, locale) {
  const parts = {
    "@/lib/beta": { ...beta, BETA: on },
    "@/lib/i18n-server": { getI18n: async () => makeI18n(locale) },
    "@/lib/seo": {},
    "@/components/info-popover": { InfoPopover: ({ label, aria, trigger, children }) => h("div", null, h("button", { "aria-label": aria }, trigger), h("p", null, label), children) },
    "@/components/ui/text-link": { TextLink: ({ href, children }) => h("a", { href }, children) },
    "@/components/go-link": { GoLink: ({ to }) => h("a", { href: to[0] }, to[1]) },
    "@/components/info-page": { InfoPage: ({ parts, children }) => h("main", null, parts.map((p) => h("a", { key: p.id, href: `#${p.id}` }, p.title)), children) },
    "@/components/text-section": { TextSection: ({ id, title, paras, children }) => h("section", { id }, title, paras, children) },
  };
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const file = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => parts[name] ?? require(name), file, file.exports);
  return file.exports;
}

const TAG = "components/beta-tag.tsx";
const HELP = "app/(site)/help/page.tsx";

test("on: the tag, its box with a link to the Help page, and the part there, in both languages", async () => {
  for (const locale of ["en", "da"]) {
    const i18n = makeI18n(locale);
    const { BetaButton, BetaTag } = load(TAG, true, locale);
    assert.match(renderToStaticMarkup(h(BetaTag, { text: i18n.t.beta.tag, on: "footer" })), /role="img" aria-label="Beta".*>Beta<\/text>/);
    const box = renderToStaticMarkup(h(BetaButton, { i18n }));
    assert.ok(i18n.t.beta.ask.startsWith(i18n.t.beta.tag), "the name starts with the word you see (WCAG 2.5.3)");
    for (const text of [`aria-label="${i18n.t.beta.ask}"`, i18n.t.beta.title, i18n.t.beta.text, `href="${i18n.href("/help#beta")}"`]) assert.ok(box.includes(text), text);
    const help = renderToStaticMarkup(await load(HELP, true, locale).default());
    assert.ok(help.includes('href="#beta"') && help.includes('id="beta"'));
  }
});

test("off: no tag, no box and no part on the Help page, and nothing else there changes", async () => {
  const i18n = makeI18n("en");
  const { BetaButton, BetaTag } = load(TAG, false, "en");
  assert.equal(renderToStaticMarkup(h(BetaTag, { text: "Beta" })) + renderToStaticMarkup(h(BetaButton, { i18n })), "");
  const [on, off] = await Promise.all([true, false].map(async (b) => renderToStaticMarkup(await load(HELP, b, "en").default())));
  assert.doesNotMatch(off, /beta/i);
  assert.equal(on.replace(/<a href="#beta">.*?<\/a>/, "").replace(/<section id="beta">.*?<\/section>/, ""), off);
});

test("the share image of a course asks the same switch", () => {
  const image = read("app/(site)/course/[code]/opengraph-image.tsx");
  assert.match(image, /\{BETA && \(/);
  assert.equal(image.match(/Beta</g).length, 1);
});

test("the scale rests with a long tick at the red mark, before and after it glides; the style sheet moves it as far", () => {
  const { long, mark } = beta.BETA_PLATE;
  const [, left, width] = /^M([\d.]+) 0h([\d.]+)l/.exec(mark);
  const tip = Number(left) + Number(width) / 2;
  const at = [...long.matchAll(/M(-?[\d.]+) /g)].map((m) => Number(m[1]));
  assert.ok(at.includes(tip) && at.includes(tip - beta.BETA_GLIDE));
  const moves = [...read("app/motion.css").matchAll(/\.beta-scale \{\s*transform: translateX\((\d+)px\)/g)].map((m) => Number(m[1]));
  assert.deepEqual(moves, [beta.BETA_GLIDE, beta.BETA_GLIDE]);
});
