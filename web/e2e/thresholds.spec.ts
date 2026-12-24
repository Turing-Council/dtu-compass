import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// #76: the display thresholds come from get_dataset_info. This web server has its own mock API (PORTS.thresholds*), whose
// published MIN_SHARE_N, SMALL_SAMPLE and FEW_RESPONSES a test changes: the page must follow, with one
// get_dataset_info(include=formulas) call per release and none while the release stays the same.
const API = `http://localhost:${PORTS.thresholdsApi}`;
const WEB = `http://localhost:${PORTS.thresholdsWeb}`;

test.describe.configure({ mode: "serial" });

const publish = (request: import("@playwright/test").APIRequestContext, thresholds: Record<string, number>) =>
  request.post(`${API}/__thresholds`, { data: JSON.stringify(thresholds) });
const formulaCalls = async (request: import("@playwright/test").APIRequestContext): Promise<number> =>
  ((await (await request.get(`${API}/__calls`)).json()) as string[]).filter((c) => c.includes("get_dataset_info") && c.includes("include=formulas")).length;

test("the page applies the published thresholds, fetched once per release", async ({ page, request }) => {
  await publish(request, {}); // the fixture's values: 5, 30, 10
  await request.get(`${API}/__calls`); // clear the log
  await page.goto(`${WEB}/course/00105`);
  await page.goto(`${WEB}/course/00105`);
  expect(await formulaCalls(request)).toBe(1); // two views of the same release: one call
  await expect(page.locator("#similar")).toBeVisible();
  await expect(page.locator("section:not(#similar)").getByText("Small sample")).toHaveCount(0); // the similar courses have their own numbers
  await expect(page.getByText("Fewer than")).toHaveCount(0);
  await expect(page.locator("main").getByText("Too few to say", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^Grades: / })).toBeVisible();

  // A new release publishes other cut-offs: 812 responses and 1,712 students are now "few" and "small".
  await publish(request, { MIN_SHARE_N: 2000, SMALL_SAMPLE: 2000, FEW_RESPONSES: 2000 });
  await page.goto(`${WEB}/course/00105`);
  await expect(page.getByText("Small sample").first()).toBeVisible();
  await expect(page.getByText("Fewer than 2000 responses: read with care.").first()).toBeVisible();
  await expect(page.getByText("Too few to say", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Too few grades to show", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Grades: / })).toHaveCount(0); // no shares below MIN_SHARE_N in the chart either
  expect(await formulaCalls(request)).toBe(1);
  await page.goto(`${WEB}/faq`); // the FAQ names the same cut-off
  await page.getByText("Why does a course say “Too few to say” or “Hidden”?").click();
  await expect(page.getByText(/fewer than 2000 grades or answers/)).toBeVisible();

  // And back: the next release restores the first behaviour.
  await publish(request, {});
  await page.goto(`${WEB}/course/00105`);
  await expect(page.locator("#similar")).toBeVisible();
  await expect(page.locator("section:not(#similar)").getByText("Small sample")).toHaveCount(0); // the similar courses have their own numbers
  await expect(page.getByText("Fewer than")).toHaveCount(0);
});

test("search rows follow the published thresholds too", async ({ page, request }) => {
  await publish(request, {});
  await page.goto(`${WEB}/search?q=00105`);
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: "00105" }).first();
  await expect(card.getByText(/^average/).filter({ visible: true })).toBeVisible();
  await expect(card.getByText("Too few grades")).toHaveCount(0);
  await publish(request, { MIN_SHARE_N: 5000 });
  await page.goto(`${WEB}/search?q=00105`);
  await expect(card.getByText("Too few grades").filter({ visible: true })).toBeVisible();
  await publish(request, {});
});
