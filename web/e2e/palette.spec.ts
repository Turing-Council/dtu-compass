import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The ⌘K search palette (UX-06): opens from the shortcut and the header pill, traps focus, Esc closes and returns focus,
// Enter goes to /search?q=…, and a shortcut typed in another field is left alone.
test("Ctrl+K opens the palette, Enter searches, Esc closes and focus returns", async ({ page }) => {
  await page.goto("/course/00105", { waitUntil: "networkidle" }); // hydrated: the shortcut listener is attached
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search courses" });
  const field = dialog.getByRole("searchbox");
  await expect(field).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("main, header, footer"))).toBe(false); // Tab never reaches the page behind
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  const pill = page.getByRole("link", { name: "Search courses" }).first(); // the header pill
  await pill.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(pill).toBeFocused(); // opened from the pill: focus goes back to it
  await pill.click();
  await page.getByRole("dialog").getByRole("searchbox").fill("algorithms");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=algorithms/);
});

test("the shortcut is left to a text field that isn't the page search", async ({ page }) => {
  await page.goto("/compare", { waitUntil: "networkidle" });
  await page.locator('main input[name="c"]').press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// UX-06 motion (DESIGN.md): nothing opened from the keyboard animates; a click grows the palette out of the pill.
test("the shortcut opens the palette at once; a click grows it from the pill", async ({ page }) => {
  await page.goto("/about", { waitUntil: "networkidle" });
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search courses" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  await page.keyboard.press("Escape");

  const pill = page.getByRole("link", { name: "Search courses" }).first();
  // Measured before opening: with the modal open the page behind is inert, so the role locator no longer finds it.
  const centre = await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  await pill.click();
  await expect(dialog).toBeVisible();
  // Mid-grow the box is still scaled around the origin (and it is visibly smaller): wait until it has grown.
  await expect.poll(() => dialog.evaluate((el: HTMLElement) => Math.round(el.getBoundingClientRect().width) === el.offsetWidth)).toBe(true);
  const origin = await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const [x, y] = getComputedStyle(el).transformOrigin.split(" ").map(parseFloat);
    return [r.left + x, r.top + y];
  });
  expect(Math.abs(origin[0] - centre[0])).toBeLessThan(2);
  expect(Math.abs(origin[1] - centre[1])).toBeLessThan(2);
});

test.describe("phones", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });
  test("the menu opens over a scrim; a tap on the scrim closes it without reaching the link under it", async ({ page }) => {
    await page.goto("/help", { waitUntil: "networkidle" });
    const burger = page.getByRole("button", { name: "Menu" });
    await burger.click();
    await expect(burger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Explore" })).toBeVisible();
    // A link of the page that sits under the scrim (below the open panel, on screen).
    const under = await page.evaluate(() => {
      const below = document.getElementById("site-menu")!.getBoundingClientRect().bottom + 8;
      for (const a of document.querySelectorAll("main a")) {
        const r = a.getBoundingClientRect();
        if (r.width && r.top > below && r.bottom < innerHeight - 8) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      return null;
    });
    expect(under).not.toBeNull();
    await page.mouse.click(under!.x, under!.y);
    await expect(burger).toHaveAttribute("aria-expanded", "false");
    await expect(page).toHaveURL(/\/help$/); // the tap closed the menu and went no further
  });
});
