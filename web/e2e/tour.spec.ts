// I-6: the guided tour, end to end on desktop, against the mock API (its demo course is 00105, see playwright.config.ts).
import { expect, test } from "@playwright/test";

// A first visit: nothing remembered (the config starts every other spec with the tour skipped).
test.use({ storageState: { cookies: [], origins: [] } });

const seen = (page: import("@playwright/test").Page) => page.evaluate(() => localStorage.getItem("tour"));

test("the tour runs across routes by mouse and keyboard, and finishing is remembered", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("button", { name: "Take a 1-minute tour" }).click();

  const card = page.getByRole("dialog", { name: "Explore" });
  await expect(page).toHaveURL(/\/search$/);
  await expect(card).toContainText("1 / 7");
  await expect(card).toBeFocused();

  await page.keyboard.press("ArrowRight"); // to the demo course: a new page, the step comes from sessionStorage
  await expect(page).toHaveURL(/\/course\/00105$/);
  const grades = page.getByRole("dialog", { name: "Grades and n" });
  await expect(grades).toContainText("2 / 7");
  await expect(grades).toBeFocused();
  await expect(page.locator("#grades")).toBeInViewport();

  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("dialog", { name: "Evaluations" })).toContainText("3 / 7");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("dialog", { name: "Grades and n" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter"); // Enter on the card goes on
  await expect(page.getByRole("dialog", { name: "+ Plan" })).toContainText("4 / 7");

  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole("dialog", { name: "Planner and checks" })).toContainText("5 / 7");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("dialog", { name: "Assistant" })).toContainText("6 / 7");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/connect$/);
  const last = page.getByRole("dialog", { name: "Connect your AI" });
  await expect(last).toContainText("7 / 7");
  await last.getByRole("button", { name: "Done" }).click();

  await expect(last).toBeHidden();
  expect(await seen(page)).toBe("done");
  await page.reload();
  await expect(page.getByRole("button", { name: "Take a 1-minute tour" })).toHaveCount(0);
});

test("No thanks is remembered; the footer replays the tour and Escape skips it", async ({ page }) => {
  await page.goto("/faq");
  await page.getByRole("button", { name: "No thanks" }).click();
  expect(await seen(page)).toBe("skipped");
  await page.reload();
  await expect(page.getByRole("button", { name: "Take a 1-minute tour" })).toHaveCount(0);

  await page.getByRole("contentinfo").getByRole("button", { name: "Replay the tour" }).click();
  await expect(page).toHaveURL(/\/search$/);
  const card = page.getByRole("dialog", { name: "Explore" });
  await expect(card).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(page.locator("#main")).toBeFocused(); // focus returns to the page
  expect(await seen(page)).toBe("skipped");
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("/help replays the tour, in Danish too", async ({ page }) => {
  await page.goto("/da/help");
  await page.getByRole("button", { name: "Nej tak" }).click();
  await page.getByRole("main").getByRole("button", { name: "Se rundvisningen igen" }).click();
  await expect(page).toHaveURL(/\/da\/search$/);
  await expect(page.getByRole("dialog", { name: "Udforsk" })).toContainText("1 / 7");
});
