// SRCH-06: /saved, the courses bookmarked in this browser. Against e2e/mock-api.ts.
import { expect, type Page, test } from "@playwright/test";

/** Fills the list once: a reload keeps what the test did to it. */
const saved = (page: Page, codes: string[]) =>
  page.addInitScript((list) => {
    if (sessionStorage.getItem("filled")) return;
    sessionStorage.setItem("filled", "1");
    localStorage.setItem("saved", list);
  }, JSON.stringify(codes));
const main = (page: Page) => page.getByRole("main");
/** The course links of the cards, in their order. */
const titles = (page: Page) => main(page).locator("li [data-card-link]");
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("saved"));
const open = async (page: Page, path = "/saved") => {
  await page.goto(path, { waitUntil: "networkidle" });
};

// A short last word is kept with the one before it (a no-break space), which only string matching takes as a space.
const [ALGORITHMS, PROGRAMMING, SEMINAR] = ["Algorithms and Data Structures 1", "Introduction to Programming", "Introduction to Seminar Writing"];

test.describe("computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("nothing saved yet", async ({ page }) => {
    await open(page);
    await expect(main(page).getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
    await expect(main(page).getByRole("link", { name: "Browse courses" })).toHaveAttribute("href", "/search");
    await expect(main(page).getByRole("button", { name: /Sort by/ })).toHaveCount(0);
  });

  test("the cards, last saved first; removing one can be undone", async ({ page }) => {
    await saved(page, ["00105", "00101", "00700"]);
    await open(page);
    await expect(main(page).getByRole("heading", { name: "3 courses" })).toBeVisible();
    await expect(titles(page)).toHaveText([ALGORITHMS, PROGRAMMING, SEMINAR]);
    await expect(main(page).locator("li").getByRole("img").first()).toBeVisible(); // the small bars
    await expect(main(page).getByRole("link", { name: "Find courses like these" })).toHaveAttribute("href", "/search?like=00105&like=00101&like=00700");

    await main(page).getByRole("button", { name: "Save 00101" }).click();
    await expect(titles(page)).toHaveText([ALGORITHMS, SEMINAR]);
    expect(await stored(page)).toBe('["00105","00700"]');
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(titles(page)).toHaveText([ALGORITHMS, PROGRAMMING, SEMINAR]);
    expect(await stored(page)).toBe('["00105","00101","00700"]');
    await expect(main(page).getByRole("button", { name: "Save 00101" })).toBeFocused();
  });

  test("taking out the last saved course leaves the focus on the title, and Undo on the course", async ({ page }) => {
    await saved(page, ["00105"]);
    await open(page);
    await main(page).getByRole("button", { name: "Save 00105" }).click();
    await expect(main(page).getByRole("heading", { level: 1 })).toBeFocused();
    await page.getByRole("button", { name: "Undo" }).press("Enter");
    await expect(main(page).getByRole("button", { name: "Save 00105" })).toBeFocused();
  });

  test("cards that could not be loaded leave no sorting and no hint, and a good try ends on the title", async ({ page }) => {
    await saved(page, ["00105", "00101"]);
    let fail = true;
    await page.route("**/saved", (route) => (fail && route.request().method() === "POST" ? route.abort() : route.continue()));
    await open(page);
    await expect(main(page).getByRole("alert")).toBeVisible();
    await expect(main(page).getByRole("button", { name: /Sort by/ })).toHaveCount(0);
    await expect(main(page).getByText("Want to see courses side by side?")).toHaveCount(0);
    fail = false;
    await main(page).getByRole("button", { name: "Try again" }).click();
    await expect(titles(page)).toHaveCount(2);
    await expect(main(page).getByRole("button", { name: /Sort by/ })).toBeVisible();
    await expect(main(page).getByRole("heading", { level: 1 })).toBeFocused();
  });

  test("on a narrow card the words wrap and the number stays inside", async ({ page }) => {
    await saved(page, ["00700"]); // pass or fail: the longest words a card has, in Danish
    await open(page, "/da/saved");
    const card = main(page).locator("li").filter({ has: page.locator("[data-card-link]") });
    await expect(card.getByText("Bestået/ikke bestået")).toBeVisible();
    // The row under the line, the text itself and not the boxes around it: nothing leaves the card, and the words never
    // lie under the number.
    const wrong = await card.evaluate((li: HTMLElement) => {
      li.style.width = "210px";
      const edge = li.getBoundingClientRect().right;
      const texts = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()];
      };
      const [words, number] = [...li.querySelectorAll("div.border-t > *")].filter((el) => el.getBoundingClientRect().width);
      return {
        out: Math.max(0, ...[...li.querySelectorAll("div.border-t p, div.border-t span")].flatMap(texts).map((r) => Math.round(r.right - edge))),
        under: Math.max(0, Math.round(Math.max(...texts(words).map((r) => r.right)) - Math.min(...texts(number).map((r) => r.left)))),
      };
    });
    expect(wrong).toEqual({ out: 0, under: 0 });
  });

  test("sorting is in the address and survives a reload", async ({ page }) => {
    await saved(page, ["00105", "00101", "00700"]);
    await open(page);
    await main(page).getByRole("button", { name: "Sort by Last saved" }).click();
    await page.getByRole("menuitemradio", { name: "Highest average" }).click();
    await expect(page).toHaveURL(/sort=avg_grade/);
    await expect(titles(page)).toHaveText([PROGRAMMING, ALGORITHMS, SEMINAR]); // 7.9, 6.8, no average
    await page.reload({ waitUntil: "networkidle" });
    await expect(titles(page)).toHaveText([PROGRAMMING, ALGORITHMS, SEMINAR]);
    await main(page).getByRole("button", { name: "Sort by Highest average" }).click();
    await page.getByRole("menuitem", { name: "Reverse the order" }).click();
    await expect(titles(page)).toHaveText([ALGORITHMS, PROGRAMMING, SEMINAR]);
  });

  test("a code the server does not know is said, and can be removed", async ({ page }) => {
    await saved(page, ["00105", "00199"]);
    await open(page);
    await expect(main(page).getByText("No course 00199")).toBeVisible();
    await expect(main(page).getByRole("heading", { name: "1 course" })).toBeVisible();
    await main(page).getByRole("button", { name: "Remove from saved" }).click();
    await expect(main(page).getByText("No course 00199")).toHaveCount(0);
    expect(await stored(page)).toBe('["00105"]');
  });

  test("a card's menu: compare fills the tray, and removing can be undone", async ({ page }) => {
    await saved(page, ["00105", "00101"]);
    await open(page);
    const menu = async (code: string, item: string) => {
      await expect(page.getByRole("menu")).toHaveCount(0); // the one before has faded out
      await main(page).getByRole("button", { name: `More for ${code}` }).click();
      await page.getByRole("menuitem", { name: item }).click();
    };
    await menu("00105", "Compare");
    await menu("00101", "Compare");
    const tray = page.getByRole("region", { name: "Compare" });
    await expect(tray.getByRole("link", { name: "Compare 2 courses" })).toHaveAttribute("href", "/compare?c=00105,00101");
    await expect(main(page).getByText("Chosen")).toHaveCount(2);
    // On a narrow card the word is there in full or not at all, never as "Cho…".
    for (const width of [1440, 1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const words = await main(page).getByText("Chosen").evaluateAll((all) => all.map((word) => ({ box: word.parentElement!.getBoundingClientRect(), word: word.getBoundingClientRect() })));
      for (const { box, word } of words) expect(word.top >= box.bottom - 1 || word.right <= box.right + 0.5, `${width} px`).toBe(true);
      if (width === 1440) for (const { box, word } of words) expect(word.top, "in full on a usual computer").toBeLessThan(box.bottom);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await main(page).getByRole("button", { name: "More for 00105" }).click();
    await page.getByRole("menuitemradio", { name: "In the compare bar" }).click(); // a second press takes it out
    await expect(tray.getByRole("button", { name: "Compare", exact: true })).toHaveAttribute("aria-disabled", "true"); // one is no comparison
    await menu("00101", "Remove from saved");
    await expect(titles(page)).toHaveText([ALGORITHMS]);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(titles(page)).toHaveText([ALGORITHMS, PROGRAMMING]);

    await main(page).getByRole("button", { name: "More for 00105" }).click();
    await expect(page.getByRole("menuitem", { name: /^Open on kurser\.dtu\.dk/ })).toHaveAttribute("href", "https://kurser.dtu.dk/course/2026-2027/00105");
  });

  test("the compare bar: one course is not enough, a cross takes one out, and every change is said", async ({ page }) => {
    await saved(page, ["00105", "00101"]);
    await open(page);
    const compare = async (code: string) => {
      await main(page).getByRole("button", { name: `More for ${code}` }).click();
      await page.getByRole("menuitem", { name: "Compare" }).click();
    };
    const said = (text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeAttached();
    const bar = page.getByRole("region", { name: "Compare" });
    await compare("00105");
    await said("00105 added, 1 of 4");
    const go = bar.getByRole("button", { name: "Compare", exact: true });
    await expect(go).toHaveAttribute("aria-disabled", "true");
    await expect(go).toHaveAccessibleDescription("Add one more to compare");
    await compare("00101");
    await expect(bar.getByText("Room for 2 more")).toBeVisible();
    await bar.getByRole("button", { name: "Take 00105 out" }).click();
    await expect(bar.getByRole("button", { name: "Take 00101 out" })).toBeFocused();
    await bar.getByRole("button", { name: "Take 00101 out" }).click();
    await expect(bar).toHaveCount(0);
    await expect(main(page)).toBeFocused();
    await said("00101 taken out, 0 of 4");
  });

  test("a course the browser cannot keep for comparing is said", async ({ page }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === "compare") throw new DOMException("blocked", "QuotaExceededError");
        set.call(this, key, value);
      };
    });
    await saved(page, ["00105"]);
    await open(page);
    await main(page).getByRole("button", { name: "More for 00105" }).click();
    await page.getByRole("menuitem", { name: "Compare" }).click();
    await expect(page.getByRole("region", { name: "Messages" })).toContainText("We couldn’t keep this course for comparing.");
    await expect(page.getByRole("region", { name: "Compare" })).toHaveCount(0);
  });

  test("a course saved in another tab arrives", async ({ page, context }) => {
    await saved(page, ["00105"]);
    await open(page);
    await expect(titles(page)).toHaveCount(1);
    const other = await context.newPage();
    await other.goto("/about");
    await other.evaluate(() => localStorage.setItem("saved", '["00101","00105"]'));
    await expect(titles(page)).toHaveText([PROGRAMMING, ALGORITHMS]);
  });

  test("storage that does not work is said, and can be tried again", async ({ page }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (!(window as { allow?: boolean }).allow) throw new DOMException("blocked", "QuotaExceededError");
        set.call(this, key, value);
      };
    });
    await open(page);
    await expect(main(page).getByRole("alert")).toContainText("This browser won’t let us save");
    await expect(main(page).getByRole("heading", { name: "You can still look around" })).toBeVisible();
    await page.evaluate(() => ((window as { allow?: boolean }).allow = true));
    await main(page).getByRole("button", { name: "Try again" }).click();
    await expect(main(page).getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  });

  test("Danish", async ({ page }) => {
    await saved(page, ["00105"]);
    await open(page, "/da/saved");
    await expect(page.getByRole("heading", { level: 1, name: "Gemte kurser" })).toBeVisible();
    await expect(titles(page)).toHaveText(["Algoritmer og datastrukturer 1"]);
    await expect(titles(page)).toHaveAttribute("href", "/da/course/00105");
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("one column, the menu is a sheet, and nothing sideways", async ({ page }) => {
    await saved(page, ["00105", "00701"]); // 00701 has a very long title
    await open(page);
    await main(page).getByRole("button", { name: "More for 00701" }).click();
    await page.getByRole("menuitem", { name: "Compare" }).click();
    await expect(page.getByRole("region", { name: "Compare" }).getByRole("button", { name: "Compare", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});

test("a menu that does not load leaves the page as it is, and says so", async ({ page }) => {
  await saved(page, ["00105"]);
  await open(page);
  await expect(titles(page)).toHaveCount(1);
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  await main(page).getByRole("button", { name: "More for 00105" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(titles(page)).toHaveCount(1);
});

test("a course that is no longer offered says so in full on its card", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await saved(page, ["00100"]);
  await open(page);
  const note = main(page).getByText("No longer offered · BSc", { exact: true }); // in place of its old times
  await expect(note).toBeVisible();
  expect(await note.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});
