// Manual helper, not a test: screenshots of the planner's states at 375 and 1440 px, light and dark.
// Usage: node e2e/plan-shots.mjs <base-url> <out-dir>
import { chromium } from "@playwright/test";

const [base = "http://localhost:3200", out = "/tmp/shots"] = process.argv.slice(2);
const browser = await chromium.launch();
for (const scheme of ["light", "dark"]) {
  for (const width of [375, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width < 768 ? 812 : 900 }, colorScheme: scheme });
    const shot = async (name) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) console.log(`horizontal scroll: ${name} at ${width} px (${overflow} px)`);
      await page.screenshot({ path: `${out}/plan-${name}-${width}-${scheme}.png`, fullPage: true });
    };
    await page.goto(`${base}/plan`);
    await page.getByRole("heading", { name: "Start a plan" }).waitFor();
    await shot("empty");
    await page.getByRole("button", { name: "Preview" }).first().click();
    await page.getByRole("button", { name: "Add as new plan" }).waitFor();
    await page.getByText(/to look at|No problems/).waitFor();
    await shot("template-preview");
    await page.getByRole("button", { name: "Add as new plan" }).click();
    await page.getByText(/to check|No clashes/).first().waitFor();
    await page.getByRole("button", { name: "Week" }).first().click();
    await page.getByRole("button", { name: /^Edit 00700/ }).first().click();
    await shot("plan");
    await page.getByRole("button", { name: "Fill this term" }).first().click();
    await page.getByText(/^Suggestions for/).waitFor();
    await page.getByRole("button", { name: /^Add 009/ }).first().waitFor();
    await shot("fill");
    await page.goto(`${base}/course/00105`);
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await shot("course");
    await page.close();
  }
}
await browser.close();
