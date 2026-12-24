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

test("the small card at the pointer is never cut off at the top, and few answers give no number", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  const section = page.locator('section[aria-labelledby="compass"]');
  await section.locator('svg[viewBox="0 0 660 612"]').scrollIntoViewIfNeeded();
  await expect(page.locator(live)).toBeVisible({ timeout: 10_000 });
  await page.locator(live).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const dial = (await page.locator(live).locator("xpath=..").boundingBox())!;
  const card = section.locator(".w-62");
  const texts = new Set<string>();
  let top = Infinity;
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(dial.x + dial.width * (0.25 + 0.05 * (i % 11)), dial.y + dial.height * (0.15 + 0.06 * Math.floor(i / 11)), { steps: 2 });
    await page.waitForTimeout(70);
    const now = await card.evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().top, el.textContent] as const));
    if (!now.length) continue; // between two courses
    top = Math.min(top, now[0][0]);
    texts.add(now[0][1]!);
  }
  expect(top).toBeGreaterThanOrEqual(dial.y - 1);
  const all = [...texts];
  expect(all.some((x) => x.includes("Small sample") && /Workload \d\.\d of 5/.test(x))).toBe(true);
  expect(all.some((x) => x.includes("Workload: Too few to say") && !x.includes("of 5"))).toBe(true);
});
