// I-6: the guided tour against the mock API (its demo course is 00105, see playwright.config.ts).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// A first visit: nothing remembered (the config starts every other spec with the tour skipped). An action that can't
// complete fails at its own line instead of running into the test timeout.
test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 10_000 });

const seen = (page: Page) => page.evaluate(() => localStorage.getItem("tour"));

/** Serious and critical axe findings, as in e2e/a11y.spec.ts. */
async function axe(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), label).toEqual([]);
}

async function startTour(page: Page) {
  await page.goto("/about");
  await page.getByRole("link", { name: "Take a 1-minute tour" }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.getByRole("dialog", { name: "Explore" })).toBeFocused(); // its code loads after the page: keys before it are lost
}

test("the first steps cross from Explore to the demo course by mouse and keyboard", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("region", { name: /New here/ })).toBeVisible();
  await axe(page, "welcome prompt");
  await page.getByRole("link", { name: "Take a 1-minute tour" }).click();

  const card = page.getByRole("dialog", { name: "Explore" });
  await expect(page).toHaveURL(/\/search$/);
  await expect(card).toContainText("1 / 7");
  await expect(card).toBeFocused();
  await axe(page, "tour card");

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
});

test("the last steps run on the planner and Connect, and finishing is remembered", async ({ page }) => {
  // Resume where the course page left off (step 4 of 7): the step lives in sessionStorage.
  await page.addInitScript(() => sessionStorage.getItem("tour-step") ?? sessionStorage.setItem("tour-step", "3"));
  await page.goto("/course/00105");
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
  await expect(page.getByRole("link", { name: "Take a 1-minute tour" })).toHaveCount(0);
});

test("leaving the step's page by a nav link ends the tour quietly", async ({ page }) => {
  await startTour(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Grades and n" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Planner" }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await seen(page)).toBeNull(); // neither finished nor skipped
});

test("on a phone the first steps fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await startTour(page);
  await expect(page.getByRole("dialog", { name: "Explore" })).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/course\/00105$/);
  await expect(page.getByRole("dialog", { name: "Grades and n" })).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#grades")).toBeInViewport();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("dialog", { name: "Evaluations" })).toBeInViewport({ ratio: 1 });
});

test("No thanks is remembered; the footer replays the tour and Escape skips it", async ({ page }) => {
  await page.goto("/faq");
  await page.getByRole("button", { name: "No thanks" }).click();
  expect(await seen(page)).toBe("skipped");
  await page.reload();
  await expect(page.getByRole("link", { name: "Take a 1-minute tour" })).toHaveCount(0);

  await page.getByRole("contentinfo").getByRole("link", { name: "Replay the tour" }).click();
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
  await page.getByRole("main").getByRole("link", { name: "Se rundvisningen igen" }).click();
  await expect(page).toHaveURL(/\/da\/search$/);
  await expect(page.getByRole("dialog", { name: "Udforsk" })).toContainText("1 / 7");
});
