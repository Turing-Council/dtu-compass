import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// The home page (SRCH-01, SRCH-02, SRCH-06, UX-01): search with its panel, compass, quick filters and the most taken courses.
const search = (page: Page) => page.getByRole("combobox", { name: "Search courses" });
const needle = (page: Page) => page.locator("main [aria-live=polite]").filter({ hasText: "The needle points at" });
const cards = (page: Page) => page.getByRole("region", { name: /courses$/ }).getByRole("listitem").filter({ visible: true });

test("the courses most students take, as the server sorts them; four, six or eight for the width", async ({ page, request }) => {
  const top = (await (await request.get(`http://localhost:${PORTS.api}/api/v1/search_courses?sort=students_per_term&order=desc&limit=8`)).json()).items.map((c: { code: string }) => c.code);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(cards(page)).toHaveCount(8);
  for (const [i, code] of top.entries()) await expect(cards(page).nth(i)).toContainText(code);
  await expect(page.getByText(/^Showing 8 of \d+ courses$/)).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(cards(page)).toHaveCount(6);
  await expect(page.getByText(/^Showing 6 of/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cards(page)).toHaveCount(4);
  await expect(page.getByText(/^Showing 4 of/)).toBeVisible();
  await page.getByRole("link", { name: /^Show all \d+ courses$/ }).click();
  await expect(page).toHaveURL(/\/search$/);
});

test("results come while you type; the needle's card gives way, arrows and Enter open a course, Esc clears and closes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(needle(page)).toBeVisible();
  await expect(search(page)).toHaveAttribute("aria-expanded", "false");
  await search(page).click();
  await expect(page.getByRole("option", { name: "light workload in spring" })).toBeVisible();
  await expect(needle(page)).toBeHidden();
  await search(page).fill("algorithms");
  await expect(page.getByRole("option", { name: /00105/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(search(page)).toHaveAttribute("aria-expanded", "false");
  await expect(needle(page)).toBeVisible();

  await search(page).fill("algorithms");
  await expect(page.getByRole("option", { name: /00105/ })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/course\/\d{5}$/);
});

/** Holds the server functions' answers back for `ms`; gives the number of questions asked so far. */
async function slowAnswers(page: Page, ms: number) {
  let asked = 0;
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    asked++;
    await new Promise((r) => setTimeout(r, ms));
    await route.continue().catch(() => {}); // the page may be gone
  });
  return () => asked;
}

test("words typed before the scripts are ready stay in the field and are searched", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let go = () => {};
  const ready = new Promise<void>((r) => (go = r));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await ready;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await search(page).click();
  await page.keyboard.type("algorithm");
  go();
  await expect(page.getByRole("option", { name: /00105/ })).toBeVisible();
  await page.keyboard.type("s");
  await expect(search(page)).toHaveValue("algorithms");
  await expect(page.getByRole("option", { name: /00105/ })).toBeVisible();
});

test("on a phone, words typed before the scripts are ready go along into the search window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let go = () => {};
  const ready = new Promise<void>((r) => (go = r));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await ready;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await search(page).click();
  await page.keyboard.type("algorithm");
  go();
  const field = page.getByRole("dialog").getByRole("combobox");
  await expect(async () => {
    if (!(await field.isVisible())) await search(page).click({ timeout: 500 });
    await expect(field).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(field).toHaveValue("algorithm");
});

test("Enter before the answer waits for the filters; without an answer it searches the plain words", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  await search(page).fill("algorithms spring");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search\?period=spring&q=algorithms$/);

  await page.goto("/", { waitUntil: "networkidle" });
  await slowAnswers(page, 20_000);
  await search(page).fill("algorithms spring");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Search", exact: true })).toHaveAttribute("aria-busy", "true");
  await expect(page).toHaveURL(/\/search\?q=algorithms(\+|%20)spring$/, { timeout: 4000 });
});

test("one question at a time: of the words typed meanwhile only the newest are asked", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  const asked = await slowAnswers(page, 1200);
  await search(page).click();
  await page.keyboard.type("algorithm", { delay: 330 }); // slower than the pause, so every letter is a question
  await expect(page.getByRole("option", { name: /00105/ })).toBeVisible({ timeout: 10_000 });
  expect(asked()).toBeLessThanOrEqual(5);
});

test("more than 200 letters: the panel and the result page both answer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const long = "algorithms and data structures ".repeat(9).trim();
  await page.goto("/", { waitUntil: "networkidle" });
  await search(page).fill(long);
  await expect(page.getByText("No course matches")).not.toHaveCount(0);
  await expect(page.getByText("We could not search right now")).toHaveCount(0);
  expect((await page.goto(`/search?q=${encodeURIComponent(long)}`))!.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
});

for (const [width, base] of [[1440, ""], [1024, ""], [1440, "/da"], [1280, "/da"], [1024, "/da"]] as const)
  test(`the page keeps its length when the panel opens (${width} px${base})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      localStorage.setItem("searches", JSON.stringify(["thermodynamics", "statistics", "robots"]));
      localStorage.setItem("discover", JSON.stringify({ basket: [{ code: "00105" }, { code: "00110" }, { code: "00120" }] }));
    });
    await page.goto(base || "/", { waitUntil: "networkidle" });
    const length = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await length();
    const field = page.getByRole("combobox").first();
    await field.click();
    await expect(page.getByRole("option").first()).toBeVisible();
    expect(await length()).toBe(before);
    await field.fill("spring");
    await expect(page.getByRole("option", { name: /^00\d{3}/ })).toHaveCount(3);
    expect(await length()).toBe(before);
  });

test("an example fills the field and shows its results; a press beside the empty field closes the panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("link", { name: "light workload in spring" }).click();
  await expect(search(page)).toHaveValue("light workload in spring");
  await expect(search(page)).toBeFocused();
  await page.getByRole("button", { name: "Clear the field" }).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test("the compass: the live one takes over without a jump, and the card follows the mouse", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shift: number };
    w.shift = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.shift += (e as unknown as { value: number }).value))).observe({ type: "layout-shift", buffered: true });
  });
  await page.setViewportSize({ width: 1024, height: 900 }); // the narrow card, with a line of its own for the workload
  await page.goto("/");
  const live = page.locator('canvas[data-compass="live"]');
  await expect(live).toBeVisible({ timeout: 10_000 });
  const rest = await needle(page).getByRole("link").getAttribute("href");
  const height = (await needle(page).boundingBox())!.height;
  const box = (await live.boundingBox())!;
  for (const [x, y] of [[0.45, 0.3], [0.62, 0.45], [0.35, 0.6]]) await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 4 });
  await expect(needle(page).getByRole("link")).not.toHaveAttribute("href", rest!);
  await expect(needle(page)).toContainText(/average|pass|grades/i);
  expect((await needle(page).boundingBox())!.height).toBe(height);
  await page.mouse.move(2, 2);
  await expect(needle(page).getByRole("link")).toHaveAttribute("href", rest!);
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.01);
});

test("a filter menu counts while you choose and opens the list with the choice; the back button returns home", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/");
  await page.getByRole("button", { name: "Term", exact: true }).click();
  await page.getByRole("checkbox", { name: "Spring" }).check();
  const show = page.getByRole("link", { name: /^Show \d+ courses?$/ });
  const all = Number((await page.getByRole("heading", { level: 2, name: /courses$/ }).textContent())!.match(/\d+/)![0]);
  await expect.poll(async () => Number((await show.textContent())!.match(/\d+/)![0])).toBeLessThan(all);
  const n = (await show.textContent())!.match(/\d+/)![0];
  await show.click();
  await expect(page).toHaveURL(/\/search\?period=spring$/);
  await expect(page.getByRole("heading", { name: `${n} courses` })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What do you want to study?");
});

test("the workload menu stops once at Light and once at Light to normal, with the words of Find courses (SRCH-02)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/");
  await page.getByRole("button", { name: "Workload", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Workload" });
  await slider.focus();
  await expect(slider).toHaveAttribute("aria-valuetext", "Any");
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "Light");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "Light to normal");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "Up to 3.7");
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("link", { name: /^Show \d+ courses?$/ }).click();
  await expect(page).toHaveURL(/\/search\?workload_max=3\.6$/);
  await expect(page.getByRole("link", { name: "Remove Light to normal workload" })).toBeVisible();
});

test("closing a filter menu forgets the choice", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/");
  await page.getByRole("button", { name: "Level", exact: true }).click();
  await page.getByRole("checkbox", { name: "Master (MSc)" }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Level", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Master (MSc)" })).not.toBeChecked();
});

test("sort and course menu: real addresses, and a saved course stays saved after a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/");
  await page.getByRole("button", { name: "Sort by Most taken" }).click();
  await expect(page.getByRole("menuitem", { name: "Highest average" })).toHaveAttribute("href", "/search?sort=avg_grade&order=desc");
  await page.keyboard.press("Escape");
  const first = cards(page).first();
  await first.getByRole("button", { name: /^More for/ }).click();
  await expect(page.getByRole("menuitem", { name: "Open on kurser.dtu.dk" })).toHaveAttribute("target", "_blank");
  await page.getByRole("menuitem", { name: "Save", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await page.reload();
  await expect(first.getByRole("button", { name: /save/i })).toHaveAttribute("aria-pressed", "true");
});

test("on a phone the field opens the search over the screen, and Filters a sheet", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/");
  await search(page).tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).tap();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Filters", exact: true }).tap();
  await expect(dialog.getByRole("checkbox", { name: "Autumn" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /^Show \d+ courses$/ })).toBeVisible();
  await context.close();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the compass, the needle's course and the courses are in the page, and the form searches", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator('svg[viewBox="0 0 660 612"]')).toBeVisible();
    await expect(needle(page).getByRole("link")).toHaveAttribute("href", /^\/course\/\d{5}$/);
    await expect(cards(page)).toHaveCount(8);
    await search(page).fill("algorithms");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\/search\?q=algorithms/);
  });
});

test("when the catalogue does not answer, the page says so with a 5xx", async ({ request }) => {
  expect((await request.get(`http://localhost:${PORTS.downWeb}/`)).status()).toBeGreaterThanOrEqual(500);
});

test("at 1024 px in Danish the names have room", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/da", { waitUntil: "networkidle" });
  await page.getByRole("combobox").first().fill("algorithms");
  const name = page.getByRole("option", { name: /00105/ }).locator(".text-body");
  expect((await name.boundingBox())!.width).toBeGreaterThan(180);
});
