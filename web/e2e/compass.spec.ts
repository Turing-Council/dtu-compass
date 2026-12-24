import { expect, test } from "@playwright/test";

// The big compass (ADR-012, UX-05) on the styleguide, with made-up courses.
const live = 'section[aria-labelledby="compass"] canvas[data-compass="live"]';

test("the server draws the compass; near the screen the live one takes over, names the course under the mouse and lets go", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  const section = page.locator('section[aria-labelledby="compass"]');
  await expect(section.locator('svg[viewBox="0 0 660 612"]')).toHaveCount(1);
  await section.locator('svg[viewBox="0 0 660 612"]').scrollIntoViewIfNeeded();
  await expect(page.locator(live)).toBeVisible({ timeout: 10_000 });
  await expect(section.locator('svg[viewBox="0 0 660 612"]')).toHaveCount(0);

  const said = section.locator("[aria-live=polite]");
  await expect(said).toContainText("The needle points at 00300");
  const box = (await page.locator(live).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.35, { steps: 4 });
  await expect(said).not.toContainText("00300");
  await page.mouse.move(2, 2);
  await expect(said).toContainText("00300");
  // The dial is no tab stop: the text and the results are the way in.
  await expect(section.locator("[aria-hidden] a, [aria-hidden] button, [aria-hidden] [tabindex]")).toHaveCount(0);
});

test("under less motion the still stays, and new results are there at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/styleguide");
  const section = page.locator('section[aria-labelledby="compass"]');
  const still = section.locator('svg[viewBox="0 0 390 326"]');
  await still.scrollIntoViewIfNeeded();
  await page.waitForTimeout(3500); // longer than the live one waits
  await expect(still).toBeVisible();
  await section.getByRole("button", { name: "Results", exact: true }).click();
  await expect(section.locator('canvas[data-compass="still"]')).toBeVisible();
  await expect(section.locator("[aria-live=polite]")).toContainText("00033");
});

test("a finger chooses a course and it stays; the first tap does not leave the page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/styleguide");
  const section = page.locator('section[aria-labelledby="compass"]');
  await section.locator('svg[viewBox="0 0 390 326"]').scrollIntoViewIfNeeded();
  await expect(page.locator(live)).toBeVisible({ timeout: 10_000 });
  const box = (await page.locator(live).boundingBox())!;
  await page.touchscreen.tap(box.x + 150, box.y + 150);
  const said = section.locator("[aria-live=polite]");
  await expect(said).not.toContainText("00300");
  await page.waitForTimeout(600);
  await expect(said).not.toContainText("00300");
  expect(new URL(page.url()).pathname).toBe("/styleguide");
  await context.close();
});
