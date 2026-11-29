import { expect, test } from "@playwright/test";

test("search, then open a course page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Data as of")).toBeVisible(); // footer freshness from get_dataset_info
  await page.getByRole("searchbox", { name: "Search courses" }).fill("algorithms");
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page).toHaveURL(/\/search\?q=algorithms/);
  await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();
  await page.getByRole("link", { name: "Algorithms and Data Structures 1" }).click();

  await expect(page).toHaveURL(/\/course\/00105$/);
  await expect(page).toHaveTitle("00105 Algorithms and Data Structures 1 · DTU Compass");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algorithms and Data Structures 1");
  await expect(page.getByText("n = 812 responses").first()).toBeVisible();
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  // Scraped HTML is sanitised on render (SEC-01): the fixture's <script> never reaches the page.
  expect(await page.content()).not.toContain("alert(1)");
});

test("metric explanations open as popovers", async ({ page }) => {
  await page.goto("/course/00105");
  await page.getByRole("button", { name: 'What "Rating" means' }).click();
  await expect(page.getByRole("note", { name: "Rating" })).toBeVisible();
});

test("unknown course is a real 404 with suggestions", async ({ page }) => {
  const res = await page.goto("/course/00199");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No course 00199" })).toBeVisible();
  await expect(page.getByRole("link", { name: /00105/ })).toBeVisible();

  const year = await page.goto("/course/00105/2019-2020");
  expect(year?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "2025-2026" })).toBeVisible();
});

test("lower-case codes redirect to the canonical URL", async ({ request }) => {
  const res = await request.get("/course/ab123", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toMatch(/\/course\/AB123$/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the search form filters through the URL", async ({ page }) => {
    await page.goto("/search");
    await page.getByRole("searchbox", { name: "Course code, title or topic" }).fill("algorithms");
    await page.getByRole("group", { name: "Level" }).getByRole("checkbox", { name: /BSc/ }).check();
    await page.getByRole("button", { name: "Search", exact: true }).click();

    await expect(page).toHaveURL(/q=algorithms/);
    await expect(page).toHaveURL(/level=BSc/);
    await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();

    await page.getByRole("link", { name: /Level: BSc/ }).click();
    await expect(page).not.toHaveURL(/level=BSc/);
    await expect(page).toHaveURL(/q=algorithms/);
  });

  test("zero results offer a way out", async ({ page }) => {
    await page.goto("/search?q=algorithms&level=MSc");
    await expect(page.getByText("No courses match all of these.")).toBeVisible();
    await page.getByRole("link", { name: "Remove Level: MSc" }).click();
    await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();
  });
});
