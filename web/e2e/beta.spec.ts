// The Beta tag beside the logo, its box and the part on the Help page (UX-06, UX-01, UX-04).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { BETA, BETA_GLIDE } from "../lib/beta";

test.skip(!BETA, "the site is no beta any more");

const tag = (page: Page) => page.getByRole("banner").getByRole("button", { name: "Beta, what does that mean?" });
const box = (page: Page) => page.getByRole("note", { name: "This is a beta" });
/**
 * One press opens the box. Then it has to stand still: Playwright forces an element that still moves on its third look to the
 * top of the window (`scrollOptions` in its `_retryPointerAction`), so its press on the link landed on the page behind the box.
 */
const open = async (page: Page, button = tag(page), note = box(page)) => {
  await button.click();
  await expect.poll(() => note.evaluate((el) => el.matches(":popover-open") && el.getAnimations().length === 0)).toBe(true);
  await expect(note).toBeVisible();
};
const shift = (page: Page) => tag(page).locator(".beta-scale").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e);

test("on Home, a course and the planner: in the header, not in the logo's link, and in the footer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ["/", "/course/00105", "/plan"]) {
    await page.goto(path);
    await expect(tag(page), path).toBeVisible();
    await expect(page.locator("a button"), path).toHaveCount(0);
    await expect(page.getByRole("contentinfo").getByRole("img", { name: "Beta" }), path).toBeVisible();
  }
});

test("the mouse opens the box, a press outside closes it, its link goes to the Help page and closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/about");
  await open(page);
  expect((await new AxeBuilder({ page }).include("header").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.mouse.click(900, 700);
  await expect(box(page)).toBeHidden();
  await open(page);
  await box(page).getByRole("link", { name: "What beta means for you" }).click();
  await expect(page).toHaveURL(/\/help#beta$/);
  await expect(page.getByRole("heading", { name: "What beta means for you" })).toBeInViewport();
  await expect(box(page)).toBeHidden();
  // On the Help page itself the header stays: the box still closes.
  await page.evaluate(() => scrollTo(0, 0));
  await open(page);
  await box(page).getByRole("link").click();
  await expect(box(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "What beta means for you" })).toBeInViewport();
});

test("the keyboard opens the box, Esc closes it and the focus is back on the tag", async ({ page }) => {
  await page.goto("/plan");
  await page.getByRole("banner").getByRole("link", { name: "DTU Compass" }).focus();
  await page.keyboard.press("Tab");
  await expect(tag(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(box(page).getByRole("link")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  await expect(tag(page)).toBeFocused();
});

test("the scale glides under the pointer, and stands still for people who want less motion", async ({ page }) => {
  await page.goto("/about");
  expect(await shift(page)).toBe(0);
  await tag(page).hover();
  await expect.poll(() => shift(page)).toBe(BETA_GLIDE);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => shift(page)).toBe(0);
});

test("in Danish", async ({ page }) => {
  await page.goto("/da");
  const note = page.getByRole("note", { name: "Det her er en beta" });
  await open(page, page.getByRole("button", { name: "Beta, hvad betyder det?" }), note);
  await note.getByRole("link", { name: "Hvad beta betyder for dig" }).click();
  await expect(page).toHaveURL(/\/da\/help#beta$/);
  await expect(page.getByRole("heading", { name: "Hvad beta betyder for dig" })).toBeInViewport();
});

test("at 320 px the header holds everything, 44 px to press on, and the box fits; a page with a way back has no tag", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/about", "/da/about"]) {
    await page.goto(path);
    const button = page.getByRole("banner").getByRole("button", { name: /^Beta, / });
    const boxes = await Promise.all([page.locator("header a[href='/'], header a[href='/da']").first(), button, page.locator("header a[aria-haspopup=dialog]"), page.getByRole("button", { name: "Menu" })].map((l) => l.boundingBox()));
    for (const [i, b] of boxes.entries()) {
      if (i) expect(Math.min(b!.width, b!.height), path).toBeGreaterThanOrEqual(44);
      if (i) expect(b!.x, path).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width);
      expect(b!.x + b!.width, path).toBeLessThanOrEqual(320);
    }
    await button.click();
    const note = page.getByRole("note", { name: /beta$/ });
    await expect(note).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(320);
  }
  await page.goto("/course/00105");
  await expect(tag(page)).toBeHidden();
});
