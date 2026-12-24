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
    await page.getByRole("button", { name: "Start from this" }).waitFor();
    await shot("empty");
    const year = new Date().getFullYear() + 1;
    const items = [["00101", `${year}-autumn`], ["00102", `${year}-autumn`], ["00700", `${year}-autumn`], ["00120", `${year}-autumn`], ["00110", `${year + 1}-spring`]];
    const plan = { title: "First year", start_term: `${year}-autumn`, ects_target: 30, items: items.map(([code, start_term], n) => ({ item_id: `i${n}`, code, start_term, status: "planned" })) };
    await page.evaluate((v) => localStorage.setItem("plans", v), JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", versions: [{ plan, label: "seed", at: 1 }], cursor: 0 }] }));
    await page.reload();
    await page.getByText("Two courses at the same time").first().waitFor();
    await shot("semesters");
    await page.goto(`${base}/plan?view=timetable&term=autumn-${year}`);
    await page.getByText("Two courses at the same time").first().waitFor();
    await shot("timetable");
    await page.goto(`${base}/course/00105`);
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await shot("course");
    await page.close();
  }
}
await browser.close();
