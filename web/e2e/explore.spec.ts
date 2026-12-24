import { existsSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { PORTS, serverLog } from "../playwright.config";

// Explore (I-4, D5): /search is search and the recommender in one page. Old URLs redirect in one hop with the query kept;
// the intent box turns a sentence into chips; rows say why they are shown; + Plan and + Compare work from any card.

const results = (page: Page) => page.locator("#results");
const hydrated = (page: Page, path: string) => page.goto(path, { waitUntil: "networkidle" });

test("old URLs redirect to /search in one hop, keeping the query and /da", async ({ request }) => {
  for (const [from, to] of [
    ["/discover", "/search"],
    ["/discover?add=00105&x=1", "/search?add=00105&x=1"],
    ["/da/discover", "/da/search"],
    ["/recommender", "/search"],
    ["/da/recommender?a=b", "/da/search?a=b"],
    ["/browse?eng=language", "/search?lang=English"],
  ]) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(301);
    const location = new URL(res.headers().location, "http://x");
    expect(location.pathname + location.search, from).toBe(to);
    expect((await request.get(location.pathname + location.search, { maxRedirects: 0 })).status(), `${from}: no chain`).toBe(200);
  }
});

test("an old /discover?add link opens Explore with that course in More like this", async ({ page }) => {
  await page.goto("/discover?add=00105");
  await expect(page).toHaveURL(/\/search\?add=00105$/);
  await expect(page.getByRole("heading", { level: 2, name: "More like 00105" })).toBeVisible();
  await expect(results(page).getByText(/^Like 00105$/).first()).toBeVisible(); // the reason, from reasons[].similar_to
});

test("the intent box: a sentence becomes editable, removable chips and live results", async ({ page }) => {
  await hydrated(page, "/search");
  await page.getByRole("searchbox", { name: "What are you looking for?" }).fill("algorithms not too heavy autumn");
  await expect(page).toHaveURL(/workload_max=3/);
  await expect(page).toHaveURL(/period=autumn/);
  await expect(page).toHaveURL(/q=algorithms(&|$)/);
  await expect(page.getByText("Turned into filters: “not too heavy”, “autumn”.")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "What are you looking for?" })).toHaveValue("algorithms not too heavy autumn"); // the student's words stay
  const chips = page.getByRole("list", { name: "Active filters" });
  // Change a chip's value in place: its menu lists the other steps.
  await chips.getByLabel("Change Workload ≤ 3").click();
  await chips.getByRole("link", { name: "Workload ≤ 4" }).click();
  await expect(page).toHaveURL(/workload_max=4/);
  // Remove one.
  await chips.getByRole("link", { name: /Autumn \(remove\)/ }).click();
  await expect(page).not.toHaveURL(/period=autumn/);
  await expect(page).toHaveURL(/q=algorithms/);
});

test("two quick filter changes both land in the URL", async ({ page }) => {
  await hydrated(page, "/search?q=algorithms");
  // Ticked back to back, before the first navigation commits: the second must build on the first.
  await page.getByRole("group", { name: "Level" }).getByRole("checkbox", { name: /BSc/ }).check();
  await page.getByRole("group", { name: "Language" }).getByRole("checkbox", { name: /English/ }).check();
  await expect(page).toHaveURL(/level=BSc/);
  await expect(page).toHaveURL(/lang=English/);
  await expect(page.getByRole("group", { name: "Level" }).getByRole("checkbox", { name: /BSc/ })).toBeChecked();
});

test("with two or more inputs, each recommendation says how much each one adds (REC-04)", async ({ page }) => {
  await page.goto("/search?like=00105&like=00101&q=graphs");
  const card = results(page).locator("ol > li").first();
  await expect(card.getByText(/^Based on 00105 \d+%$/)).toBeVisible();
  await expect(card.getByText(/^Based on your interests \d+%$/)).toBeVisible();
  // One input: nothing to split.
  await page.goto("/search?like=00105");
  await expect(results(page).getByText(/^Based on /)).toHaveCount(0);
});

test("untrusted words from the intent box are shown as text, never as markup", async ({ page }) => {
  await hydrated(page, "/search");
  await page.getByRole("searchbox", { name: "What are you looking for?" }).fill('<img src=x onerror="window.pwned=1"> fits my tuesday');
  await expect(page.getByText("Not used: “fits my tuesday”.")).toBeVisible();
  await expect(page.locator("img[src=x]")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
});

test("the bare page opens with a row that says why; cards keep n in each value's tooltip, not on the card", async ({ page }) => {
  await page.goto("/search");
  const row = page.getByRole("region", { name: "Highly rated, light workload" });
  await expect(row.getByText("The best rating for the workload, among courses with at least 10 evaluation responses.")).toBeVisible();
  await expect(row.getByText(/n = /)).toHaveCount(0); // maintainer decision 2026-12-12: no printed n on cards
  await expect(row.locator("[title^='Based on'][title$=' students']").first()).toBeAttached(); // UX-05: the sample size is still there
  // No plan, no basket in this browser: no personal rows, and no empty stand-ins for them.
  await expect(page.getByRole("region", { name: "Fits your plan" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "More like your basket" })).toHaveCount(0);
});

test("+ Plan adds the course to a plan in one tap; More like this fills the basket row", async ({ page }) => {
  await hydrated(page, "/search?q=00105");
  const card = results(page).locator("li", { hasText: "00105" }).first();
  const plan = card.getByRole("link", { name: "Plan", exact: true });
  await plan.click();
  await expect(plan).toHaveAttribute("data-done", ""); // T1: "+" became a check, one pulse
  await expect(page.getByText(/^Added 00105 to “My plan”, \w+ \d{4}\./)).toBeVisible();
  const items = await page.evaluate(() => JSON.parse(localStorage.getItem("plans") ?? "{}").plans?.[0]?.versions?.at(-1)?.plan?.items?.map((i: { code: string }) => i.code));
  expect(items).toEqual(["00105"]);
  await plan.click();
  await expect(page.getByText("00105 is already in “My plan”.")).toBeVisible();

  await card.getByRole("link", { name: "More like this" }).click();
  await expect(page).toHaveURL(/like=00105/);
  await page.goto("/search", { waitUntil: "networkidle" });
  const basket = page.getByRole("region", { name: "More like your basket" });
  await expect(basket.getByText(/^Like 00105$/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Fits your plan" })).toBeVisible(); // the plan made above
});

test("+ Compare fills a tray that survives a reload and links to /compare", async ({ page }) => {
  await hydrated(page, "/search");
  const cards = results(page).locator("ol > li");
  const first = cards.nth(0).getByRole("link", { name: "Compare", exact: true });
  await first.click();
  await cards.nth(1).getByRole("link", { name: "Compare", exact: true }).click();
  await expect(first).toHaveAttribute("data-done", "");
  const tray = page.getByRole("region", { name: "Compare tray" });
  await expect(tray.getByRole("link", { name: "Compare 2" })).toHaveAttribute("href", /^\/compare\?c=\w+,\w+$/);
  await page.reload({ waitUntil: "networkidle" });
  await expect(tray.getByRole("link", { name: "Compare 2" })).toBeVisible();
  await expect(first).toHaveAttribute("data-done", "still"); // already in the tray at load: a check, no pulse
  await tray.getByRole("button", { name: "Clear" }).click();
  await expect(tray.getByRole("link", { name: /^Compare \d/ })).toHaveCount(0);
  await expect(first).not.toHaveAttribute("data-done"); // back to "+"
});

test("Not this hides a course and is a removable chip", async ({ page }) => {
  await hydrated(page, "/search?q=algorithms");
  await expect(results(page).getByRole("link", { name: /Algorithms and Data Structures 1/ })).toBeVisible();
  await results(page).locator("li", { hasText: "00105" }).first().getByRole("link", { name: "Not this" }).click();
  await expect(page).toHaveURL(/not=00105/);
  await expect(results(page).getByRole("link", { name: /Algorithms and Data Structures 1/ })).toHaveCount(0);
  await page.getByRole("list", { name: "Active filters" }).getByRole("link", { name: /Not 00105/ }).click();
  await expect(results(page).getByRole("link", { name: /Algorithms and Data Structures 1/ })).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the form still searches and More like this still works", async ({ page }) => {
    await page.goto("/search");
    await page.getByRole("searchbox", { name: "What are you looking for?" }).fill("algorithms");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=algorithms/);
    await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();
    await results(page).locator("li", { hasText: "00105" }).first().getByRole("link", { name: "More like this" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "More like 00105" })).toBeVisible();
  });
});

// Coordinator bug: /discover's useActionState held a React element as its initial state, so every server render logged
// "Failed to serialize an action for progressive enhancement". Explore passes no elements as server-action state.
test("rendering Explore logs no server-action serialisation error", async ({ request }) => {
  const log = serverLog(PORTS.web);
  test.skip(!existsSync(log), "the web server was started outside this config");
  for (const path of ["/search", "/search?q=algorithms", "/search?like=00105", "/da/search"]) expect((await request.get(path)).status()).toBe(200);
  expect(readFileSync(log, "utf8")).not.toContain("Failed to serialize");
});

test("Hick (T9): the order shows once a sort is chosen; ECTS and department sit under More filters", async ({ page }) => {
  await hydrated(page, "/search?q=algorithms");
  await expect(page.getByLabel("Order")).toHaveCount(0);
  await page.getByLabel("Sort by").selectOption("title");
  await expect(page).toHaveURL(/sort=title/);
  await expect(page.getByLabel("Order")).toBeVisible();
  const more = page.locator("#filters details"); // More filters
  await expect(more).not.toHaveAttribute("open");
  await more.locator("summary").click(); // closed content is out of the accessibility tree: open it first
  await expect(more.getByRole("group", { name: "Department" })).toBeVisible();
  await hydrated(page, "/search?q=algorithms&ects_min=5");
  await expect(more).toHaveAttribute("open", ""); // a set filter inside keeps it open
  // Clearing the last filter inside doesn't fold it away under the student's focus.
  const min = page.getByLabel("Minimum ECTS");
  await min.fill("");
  await min.press("Tab");
  await expect(page).not.toHaveURL(/ects_min/);
  await expect(more).toHaveAttribute("open", "");
});
