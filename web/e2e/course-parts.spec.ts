import { expect, test } from "@playwright/test";

// The shared course parts on /styleguide: what needs a browser. Their words and numbers are tested in tests/course-parts.test.mjs.

test("bookmark: works with the keyboard, keeps its name, stays after a reload and follows another tab", async ({ page, context }) => {
  await page.goto("/styleguide", { waitUntil: "networkidle" });
  const save = page.getByRole("button", { name: "Save 00001", exact: true });
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(save).toHaveAttribute("aria-pressed", "true"); // same name, other state
  expect(await page.evaluate(() => localStorage.getItem("saved"))).toBe('["00001"]');
  await expect(page.getByRole("button", { name: "Gem 00001", exact: true })).toHaveAttribute("aria-pressed", "true"); // every bookmark of the course follows

  const other = await context.newPage();
  await other.goto("/styleguide", { waitUntil: "networkidle" });
  const there = other.getByRole("button", { name: "Save 00001", exact: true });
  await expect(there).toHaveAttribute("aria-pressed", "true");
  await there.click();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("bookmark: says so when the browser does not store anything", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto("/styleguide", { waitUntil: "networkidle" });
  const save = page.getByRole("button", { name: "Save 00001", exact: true });
  await save.click();
  await expect(page.getByText("We couldn’t save this course.")).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("course card: one link for the whole card, and the buttons on it are not covered by it", async ({ page }) => {
  await page.goto("/styleguide");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Save 00000", exact: true }) });
  await expect(card.getByRole("link")).toHaveCount(1);
  const hit = await card.evaluate((li) => {
    const r = li.getBoundingClientRect();
    scrollBy(0, r.top - 100);
    const at = (x: number, y: number) => document.elementFromPoint(r.left + x, 100 + y)?.closest("a,button")?.tagName;
    const b = li.querySelector("button[aria-pressed]")!.getBoundingClientRect();
    return { corner: at(6, r.height - 6), middle: at(r.width / 2, r.height / 2), save: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest("a,button")?.tagName };
  });
  expect(hit).toEqual({ corner: "A", middle: "A", save: "BUTTON" });
});

test("course card: a workload from few answers is left out on a phone, and said on a computer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Save 00003", exact: true }) });
  await expect(card.getByText("Small sample")).toBeVisible();
  expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(256);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(card.getByText("Small sample")).toBeHidden();
  const grade = await card.getByText("Grades hidden").boundingBox();
  const box = (await card.boundingBox())!;
  expect(box.x + box.width - (grade!.x + grade!.width)).toBeLessThan(24); // still on the right
});
