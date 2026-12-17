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

// Home (T5, T8, T30): reduced motion never hides anything for a reveal, and every starter-plan course opens its page.
test("home under reduced motion: the terrain and the rail show without a reveal; starter courses are links", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 700 }); // the terrain mounts below the fold
  await page.goto("/");
  await expect(page.locator('figure [data-reveal-dir="up"]')).toHaveAttribute("data-reveal", "idle");
  await expect(page.getByRole("searchbox", { name: "Search courses" })).toBeVisible();
  const course = page.getByRole("link", { name: "Introduction to Programming", exact: true });
  await course.scrollIntoViewIfNeeded();
  await expect(course).toHaveAttribute("href", "/course/00101");
  await expect(page.locator("[data-reveal=pending]")).toHaveCount(0);
});
