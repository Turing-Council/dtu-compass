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
  await page.goto("/discover", { waitUntil: "networkidle" });
  await page.getByRole("textbox", { name: /What do you want to learn/ }).press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
