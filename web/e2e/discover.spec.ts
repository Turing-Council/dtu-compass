import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const API = `http://localhost:${PORTS.api}`;
const results = (page: Page) => page.locator("#results");

test.describe("discover", () => {
  test("basket: add by autocomplete, ranked results with a breakdown, kept on reload, removed", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByRole("heading", { level: 1, name: "Discover courses" })).toBeVisible();
    await expect(results(page).getByText("Start with what you know")).toBeVisible();

    await page.getByRole("combobox", { name: "Add a course" }).fill("algo");
    await page.getByRole("option", { name: /00105/ }).click();
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(results(page).getByRole("heading", { name: /\d+ courses/ })).toBeVisible();
    await expect(results(page).getByText("Because you took 00105").first()).toBeVisible();
    await expect(results(page).getByText(/^(Very close match|Close match|Related)$/).first()).toBeVisible();
    await expect(results(page).getByText(/^\d+%$/)).toHaveCount(0); // one input: no share to show
    await expect(results(page).getByText(/Prerequisites met: \d+ courses? unlocked/)).toBeVisible();
    await expect(page).toHaveURL(/\/discover$/); // the basket never goes into the URL

    await page.reload();
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(results(page).getByText("Because you took 00105").first()).toBeVisible();

    await page.getByRole("button", { name: "Remove 00105" }).click();
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("No courses yet.")).toBeVisible();
  });

  test("Enter adds the highlighted course and never submits the form", async ({ page }) => {
    await page.goto("/discover");
    const box = page.getByRole("combobox", { name: "Add a course" });
    await box.fill("00450");
    await expect(page.getByRole("option", { name: /00450/ })).toBeVisible();
    await box.press("Enter");
    await expect(page.getByRole("button", { name: "Remove 00450" })).toBeVisible();
    await expect(box).toHaveValue("");
    await expect(page).toHaveURL(/\/discover$/);
  });

  test("paste from studieplan imports the course codes", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await page.getByText("Paste from studieplan").click();
    await page.getByRole("textbox", { name: "Text from studieplan.dtu.dk" }).fill("Efterår 2025\n00101 Introduction to Programming  5 ECTS  Bestået 10\n00102 Discrete Mathematics 5 ECTS\n");
    await page.getByRole("button", { name: "Add these courses" }).click();
    await expect(page.getByText("Added 2 courses.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove 00101" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove 00102" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Your courses" }).getByText("Introduction to Programming")).toBeVisible(); // titles looked up
    await expect(results(page).getByText("Because you took 00101").first()).toBeVisible();
    await expect(results(page).getByText(/^\d+%$/).first()).toBeVisible(); // two inputs: each one's share, never a raw cosine
  });

  test("interests and pagination: ranks continue on the next page", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await page.getByRole("textbox", { name: /What do you want to learn/ }).fill("signal processing for audio");
    await page.getByRole("button", { name: "Find courses" }).click();
    await expect(results(page).getByText("Matches your interests").first()).toBeVisible();
    await expect(results(page).locator("ol > li").first()).toContainText("1");
    await page.getByRole("button", { name: "Next 20 courses" }).click();
    await expect(results(page).locator("ol > li").first().locator("span").first()).toHaveText("21");
    await page.getByRole("button", { name: "First page" }).click();
    await expect(results(page).locator("ol > li").first().locator("span").first()).toHaveText("1");
    await page.reload();
    await expect(page.getByRole("textbox", { name: /What do you want to learn/ })).toHaveValue("signal processing for audio");
  });

  test("a release without embeddings explains itself", async ({ page }) => {
    await page.goto("/discover?add=00701");
    await expect(page.getByRole("button", { name: "Remove 00701" })).toBeVisible();
    await expect(results(page).getByText(/no course texts to compare/)).toBeVisible();
    await expect(results(page).getByRole("link", { name: "search the catalogue" })).toBeVisible();
  });

  test("Danish", async ({ page }) => {
    await page.goto("/da/discover");
    await expect(page.getByRole("heading", { level: 1, name: "Find kurser" })).toBeVisible();
    await page.getByRole("combobox", { name: "Tilføj et kursus" }).fill("00450");
    await page.getByRole("combobox", { name: "Tilføj et kursus" }).press("Enter");
    await expect(results(page).getByText("Fordi du har taget 00450").first()).toBeVisible();
  });
});

test.describe("similar courses on the course page", () => {
  test("listed, with a way into /discover", async ({ page }) => {
    await page.goto("/course/00105");
    const similar = page.getByRole("region", { name: "Similar courses" });
    await expect(similar.getByRole("listitem")).toHaveCount(5);
    await expect(similar.getByRole("link", { name: /00105/ })).toHaveCount(0); // never the course itself
    await similar.getByRole("link", { name: "Find more like this" }).click();
    await expect(page).toHaveURL(/\/discover\?add=00105$/);
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Your courses" }).getByText("Algorithms and Data Structures 1")).toBeVisible(); // title looked up
  });

  test("hidden when recommend_courses answers 503", async ({ page }) => {
    const res = await page.goto("/course/00701");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Similar courses" })).toHaveCount(0);
  });
});

test("the search page sends mode=submit so long queries can rank by meaning", async ({ request }) => {
  // The call log is shared with tests running in parallel (some clear it), so retry until our call is in it.
  await expect(async () => {
    await request.get("/search?q=courses+about+the+mathematics+of+signals");
    const calls: string[] = await (await request.get(`${API}/__calls`)).json();
    const mine = calls.filter((c) => decodeURIComponent(c).includes("query=courses about the mathematics of signals"));
    expect(mine.length).toBeGreaterThan(0);
    for (const c of mine) expect(c).toContain("mode=submit");
  }).toPass();
});

test.describe("discover without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a GET form gives recommendations from interests and says the basket needs JS", async ({ page }) => {
    await page.goto("/discover");
    expect(await page.content()).toContain("Adding courses needs JavaScript."); // in <noscript>: Playwright's no-JS mode still parses it as text
    await page.getByRole("textbox", { name: /What do you want to learn/ }).fill("machine learning");
    await page.getByRole("button", { name: "Find courses" }).click();
    await expect(page).toHaveURL(/\/discover\?interests=machine\+learning/);
    await expect(page.getByText("Matches your interests").first()).toBeVisible();
    await page.getByRole("button", { name: "Next 20 courses" }).click();
    await expect(page.locator("#results ol > li").first().locator("span").first()).toHaveText("21");
  });
});
