// Manual helper, not a test: the pictures of docs/design/README.md. Each page on a computer in the light theme and on a phone
// in the dark one, as they look when they open.
// Usage: node e2e/screenshots.mjs <base-url> <out-dir> [name ...], with the site running against e2e/mock-api.ts: its courses are
// fictional (their codes start with 00), so no invented number stands next to a real course.
import { chromium } from "@playwright/test";
import { AUTUMN, item, planOf, SPRING, YEAR } from "./plan-helpers.ts";

const [base = "http://localhost:3200", out = "/tmp/shots", ...wanted] = process.argv.slice(2);
const SIZES = [
  { size: "1440-light", colorScheme: "light", viewport: { width: 1440, height: 900 } },
  { size: "390-dark", colorScheme: "dark", viewport: { width: 390, height: 844 } },
];
const plan = planOf("My bachelor", [item("00101"), item("00102"), item("00700"), item("00120"), item("00999", `${YEAR + 1}-jan`), item("00110", SPRING), item("00105", SPRING)]);
const plans = JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", versions: [{ plan, label: "", at: 1 }], cursor: 0 }] });

/** `phone`: another address on the phone. `keep`: what the browser has stored. `act`: what is pressed before the picture. */
const SHOTS = [
  { name: "home", path: "/" },
  { name: "search", path: "/search?period=autumn&level=BSc" },
  { name: "course", path: "/course/00105" },
  { name: "compare", path: "/compare?c=00105,00110,00120" },
  { name: "plan", path: "/plan", keep: { plans } },
  { name: "timetable", path: `/plan?view=timetable&term=autumn-${AUTUMN.slice(0, 4)}`, keep: { plans } },
  {
    name: "assistant",
    path: "/course/00105",
    session: "assistant",
    act: async (page) => {
      await page.locator('button[aria-controls="assistant-panel"]').click();
      await page.getByRole("textbox", { name: "Your question" }).fill("Is it hard?");
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: /^00105/ }).last().waitFor();
    },
  },
  { name: "methodology", path: "/methodology", phone: "/da/methodology" },
];

const browser = await chromium.launch();
for (const { name, path, phone, keep = {}, session, act } of SHOTS.filter((s) => !wanted.length || wanted.includes(s.name)))
  for (const { size, ...look } of SIZES) {
    const context = await browser.newContext({ ...look, deviceScaleFactor: 2 });
    if (session) await context.addCookies([{ name: "dtuca_session", value: session, url: base }]);
    await context.addInitScript((kept) => Object.entries(kept).forEach(([k, v]) => localStorage.setItem(k, v)), keep);
    const page = await context.newPage();
    page.on("pageerror", (e) => console.log(`${name} ${size}: ${e.message}`));
    await page.goto(base + (size.startsWith("390") ? (phone ?? path) : path), { waitUntil: "networkidle" });
    await act?.(page);
    await page.waitForTimeout(800); // what fades in has arrived
    await page.screenshot({ path: `${out}/${name}-${size}.png` });
    await context.close();
  }
await browser.close();
