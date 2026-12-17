import { expect, test } from "@playwright/test";

// HoldButton (T12) on the styleguide: the keyboard and assistive-tech paths the reducer tests can't reach.
test("hold to delete: holding Enter right after focus confirms; a synthetic click arms, a second confirms", async ({ page }) => {
  await page.goto("/styleguide");
  const hold = page.locator(".hold-button");
  const count = page.getByText(/Deleted \d+×/);

  // Regression: focus() from the top of the page starts a smooth scroll, which used to cancel the Enter hold.
  await page.evaluate(() => scrollTo(0, 0));
  await hold.focus();
  await page.keyboard.down("Enter");
  await page.waitForTimeout(1500);
  await page.keyboard.up("Enter");
  await expect(count).toHaveText("Deleted 1×");
  await expect(hold).toHaveAttribute("data-phase", "idle");

  // A screen reader's click (detail 0, after fake pointer events) arms; the second confirms.
  const srClick = () =>
    hold.evaluate((b) => {
      for (const t of ["pointerdown", "pointerup"]) b.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0 }));
      b.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    });
  await srClick();
  await expect(hold).toHaveAttribute("data-phase", "armed");
  await expect(page.getByRole("status").filter({ hasText: "Press again to confirm" })).toHaveCount(1);
  await srClick();
  await expect(count).toHaveText("Deleted 2×");
});
