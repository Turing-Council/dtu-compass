// Manual helper, not a test: full-page screenshots of the key routes at 375 and 1440 px, light and dark.
// Usage: [SESSION=1] node e2e/screenshots.mjs <base-url> <out-dir> [route ...]  (SESSION=1: the mock API's signed-in cookie, for /account and /approvals)
import { chromium } from "@playwright/test";

const [base = "http://localhost:3200", out = "/tmp/shots", ...given] = process.argv.slice(2);
const routes = given.length ? given : ["/", "/search?q=algorithms", "/course/00105", "/connect"];
const browser = await chromium.launch();
for (const scheme of ["light", "dark"]) {
  for (const width of [375, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: width < 768 ? 812 : 900 }, colorScheme: scheme });
    if (process.env.SESSION) await context.addCookies([{ name: "dtuca_session", value: "mock", url: base }]);
    const page = await context.newPage();
    for (const route of routes) {
      await page.goto(base + route, { waitUntil: "networkidle" }); // client-loaded parts too (/discover results)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) console.log(`horizontal scroll: ${route} at ${width} px (${overflow} px)`);
      const name = route.replace(/^\/$/, "/home").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
      await page.screenshot({ path: `${out}/${name}-${width}-${scheme}.png`, fullPage: true });
    }
    await context.close();
  }
}
await browser.close();
