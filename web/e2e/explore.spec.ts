import { existsSync, readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { PORTS, serverLog } from "../playwright.config";

// Find courses (/search): search, filters, sorting and "courses like these" in one page (SRCH-01 to SRCH-08, REC-01, REC-07,
// REC-08). Old URLs redirect in one hop with the query kept. The address holds the words, every filter, the order and
// the list of courses; the compare bar stays in this browser.

const hydrated = (page: Page, path: string) => page.goto(path, { waitUntil: "networkidle" });
const cards = (page: Page) => page.locator("[data-card-link]");
const card = (page: Page, code: string) => page.locator("li", { has: page.locator(`[data-card-menu="${code}"]`) });
const field = (page: Page) => page.getByRole("searchbox", { name: "Search courses" });
const chips = (page: Page) => page.getByRole("list", { name: "Chosen filters" });
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
async function press(page: Page, code: string, item: string) {
  await expect(page.getByRole("menu")).toHaveCount(0); // the one before has faded out
  await page.getByRole("button", { name: `More for ${code}` }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}
const group = (page: Page, name: string): Locator => page.getByRole("group", { name });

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

test("an old /discover?add link opens the list of courses like that one", async ({ page }) => {
  await page.goto("/discover?add=00105");
  await expect(heading(page)).toHaveText("More like 00105");
  await expect(cards(page).first()).toBeVisible();
});

test.describe("searching", () => {
  test("a sentence becomes chips that can be taken away; the words stay in the field (SRCH-01, SRCH-07)", async ({ page }) => {
    await hydrated(page, "/search");
    await field(page).fill("algorithms not too heavy autumn");
    await field(page).press("Enter");
    await expect(page).toHaveURL(/workload_max=3/);
    await expect(page).toHaveURL(/period=autumn/);
    await expect(page).toHaveURL(/q=algorithms(&|$)/);
    await expect(field(page)).toHaveValue("algorithms not too heavy autumn");
    await expect(chips(page).getByRole("link")).toHaveCount(2);
    await chips(page).getByRole("link", { name: "Remove Autumn" }).click();
    await expect(page).not.toHaveURL(/period=autumn/);
    await expect(page).toHaveURL(/q=algorithms/);
    await page.goBack();
    await expect(chips(page).getByRole("link", { name: "Remove Autumn" })).toBeVisible();
  });

  test("the field says what counts: Clear filters, Back and a cross end the sentence; a filter by hand stays with the next words (SRCH-07)", async ({ page }) => {
    await hydrated(page, "/search");
    const ask = async (words: string) => {
      await field(page).fill(words);
      await field(page).press("Enter");
    };
    await ask("not too heavy autumn");
    await expect(chips(page).getByRole("link")).toHaveCount(2);
    await expect(field(page)).toHaveValue("not too heavy autumn");
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(field(page)).toHaveValue("");
    await expect(page).toHaveURL(/\/search$/); // the address has followed, so Back has a step of its own
    await ask("not too heavy");
    await expect(page).toHaveURL(/\/search\?workload_max=3[^&]*$/);
    await page.goBack();
    await expect(chips(page).getByRole("link")).toHaveCount(0);
    await expect(field(page)).toHaveValue("");

    await ask("algorithms autumn");
    await expect(page).toHaveURL(/period=autumn/);
    await chips(page).getByRole("link", { name: "Remove Autumn" }).click();
    await expect(field(page)).toHaveValue("algorithms");
    await group(page, "Term").getByRole("checkbox", { name: "Autumn" }).check();
    await expect(page).toHaveURL(/period=autumn/);
    await ask("data");
    await expect(page).toHaveURL(/q=data/);
    await expect(page).toHaveURL(/period=autumn/);
  });

  test("a link with many words keeps its search and blames no filter (SRCH-01)", async ({ page }) => {
    await page.goto(`/search?q=${"algorithms ".repeat(25)}`);
    await expect(field(page)).toHaveValue(/^algorithms algorithms/);
    await expect(heading(page)).toContainText("No course matches");
    await expect(page.getByText(/filter in this link/)).toHaveCount(0);
  });

  test("without a connection a filter and a search keep the page and say why (UX-04)", async ({ page, context }) => {
    await hydrated(page, "/search");
    await context.setOffline(true);
    const message = page.getByRole("region", { name: "Messages" }).getByText("You have no internet connection. Try again when you are online.");
    const autumn = group(page, "Term").getByRole("checkbox", { name: "Autumn" });
    await autumn.click();
    await expect(message).toBeVisible();
    await expect(autumn).not.toBeChecked();
    await field(page).fill("algorithms");
    await field(page).press("Enter");
    await expect(cards(page)).toHaveCount(24);
    await expect(field(page)).toHaveValue("algorithms");
    await expect(page).toHaveURL(/\/search$/);
    await context.setOffline(false);
    await field(page).press("Enter");
    await expect(heading(page)).toHaveText("2 courses");
  });

  test("words are shown as text, never as markup (SEC-06)", async ({ page }) => {
    await hydrated(page, "/search");
    await field(page).fill('<img src=x onerror="window.pwned=1">');
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(heading(page)).toHaveText('No course matches “<img src=x onerror="window.pwned=1">”');
    await expect(page.locator("img[src=x]")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
  });

  test("no match offers the first word that finds something and courses many students take (SRCH-05)", async ({ page }) => {
    await page.goto("/search?q=zzzz+algorithms");
    await expect(heading(page)).toHaveText("No course matches “zzzz algorithms”");
    await expect(page.getByRole("heading", { level: 2, name: "Or start with a course many students take" })).toBeVisible();
    await expect(cards(page)).toHaveCount(4);
    await page.getByRole("link", { name: "Search “algorithms”" }).click();
    await expect(heading(page)).toHaveText("2 courses");
  });

  test("a teacher's name is said only when the course data confirms it", async ({ page }) => {
    await page.goto("/search?teacher=t-ab&tname=Astrid+Bjerregaard");
    await expect(chips(page)).toContainText("Taught by Astrid Bjerregaard");
    await page.goto("/search?teacher=t-ab&tname=Someone+Else");
    await expect(chips(page).getByRole("link")).toHaveCount(1);
    await expect(page.getByText("Someone Else")).toHaveCount(0);
  });

  test("a filter this link has wrong is left out, said once, and the address is corrected", async ({ page }) => {
    await hydrated(page, "/search?q=algorithms&level=XX");
    await expect(page.getByText("One filter in this link is not valid", { exact: true })).toBeVisible();
    await expect(heading(page)).toHaveText("2 courses");
    await expect(page).toHaveURL(/\/search\?q=algorithms$/);
    await page.getByRole("button", { name: "Close the message" }).click();
    await expect(page.getByText("One filter in this link is not valid", { exact: true })).toHaveCount(0);
  });
});

test.describe("filters and order", () => {
  test("two quick changes both land in the address, and the count follows", async ({ page }) => {
    await hydrated(page, "/search?q=algorithms");
    // Ticked back to back, before the first answer is there: the second must build on the first.
    await group(page, "Level").getByRole("checkbox", { name: /Bachelor/ }).check();
    await group(page, "Term").getByRole("checkbox", { name: "Autumn" }).check();
    await expect(page).toHaveURL(/level=BSc/);
    await expect(page).toHaveURL(/period=autumn/);
    await expect(group(page, "Level").getByRole("checkbox", { name: /Bachelor/ })).toBeChecked();
    await expect(heading(page)).toHaveText("1 course");
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/\/search\?q=algorithms$/);
    await expect(heading(page)).toBeFocused();
  });

  test("a time of the week is one press for both terms", async ({ page }) => {
    await hydrated(page, "/search");
    await page.getByRole("button", { name: /^Mon 8/ }).click();
    await expect(page).toHaveURL(/slot=E1A&slot=F1A/);
    await expect(chips(page).getByRole("link")).toHaveCount(1);
    await page.getByRole("button", { name: /^Mon 8/ }).click();
    await expect(page).not.toHaveURL(/slot=/);
  });

  test("a slider moves with the keyboard and asks once it stands still", async ({ page }) => {
    await hydrated(page, "/search");
    const slider = page.getByRole("slider", { name: "Pass rate" });
    await slider.focus();
    for (let i = 0; i < 16; i++) await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/pass_pct_min=80/);
    await expect(chips(page)).toContainText("80% or more");
    await expect(slider).toBeFocused();
  });

  test("the workload slider stops once at Light and once at Light to normal (SRCH-02)", async ({ page }) => {
    await hydrated(page, "/search");
    const slider = page.getByRole("slider", { name: "Workload" });
    await slider.focus();
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", "Light");
    await expect(page).toHaveURL(/workload_max=3.1$/);
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuetext", "Light to normal");
    await expect(page).toHaveURL(/workload_max=3.6$/);
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuetext", "3.7");
    await page.keyboard.press("End");
    await expect(page).toHaveURL(/\/search$/);
  });

  test("the week shows the plan and follows it when another tab adds a course", async ({ page, context }) => {
    await context.clock.setSystemTime(new Date("2026-10-01T10:00:00Z"));
    const plan = { title: "My first plan", programme: null, start_term: "2026-autumn", ects_target: 30, items: [] };
    await context.addInitScript((p) => localStorage.getItem("plans") ?? localStorage.setItem("plans", p), JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", cursor: 0, versions: [{ label: "", at: 1, plan }] }] }));
    await hydrated(page, "/search");
    const planned = page.getByRole("button", { name: /00105 in your plan/ });
    await expect(planned).toHaveCount(0);
    const other = await context.newPage();
    await hydrated(other, "/search?q=00105");
    await press(other, "00105", "Add to plan…");
    await other.getByRole("dialog", { name: "Add 00105 to your plan" }).getByRole("button", { name: /^Add to Spring 2027/i }).click();
    await expect(planned.first()).toBeVisible();
  });

  test("filters that leave nothing offer ways out that give courses (SRCH-05)", async ({ page }) => {
    await page.goto("/search?q=algorithms&level=MSc&period=autumn");
    await expect(page.getByRole("heading", { level: 2, name: "No course matches all of this" })).toBeVisible();
    await page.getByRole("link", { name: "Without Master (MSc): 1 course" }).click();
    await expect(heading(page)).toHaveText("1 course");
    await expect(page).toHaveURL(/\/search\?q=algorithms&period=autumn$/);
  });

  test("the rarer filters are under More filters, open when one of them is on (UX-06)", async ({ page }) => {
    await hydrated(page, "/search?q=algorithms");
    const more = page.getByRole("button", { name: "More filters" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(group(page, "Department")).toBeVisible();
    await hydrated(page, "/search?q=algorithms&dept=00");
    await expect(group(page, "Department")).toBeVisible();
  });

  test("sorting: each order from its best end, the same press turns it around (SRCH-03)", async ({ page }) => {
    await hydrated(page, "/search?q=algorithms");
    const sort = page.getByRole("button", { name: /^Sort by/ }).filter({ visible: true });
    await expect(sort).toHaveAccessibleName("Sort by Best match");
    for (const [name, url] of [
      ["Lowest fail rate", /sort=fail_pct/],
      ["Title, A to Z", /sort=title/],
      ["Fewest ECTS", /sort=ects/],
      ["Best rated", /sort=rating&order=desc/],
    ] as const) {
      await sort.click();
      await page.getByRole("menuitemradio", { name }).click();
      await expect(page).toHaveURL(url);
      await expect(sort).toBeFocused();
    }
    await sort.click();
    await page.getByRole("menuitem", { name: "Reverse the order" }).click();
    await expect(sort).toHaveAccessibleName("Sort by Lowest rated");
    await sort.click();
    // A key in the same instant as the click is lost. Not toBeVisible: that is also true of the menu before, which still fades out.
    await expect(page.getByRole("menu")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sort).toBeFocused();
    // Best match is for words only.
    await hydrated(page, "/search?level=BSc");
    await expect(sort).toHaveAccessibleName("Sort by Most taken");
    await sort.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Best match" })).toHaveCount(0);
  });
});

test("Show more adds the next courses below and goes to the first of them", async ({ page }) => {
  await hydrated(page, "/search");
  await expect(cards(page)).toHaveCount(24);
  await page.getByRole("link", { name: "Show 24 more" }).click();
  await expect(cards(page)).toHaveCount(48);
  await expect(cards(page).nth(24)).toBeFocused();
  await page.getByRole("link", { name: "Show 6 more" }).click();
  await expect(cards(page)).toHaveCount(54);
  await expect(cards(page).nth(48)).toBeFocused();
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.getByText(/^That’s all \d+ courses$/)).toBeVisible();
  const codes = await page.locator("[data-card-menu]").evaluateAll((all) => all.map((b) => b.getAttribute("data-card-menu")));
  expect(new Set(codes).size).toBe(codes.length);
});

for (const [device, size] of [["computer", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const)
  test(`after a course from further down, Back shows the same courses at the same place (${device})`, async ({ page }) => {
    await page.setViewportSize(size);
    await hydrated(page, "/search");
    await page.getByRole("link", { name: "Show 24 more" }).click();
    await page.getByRole("link", { name: "Show 6 more" }).click();
    await expect(cards(page)).toHaveCount(54);
    await cards(page).nth(40).scrollIntoViewIfNeeded();
    const at = await page.evaluate(() => scrollY);
    expect(at).toBeGreaterThan(1000);
    await cards(page).nth(40).click();
    await expect(page).toHaveURL(/\/course\//);
    await expect(cards(page)).toHaveCount(0);
    await page.goBack();
    await expect(cards(page)).toHaveCount(54);
    await expect(page.getByText(/^That’s all \d+ courses$/)).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(at);
  });

test.describe("courses like these", () => {
  test("with 20 courses on the list, or 20 hidden, the menu says that it is full (REC-08)", async ({ page }) => {
    await hydrated(page, "/search");
    await page.getByRole("link", { name: "Show 24 more" }).click();
    await expect(cards(page)).toHaveCount(48);
    const codes = await page.locator("[data-card-menu]").evaluateAll((all) => all.map((b) => b.getAttribute("data-card-menu")!));
    const messages = page.getByRole("region", { name: "Messages" });
    const some = codes.filter((c) => c !== "00105").slice(0, 20);
    for (const [path, item, text] of [
      [some.map((c) => `like=${c}`).join("&"), "More like this", "You can have 20 courses on the list. Take one out first."],
      [`like=00105&${some.map((c) => `not=${c}`).join("&")}`, "Not this", "You can hide 20 courses. Show one of them again first."],
    ]) {
      await hydrated(page, `/search?${path}`);
      const url = page.url();
      await press(page, (await page.locator("[data-card-menu]").first().getAttribute("data-card-menu"))!, item);
      await expect(messages.getByText(text)).toBeVisible();
      expect(page.url()).toBe(url);
    }
  });

  test("the list opens courses, each says which one it needs; what is nearest to one of them says so (REC-01, REC-08)", async ({ page }) => {
    await hydrated(page, "/search?like=00105&like=00700");
    await expect(heading(page)).toHaveText("More like 00105 and 00700");
    await expect(page.getByText("Closest courses first", { exact: true })).toBeVisible();
    await expect(cards(page)).toHaveCount(10);
    await expect(page.getByText(/^Most like 00(105|700)$/).first()).toBeVisible();
    await expect(page.getByText(/^Showing the 10 closest courses$/)).toBeVisible();
    const show = page.getByRole("button", { name: /^Show (them|it)$/ });
    await show.click();
    await expect(page.getByText(/^Needs 00105/).first()).toBeVisible();
    await page.getByRole("button", { name: /^Hide (them|it)$/ }).click();
    await expect(page.getByText(/^Needs 00105/)).toHaveCount(0);
  });

  test("Not this takes a course out, ten stay, and Undo puts it back in its place", async ({ page }) => {
    await hydrated(page, "/search?like=00105");
    const second = (await page.locator("[data-card-menu]").nth(1).getAttribute("data-card-menu"))!;
    await press(page, second, "Not this");
    await expect(page).toHaveURL(new RegExp(`not=${second}`));
    await expect(card(page, second)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(10);
    await expect(cards(page).nth(1)).toBeFocused(); // the course that took its place
    await expect(page.getByText("1 course hidden")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator("[data-card-menu]").nth(1)).toHaveAttribute("data-card-menu", second);
    await expect(page).not.toHaveURL(/not=/);
  });

  test("Add a course puts one on the list; the list stays in this browser; Clear goes back to all courses (REC-07)", async ({ page }) => {
    await hydrated(page, "/search?like=00105");
    const add = page.getByRole("button", { name: "Add a course" });
    await add.click();
    const dialog = page.getByRole("dialog", { name: "Add a course" });
    await expect(dialog.getByRole("combobox")).toBeFocused();
    await page.keyboard.type("algorithms");
    await expect(dialog.getByRole("option", { name: /Algorithms and Data Structures 1/ })).toContainText("On the list");
    await expect(dialog.getByRole("option", { name: /Algorithms and Data Structures 2/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(heading(page)).toHaveText("More like 00105 and 00110");
    await expect(add).toBeFocused();
    const kept = () => page.evaluate(() => (JSON.parse(localStorage.getItem("discover") ?? "{}").basket ?? []).map((c: { code: string }) => c.code));
    expect(await kept()).toEqual(["00105", "00110"]);
    await page.getByRole("link", { name: "Clear", exact: true }).click();
    await expect(page).toHaveURL(/\/search$/);
    await expect(heading(page)).toBeFocused();
    expect(await kept()).toEqual([]);
  });

  test("a code we do not know is left out and said; without embeddings the page says so and has no filters", async ({ page }) => {
    await page.goto("/search?like=00105&like=00199");
    await expect(page.getByText("00199 is left out: we don’t know this code")).toBeVisible();
    await expect(cards(page)).toHaveCount(10);
    await page.goto("/search?like=00701");
    await expect(page.getByRole("alert").getByRole("heading", { name: "We can’t find similar courses right now" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/search?like=00701");
    await expect(page.getByRole("heading", { name: "Filters" })).toHaveCount(0);
  });
});

test.describe("the menu of a course", () => {
  test("Compare: the bar stays after a reload, holds four, says each change, and opens /compare", async ({ page }) => {
    await hydrated(page, "/search");
    const codes = (await page.locator("[data-card-menu]").evaluateAll((all) => all.slice(0, 5).map((b) => b.getAttribute("data-card-menu")!)));
    const bar = page.getByRole("region", { name: "Compare" });
    await press(page, codes[0], "Compare");
    await expect(page.getByText(`${codes[0]} added, 1 of 4`)).toBeAttached();
    await press(page, codes[1], "Compare");
    await page.reload({ waitUntil: "networkidle" });
    await expect(bar.getByRole("link", { name: "Compare 2 courses" })).toHaveAttribute("href", `/compare?c=${codes[0]},${codes[1]}`);
    await press(page, codes[2], "Compare");
    await press(page, codes[3], "Compare");
    await expect(bar.getByText("Four is the most").filter({ visible: true })).toBeVisible();
    await press(page, codes[4], "Compare");
    await expect(page.getByRole("region", { name: "Messages" }).getByText("You can compare 4 courses at a time. Take one out first.")).toBeVisible();
    for (const c of codes.slice(0, 4)) await bar.getByRole("button", { name: `Take ${c} out` }).click();
    await expect(bar).toHaveCount(0);
    await press(page, codes[0], "Compare");
    await expect(bar.getByRole("button", { name: "Compare", exact: true })).toHaveAttribute("aria-disabled", "true"); // one is no comparison
    await press(page, codes[1], "Compare");
    await bar.getByRole("link", { name: "Compare 2 courses" }).click();
    await expect(page).toHaveURL(new RegExp(`/compare\\?c=${codes[0]},${codes[1]}$`));
  });

  test("More like this starts a list, and Esc gives the focus back", async ({ page }) => {
    await hydrated(page, "/search?q=00105");
    const more = page.getByRole("button", { name: "More for 00105" });
    await more.click();
    await expect(page.getByRole("menuitem", { name: "Open on kurser.dtu.dk" })).toHaveAttribute("href", /kurser\.dtu\.dk\/course\/\d{4}-\d{4}\/00105$/);
    await expect(page.getByRole("menuitem", { name: "Not this" })).toHaveCount(0); // only in a list of similar courses
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await press(page, "00105", "More like this");
    await expect(heading(page)).toHaveText("More like 00105");
  });
});

test("on a phone the filters are a sheet: the button counts, the list changes behind it, focus comes back (UX-02)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await hydrated(page, "/search?q=algorithms");
  const button = page.getByRole("button", { name: "Filters", exact: true });
  await button.click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("checkbox", { name: "Autumn" }).check();
  await expect(sheet.getByRole("button", { name: "Show 1 course" })).toBeVisible();
  await sheet.getByRole("button", { name: "Show 1 course" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(chips(page).getByRole("link", { name: "Remove Autumn" })).toBeVisible();
});

test("a menu or window that does not load leaves the list as it is, and the next press tries again (UX-04)", async ({ page }) => {
  const chunks = "**/_next/static/chunks/**";
  await page.addInitScript(() => Object.assign(window, { requestIdleCallback: () => 0 })); // nothing is brought early
  await hydrated(page, "/search?like=00105");
  await page.route(chunks, (r) => r.abort());
  const message = page.getByRole("alert").filter({ hasText: "This could not load" });
  for (const button of [page.getByRole("button", { name: /^More for/ }).first(), page.getByRole("button", { name: "Add a course" })]) {
    await button.click();
    await expect(message).toBeVisible();
    await expect(cards(page)).toHaveCount(10);
    await message.getByRole("button", { name: "Close" }).click();
    await expect(button).toBeFocused();
    await page.waitForTimeout(300); // the focus asks for the file again: that is not told a second time
    await expect(message).toHaveCount(0);
  }
  await page.unroute(chunks);
  await page.getByRole("button", { name: "Add a course" }).click();
  await expect(page.getByRole("dialog", { name: "Add a course" })).toBeVisible();
});

test("a chosen time is one chip, also when the other times are left out with it (SRCH-02)", async ({ page }) => {
  await hydrated(page, "/search?slot=E4A&slot=F4A");
  await expect(chips(page).getByRole("link")).toHaveCount(1);
  await expect(chips(page).getByRole("link")).toHaveText("Tue 13–17");
});

test("the catalogue is down: a 5xx that no cache keeps, the words stay, one way on (UX-04)", async ({ page }) => {
  const res = (await page.goto(`http://localhost:${PORTS.downWeb}/search?q=algorithms`))!;
  expect(res.status()).toBeGreaterThanOrEqual(500);
  expect(res.headers()["cache-control"]).toMatch(/no-store/);
  await expect(heading(page)).toHaveText("We couldn’t load the courses");
  await expect(field(page)).toHaveValue("algorithms");
  await expect(page.getByRole("link", { name: "Try again" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Filters" })).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the field searches, filters work, and the next courses are a link", async ({ page }) => {
    await page.goto("/search");
    await expect(page.getByRole("link", { name: /^Show \d+ more$/ })).toHaveAttribute("href", /cursor=/);
    await field(page).fill("algorithms");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=algorithms/);
    await expect(heading(page)).toHaveText("2 courses");
  });

  test("a filter of every kind is there and finds its courses; what needs scripts is not there (SRCH-02)", async ({ page, request }) => {
    for (const [name, option, sent] of [
      ["Term", "Autumn", "periods=autumn"],
      ["Term", "July and August", "periods=jul&periods=aug"],
      ["Level", /Master/, "levels=MSc"],
      ["Exam", "Written exam", "exam_forms=Written exam"],
      ["Exam aids", "All aids", "aids=All aids"],
      ["Examiner", "External examiner", "examiners=External examiner"],
      ["Grading", "7-step scale", "grading_scales=7-step scale"],
      ["Language", "Danish", "languages=Danish"],
      ["Length", "13 weeks", "durations=13"],
      ["Department", /^00/, "departments=00"],
      ["Campus", "Lyngby", "campuses=Lyngby"],
    ] as const) {
      const { total } = await (await request.get(`http://localhost:${PORTS.api}/api/v1/search_courses?${sent}`)).json();
      expect(total, sent).toBeGreaterThan(0);
      await page.goto("/search");
      await page.getByRole("group", { name, exact: true }).getByRole("checkbox", { name: option }).check();
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(heading(page), sent).toHaveText(total === 1 ? "1 course" : `${total} courses`);
      await expect(chips(page).getByRole("link")).toHaveCount(1);
    }
    await expect(page.getByRole("slider")).toHaveCount(0);
    // Half of a joined choice, from an old link, is not lost by the next search.
    await page.goto("/search?period=jul&period=aug&level=BSc");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(chips(page)).toContainText("July and August");
    await page.goto("/search?period=jul");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/period=jul$/);
  });

  test("a later page does not count wrong", async ({ page }) => {
    await page.goto("/search");
    await expect(page.getByText(/^Showing 24 of/)).toBeVisible();
    await page.getByRole("link", { name: "Show 24 more" }).click();
    await expect(page).toHaveURL(/cursor=/);
    await expect(page.getByText(/^Showing/)).toHaveCount(0);
    await page.getByRole("link", { name: "Show more", exact: true }).click();
    await expect(cards(page)).toHaveCount(6);
    await expect(page.getByText(/^(Showing|That’s all)/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Show/ })).toHaveCount(0);
  });
});

// /discover's useActionState held a React element as its initial state, so every server render logged "Failed to serialize
// an action for progressive enhancement". This page passes no elements as server-action state.
test("rendering the page logs no server-action serialisation error", async ({ request }) => {
  const log = serverLog(PORTS.web);
  test.skip(!existsSync(log), "the web server was started outside this config");
  for (const path of ["/search", "/search?q=algorithms", "/search?like=00105", "/da/search"]) expect((await request.get(path)).status()).toBe(200);
  expect(readFileSync(log, "utf8")).not.toContain("Failed to serialize");
});
