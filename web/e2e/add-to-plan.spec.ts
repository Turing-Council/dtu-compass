import { expect, type Page, test } from "@playwright/test";

// "Add to plan" and "Report a problem" from the cards and from /compare: the same two windows as on the course page
// (CRS-03, FDB-01, PLAN-01). What the box says about a semester is in course.spec.ts.
const item = (code: string) => ({ item_id: `i-${code}`, code, start_term: "2027-spring", status: "planned" });
const plans = (...codes: string[]) =>
  JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", cursor: 0, versions: [{ label: "", at: 1, plan: { title: "My first plan", programme: null, start_term: "2026-autumn", ects_target: 30, items: codes.map(item) } }] }] });

async function open(page: Page, path: string, storage: Record<string, string>) {
  await page.clock.setSystemTime(new Date("2026-10-01T10:00:00Z"));
  await page.addInitScript((s) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, storage);
  await page.goto(path, { waitUntil: "networkidle" });
}
const codesIn = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem("plans")!).plans[0];
    return p.versions[p.cursor].plan.items.map((i: { code: string }) => i.code);
  });
const dots = (page: Page, code: string) => page.getByRole("button", { name: `More for ${code}` });
const row = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });
const box = (page: Page, name: string) => page.getByRole("dialog", { name });

const PAGES = [
  { name: "Home", path: "/", code: "00450" }, // one of the courses most students take
  { name: "/search", path: "/search?q=00105", code: "00105" },
  { name: "/saved", path: "/saved", code: "00105" },
];
for (const size of [
  { name: "a computer", width: 1280, height: 900 },
  { name: "a phone", width: 390, height: 844 },
])
  for (const { name, path, code } of PAGES)
    test(`from a card on ${name}, on ${size.name}: add, see where it is, take it out`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, path, { plans: plans(), saved: '["00105"]' });
      await dots(page, code).click();
      await row(page, "Add to plan…").click();
      const add = box(page, `Add ${code} to your plan`);
      await expect(add).toBeInViewport({ ratio: 1 });
      await expect(add.getByRole("heading")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(add).toHaveCount(0);
      await expect(dots(page, code)).toBeFocused();

      await dots(page, code).click();
      await row(page, "Add to plan…").click();
      await add.getByRole("button", { name: /^Add to Spring 2027/i }).click();
      await expect(page.getByRole("region", { name: "Messages" }).getByText(new RegExp(`^${code} added to spring 2027$`))).toBeVisible();
      expect(await codesIn(page)).toEqual([code]);
      if (path === "/saved") await expect(page.getByRole("main").getByText("In plan")).toBeVisible();

      await dots(page, code).click();
      await expect(row(page, "Add to plan…")).toHaveCount(0);
      await row(page, "In your plan").click();
      const mine = box(page, `${code} is in your plan`);
      await expect(mine.getByText("Spring 2027")).toBeVisible();
      await expect(mine.getByRole("button", { name: "Open my plan" })).toHaveAttribute("href", "/plan");
      await mine.getByRole("button", { name: "Remove from plan" }).click();
      await expect.poll(() => codesIn(page)).toEqual([]);
      await expect(dots(page, code)).toBeFocused();
    });

test("from a column on /compare, and a course that overlaps with one in the plan says so", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, "/compare?c=00110,00101", { plans: plans("00105") });
  const button = page.getByRole("button", { name: "Add to plan: 00110" });
  await button.click();
  await expect(box(page, "Add 00110 to your plan")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await page.getByRole("button", { name: "Add to plan: 00101" }).click();
  await box(page, "Add 00101 to your plan").getByRole("button", { name: /^Add to / }).click();
  await expect(page.getByRole("button", { name: "In your plan: 00101" })).toBeFocused();

  await open(page, "/search?q=00115", {});
  await page.evaluate((p) => localStorage.setItem("plans", p), plans("00110"));
  await page.reload({ waitUntil: "networkidle" });
  await dots(page, "00115").click();
  await row(page, "Add to plan…").click();
  await expect(box(page, "Add 00115 to your plan").getByText("Overlaps with 00110 in your plan")).toBeVisible();
});

test("a course that is no longer offered has no Add to plan…, and Report a problem opens on the card", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, "/saved", { saved: '["00100"]' });
  await dots(page, "00100").click();
  await expect(row(page, "Report a problem")).toBeVisible();
  await expect(row(page, "Add to plan…")).toHaveCount(0);
  await row(page, "Report a problem").click();
  const report = box(page, "Report a problem");
  await expect(report).toContainText("00100");
  await page.keyboard.press("Escape");
  await expect(report).toHaveCount(0);
  await expect(dots(page, "00100")).toBeFocused();
  await expect(page).toHaveURL(/\/saved$/);
});

for (const how of ["writing is refused", "storage is not even handed out"])
  test(`a browser that keeps nothing says why: ${how}`, async ({ page }) => {
    await page.addInitScript((refused) => {
      const no = () => {
        throw new DOMException("blocked", "SecurityError");
      };
      if (refused) Storage.prototype.setItem = no;
      else for (const kind of ["localStorage", "sessionStorage"]) Object.defineProperty(window, kind, { get: no });
    }, how === "writing is refused");
    await page.goto("/search?q=00105", { waitUntil: "networkidle" });
    await dots(page, "00105").click();
    await row(page, "Add to plan…").click();
    await expect(page.getByRole("dialog").getByText("This browser won’t let us save")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(dots(page, "00105")).toBeFocused();
  });
