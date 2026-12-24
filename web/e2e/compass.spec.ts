import { expect, type Page, test } from "@playwright/test";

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
  const texts = new Set<string>();
  let top = Infinity;
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(dial.x + dial.width * (0.25 + 0.05 * (i % 11)), dial.y + dial.height * (0.15 + 0.06 * Math.floor(i / 11)), { steps: 2 });
    await page.waitForTimeout(70);
    // In one step: a card found first and measured next may be gone by then, and measures 0.
    const now = await section.evaluate((el) => [...el.querySelectorAll(".w-62")].map((card) => [card.getBoundingClientRect().top, card.textContent] as const));
    if (!now.length) continue; // between two courses
    top = Math.min(top, now[0][0]);
    texts.add(now[0][1]!);
  }
  expect(top).toBeGreaterThanOrEqual(dial.y - 1);
  const all = [...texts];
  expect(all.some((x) => x.includes("Small sample") && /Workload \d\.\d of 5/.test(x))).toBe(true);
  expect(all.some((x) => x.includes("Workload: Too few to say") && !x.includes("of 5"))).toBe(true);
});

/** Scrolls the home page by `px` at once; gives how often the compass was drawn anew after that, and where its canvas stands in its place. */
const jump = (page: Page, px: number) =>
  page.locator('canvas[data-compass="live"]').evaluate(async (el, px) => {
    const canvas = el as HTMLCanvasElement;
    const picture = () => {
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let sum = 0;
      for (let i = 0; i < data.length; i += 404) sum = (sum * 31 + data[i]) | 0;
      return sum;
    };
    const place = () => Math.round(canvas.getBoundingClientRect().top - canvas.parentElement!.getBoundingClientRect().top);
    const before = place();
    let last = picture();
    let drawn = 0;
    scrollBy(0, px);
    for (const start = performance.now(); performance.now() - start < 1200; ) {
      await new Promise(requestAnimationFrame);
      const now = picture();
      if (now !== last) drawn++;
      last = now;
    }
    return { drawn, moved: place() - before };
  }, px);

for (const [name, viewport] of [["computer", { width: 1397, height: 680 }], ["phone", { width: 390, height: 780 }]] as const) {
  test(`${name}: while the page scrolls the dial stays in its place, and its rings follow smoothly`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.locator('canvas[data-compass="live"]')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500); // the first pictures
    const { drawn, moved } = await jump(page, 220);
    expect(moved).toBe(0);
    expect(drawn).toBeGreaterThan(4); // one jump of the page is not one jump of the rings
  });
}

test("a finger that scrolls the page from the dial chooses nothing; one that moves sideways turns the needle", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/");
  const canvas = page.locator('canvas[data-compass="live"]');
  await expect(canvas).toBeVisible({ timeout: 10_000 });
  await page.locator("main [aria-live=polite]").filter({ hasText: "The needle points at" }).evaluate((el) => {
    new MutationObserver(() => document.documentElement.setAttribute("data-changed", "")).observe(el, { childList: true, subtree: true, characterData: true });
  });
  const changed = () => page.evaluate(() => document.documentElement.hasAttribute("data-changed"));
  const box = (await canvas.boundingBox())!;
  const finger = await context.newCDPSession(page);
  const swipe = async (dx: number, dy: number) => {
    const [x, y] = [box.x + 120, box.y + 165];
    await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await page.waitForTimeout(80); // it rests a moment before it moves, as fingers do
    for (let i = 1; i <= 8; i++) await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * i, y: y + dy * i }] });
    await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
  };
  await swipe(0, -15);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
  expect(await changed()).toBe(false);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(800); // the rings come back
  await swipe(15, 0);
  expect(await changed()).toBe(true);
  await context.close();
});
