import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const API = `http://localhost:${PORTS.api}`;
const DOWN = `http://localhost:${PORTS.downWeb}`;

test("search, then open a course page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Data as of")).toBeVisible(); // footer freshness from get_dataset_info
  await page.getByRole("searchbox", { name: "Search courses" }).fill("algorithms");
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page).toHaveURL(/\/search\?q=algorithms/);
  await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();
  await expect(page.getByText("Mon 13–17 · Thu 8–12")).toBeVisible(); // decoded slots in the When column
  await page.getByRole("link", { name: /Algorithms and Data Structures 1/ }).click();

  await expect(page).toHaveURL(/\/course\/00105$/);
  await expect(page).toHaveTitle("00105 Algorithms and Data Structures 1 · DTU Compass");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algorithms and Data Structures 1");
  await expect(page.getByText("812 responses").first()).toBeVisible();
  await expect(page.getByText(/\bn =/)).toHaveCount(0); // every sample size names its unit
  await expect(page.getByRole("heading", { name: "Fits your week" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  // Scraped HTML is sanitised on render (SEC-01): the fixture's <script> never reaches the page.
  expect(await page.content()).not.toContain("alert(1)");
});

test("a course view makes one get_courses call for the course", async ({ page, request }) => {
  await request.get(`${API}/__calls`); // clear the log
  await page.goto("/course/00105");
  const calls: string[] = await (await request.get(`${API}/__calls`)).json();
  expect(calls.filter((c) => c.startsWith("/api/v1/get_courses?codes=00105&"))).toHaveLength(1);
});

test("grade distributions switch by term", async ({ page }) => {
  await page.goto("/course/00105");
  await expect(page.getByText("Spring 2026", { exact: true }).first()).toBeVisible();
  await page.getByRole("navigation", { name: "Exam term" }).getByRole("link", { name: "August 2023 (re-exam)" }).click();
  await expect(page).toHaveURL(/term=2023-aug/);
  await expect(page.locator("figcaption").first()).toContainText("August 2023 (re-exam)");
  await page.getByRole("navigation", { name: "Exam term" }).getByRole("link", { name: "August 2024" }).click();
  await expect(page.getByText("Grades are hidden for this term")).toBeVisible();
});

test("pass/fail courses say so instead of 'No data'", async ({ page }) => {
  await page.goto("/course/00700");
  await expect(page.getByText("Pass/fail", { exact: true }).first()).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "00105 wasn’t offered in 2019-2020" })).toBeVisible();
  await expect(page.getByRole("link", { name: "2025-2026" })).toBeVisible();
});

test("lower-case codes redirect to the canonical URL", async ({ request }) => {
  const res = await request.get("/course/ab123", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toMatch(/\/course\/AB123$/);
});

test("security headers are set", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["x-powered-by"]).toBeUndefined();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("API unavailable: a 5xx the CDN won't cache, never 200 or 404", async ({ request, page }) => {
  for (const path of ["/course/00105", "/course/99999", "/search?q=algorithms"]) {
    const res = await request.get(`${DOWN}${path}`);
    expect(res.status(), path).toBeGreaterThanOrEqual(500);
    expect(res.headers()["cache-control"], path).toContain("no-store");
  }
  await page.goto(`${DOWN}/course/00105`);
  await expect(page.getByRole("heading", { name: "The course catalogue is not available right now" })).toBeVisible();
});

for (const width of [320, 375]) {
  test(`no horizontal scroll at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/search?q=algorithms", "/course/00105", "/course/00701", "/course/00999", "/connect"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
}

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
