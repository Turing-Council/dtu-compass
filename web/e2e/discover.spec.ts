import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const API = `http://localhost:${PORTS.api}`;
const results = (page: Page) => page.locator("#results");
const firstRow = (page: Page) => results(page).locator("ol > li").first();

test.describe("discover", () => {
  test("basket: add by autocomplete, ranked results, kept on reload, removed", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByRole("heading", { level: 1, name: "Discover courses" })).toBeVisible();
    await expect(results(page).getByText("Start with what you know")).toBeVisible();

    await page.getByRole("combobox", { name: "Add a course" }).fill("algo");
    await page.getByRole("option", { name: /00105/ }).click();
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(results(page).getByRole("heading", { name: /\d+ courses/ })).toBeVisible();
    await expect(page.getByText("Results updated below.")).toBeVisible(); // feedback after an add (aria-live)
    // One input: said once above the list, not on every row; labels are about this list, not absolute.
    await expect(results(page).getByText("All results are based on 00105 Algorithms and Data Structures 1.")).toBeVisible();
    await expect(results(page).getByText(/^Based on /)).toHaveCount(0);
    await expect(firstRow(page)).toContainText("Top match in this list");
    await expect(results(page).getByText(/responses/).first()).toBeVisible(); // the same numbers as a search row (UX-05)
    await expect(results(page).getByText(/Prerequisites met: \d+ courses? unlocked/)).toBeVisible();
    await expect(page).toHaveURL(/\/discover$/); // inputs never go into the URL

    await page.reload();
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(results(page).getByText(/All results are based on 00105/)).toBeVisible();

    await page.getByRole("button", { name: "Remove 00105" }).click();
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("No courses yet.")).toBeVisible();
  });

  test("autocomplete: Enter acts on the text as typed, never on a stale list; Escape closes first", async ({ page }) => {
    await page.goto("/discover");
    const box = page.getByRole("combobox", { name: "Add a course" });
    await box.fill("0010");
    await expect(page.getByRole("option", { name: /00101/ })).toBeVisible();
    await box.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(box).toHaveValue("0010");
    await box.press("5"); // the list for "0010" (00101 first) must not answer this Enter
    await box.press("Enter");
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove 00101" })).toHaveCount(0);
    await expect(box).toHaveValue("");
    await expect(page).toHaveURL(/\/discover$/);
  });

  test("paste from studieplan imports known codes, reports unknown ones, and shows each input's share", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByText("No courses yet.")).toBeVisible();
    await page.getByText("Paste from studieplan").click();
    await page
      .getByRole("textbox", { name: "Text from studieplan.dtu.dk" })
      .fill("Efterår 2025\n00101 Introduction to Programming  5 ECTS  Bestået 10\n00102 Discrete Mathematics 5 ECTS\n99999 Old course\n");
    await page.getByRole("button", { name: "Add these courses" }).click();
    await expect(page.getByText("Added 2 courses. Not found: 99999.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove 00101" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove 00102" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove 99999" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Your courses" }).getByText("Introduction to Programming")).toBeVisible();
    await expect(results(page).getByText(/For the top 5:/)).toBeVisible();
    await expect(firstRow(page).getByText(/^Based on 0010[12] /).first()).toBeVisible();
    await expect(firstRow(page).getByText(/^\d+%$/).first()).toBeVisible();
  });

  test("interests and pagination: ranks continue on the next page; long text gets a hint", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByText("No courses yet.")).toBeVisible();
    const box = page.getByRole("textbox", { name: /What do you want to learn/ });
    await box.fill("signal processing for audio");
    await page.getByRole("button", { name: "Find courses" }).click();
    await expect(results(page).getByText("All results are based on your interests.")).toBeVisible();
    await expect(firstRow(page)).toContainText("1.");
    await page.getByRole("button", { name: "Next 20 courses" }).click();
    await expect(firstRow(page)).toContainText("21.");
    // Paging keeps the old list until the new one arrives (no skeleton), so focus isn't dropped to <body>.
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
    await page.getByRole("button", { name: "First page" }).click();
    await expect(firstRow(page)).toContainText("Top match in this list");
    await page.reload();
    await expect(box).toHaveValue("signal processing for audio");
    await box.fill("word ".repeat(200));
    await expect(page.getByText("We only read about the first 200 words.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("We only read about the first 200 words.")).toBeVisible(); // also for restored text
  });

  test("a weak best match says so", async ({ page }) => {
    await page.goto("/discover");
    await page.getByRole("textbox", { name: /What do you want to learn/ }).fill("qwerty asdf zxcv");
    await page.getByRole("button", { name: "Find courses" }).click();
    await expect(results(page).getByText(/None of these is a strong match/)).toBeVisible();
  });

  test("a release without embeddings explains itself, with a retry; ?add= leaves the URL", async ({ page }) => {
    await page.goto("/discover?add=00701");
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole("button", { name: "Remove 00701" })).toBeVisible();
    await expect(results(page).getByText("Suggestions aren't available in this version of the course catalogue yet.")).toBeVisible();
    await expect(results(page).getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(results(page).getByRole("link", { name: "search the catalogue" })).toBeVisible();
  });

  test("a long basket collapses", async ({ page }) => {
    await page.addInitScript(() => {
      const basket = Array.from({ length: 12 }, (_, i) => ({ code: `009${10 + i}`, title: `Course ${i}` }));
      localStorage.setItem("discover", JSON.stringify({ basket, interests: "" }));
    });
    await page.goto("/discover");
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(5);
    await page.getByRole("button", { name: "Show all 12" }).click();
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(12);
    await expect(results(page).getByText(/^\+\d+ more$/).first()).toBeVisible(); // 12 inputs: top 3 and the rest
  });

  test("Danish", async ({ page }) => {
    await page.goto("/da/discover");
    await expect(page.getByRole("heading", { level: 1, name: "Find kurser" })).toBeVisible();
    await page.getByRole("combobox", { name: "Tilføj et kursus" }).fill("00450");
    await page.getByRole("combobox", { name: "Tilføj et kursus" }).press("Enter");
    await expect(results(page).getByText(/^Alle forslag er ud fra 00450/)).toBeVisible();
  });
});

test.describe("similar courses on the course page", () => {
  test("listed with their numbers, with a way into /discover", async ({ page }) => {
    await page.goto("/course/00105");
    const similar = page.getByRole("region", { name: "Similar courses" });
    await expect(similar.getByRole("listitem")).toHaveCount(5); // the phone list is hidden at this width
    await expect(similar.locator("ol").getByRole("link", { name: /00105/ })).toHaveCount(0); // never the course itself
    await similar.getByRole("link", { name: "More courses like 00105" }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole("button", { name: "Remove 00105" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Your courses" }).getByText("Algorithms and Data Structures 1")).toBeVisible();
  });

  test("hidden when recommend_courses answers 503", async ({ page }) => {
    const res = await page.goto("/course/00701");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Similar courses" })).toHaveCount(0);
  });
});

test("the search page sends mode=submit so long queries can rank by meaning", async ({ request }) => {
  // The call log is shared with tests running in parallel (one clears it), so retry until our call is in it.
  await expect(async () => {
    await request.get("/search?q=courses+about+the+mathematics+of+signals");
    const calls: string[] = await (await request.get(`${API}/__calls?keep`)).json(); // ?keep: other tests count calls in this log
    const mine = calls.filter((c) => decodeURIComponent(c).includes("query=courses about the mathematics of signals"));
    expect(mine.length).toBeGreaterThan(0);
    for (const c of mine) expect(c).toContain("mode=submit");
  }).toPass();
});

test.describe("discover without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the form posts (no interests in the URL), keeps its fields and pages", async ({ page }) => {
    await page.goto("/discover");
    expect(await page.content()).toContain("Adding courses needs JavaScript."); // in <noscript>: Playwright's no-JS mode still parses it as text
    await page.getByRole("textbox", { name: /What do you want to learn/ }).fill("machine learning");
    await page.getByRole("button", { name: "Find courses" }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByText("All results are based on your interests.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: /What do you want to learn/ })).toHaveValue("machine learning");
    await page.getByRole("button", { name: "Next 20 courses" }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(firstRow(page)).toContainText("21.");
  });
});

test("the header's mark and controls share one row on a 320 px phone, and the nav fits on the row below, in both languages", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ["/discover", "/da/discover"]) {
    await page.goto(path);
    const [mark, controls] = await page.evaluate(() => [...document.querySelectorAll("header > div > :not(nav)")].map((e) => e.getBoundingClientRect().top));
    expect(Math.abs(mark - controls), path).toBeLessThan(12);
    expect(await page.locator("header nav").evaluate((n) => n.scrollWidth <= n.clientWidth), path).toBe(true);
  }
});
