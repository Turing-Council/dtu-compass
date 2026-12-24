import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// What stands around every page: header, top bar, tab bar, menus, search window (UX-01, UX-02, UX-03, UX-06, SRCH-01).
const axe = async (page: Page, part: string) =>
  (await new AxeBuilder({ page }).include(part).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`);
const signIn = (page: Page) => page.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
const approvals = (page: Page, n: number) => page.route("**/api/v1/list_approvals", (r) => r.fulfill({ json: { approvals: Array(n).fill({}) } }));

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the bar about AI assistants stands on Home only, and its cross hides it for good", async ({ page }) => {
    await page.goto("/help");
    const bar = page.getByText("Ask about courses inside your AI agent.");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(bar).toHaveCount(0);
    await page.goto("/");
    await expect(bar).toBeVisible();
    await page.locator("[data-mcp-banner]").last().getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(bar).toBeHidden();
    await expect(page.getByRole("main")).toBeFocused(); // the cross is gone, so the focus goes on where the page begins
    await page.reload();
    await expect(bar).toBeHidden();
  });

  test("the logo: a thin DTU beside a strong Compass", async ({ page }) => {
    await page.goto("/help");
    const dtu = page.locator("header").getByText("DTU", { exact: true });
    // The font file is there and has the three letters; without it the browser would draw them strong.
    expect(await dtu.evaluate(async (el) => {
      const { fontFamily, fontWeight } = getComputedStyle(el);
      const first = fontFamily.split(",")[0]!;
      await document.fonts.load(`${fontWeight} 22px ${first}`, "DTU");
      return [fontWeight, first, [...document.fonts].find((f) => f.family === first.replaceAll('"', ""))?.status];
    })).toEqual(["300", expect.stringMatching(/outfitLight/i), "loaded"]);
  });

  test("the header says where you are, and has a search field except where the page has its own", async ({ page }) => {
    const nav = page.getByRole("banner").getByRole("navigation", { name: "Main" });
    const search = page.getByRole("banner").getByRole("link", { name: "Search courses" });
    for (const [path, here, field] of [["/", "Courses", false], ["/search", "Courses", false], ["/course/00105", "Courses", true], ["/plan", "Planner", true], ["/compare", "Compare", true], ["/about", null, true]] as const) {
      await page.goto(path);
      await expect(nav.locator("[aria-current=page]"), path).toHaveText(here ? [here] : []);
      await expect(search, path).toHaveCount(field ? 1 : 0);
    }
    await expect(page.locator("[data-tab-bar]")).toBeHidden();
  });

  test("adding a course: only courses, one on the list cannot be added twice, a press gives the code back and closes", async ({ page }) => {
    await page.goto("/styleguide");
    const button = page.getByRole("button", { name: "Add a course" }).first();
    const dialog = page.getByRole("dialog", { name: "Add a course" });
    const field = dialog.getByRole("combobox", { name: "Course code or name" });
    const row = dialog.getByRole("option", { name: /Algorithms and Data Structures 1/ });
    await page.evaluate(() => localStorage.setItem("searches", '["robots"]'));
    await button.click();
    await expect(field).toBeFocused();
    await expect(dialog.getByRole("option")).toHaveCount(0); // no last searches, no examples
    await field.fill("algorithms");
    await expect(row).toHaveAttribute("aria-selected", "true"); // the first one is marked
    await expect(dialog.getByRole("link")).toHaveCount(0);
    await expect(dialog.getByText("to add")).toBeVisible();
    expect(await axe(page, "[role=dialog]")).toEqual([]);
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("On the list: 00105").first()).toBeVisible();
    await expect(page).toHaveURL(/\/styleguide$/);
    await expect(button).toBeFocused();

    await button.click();
    await field.fill("algorithms");
    await expect(row).toContainText("On the list");
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(row).toHaveAttribute("aria-selected", "false"); // the mark is on the next one
    await row.click({ force: true });
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("searches"))).toBe('["robots"]'); // not kept as a search
  });

  test("the menu from the keyboard: arrows, Theme in the same place, Esc, focus back", async ({ page }) => {
    await page.goto("/about");
    const button = page.getByRole("button", { name: "Menu" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: /^Sign in/ })).toBeFocused();
    expect(await axe(page, "[role=menu]")).toEqual([]);
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: /^Language/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitemradio", { name: "Light" })).toBeFocused(); // the chosen one, light is the default
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: /^Theme/ })).toContainText("Dark");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("Tab closes the menu and stays on its button", async ({ page }) => {
    await page.goto("/about");
    const button = page.getByRole("button", { name: "Menu" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: /^Sign in/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("a second press on the button closes the menu", async ({ page }) => {
    await page.goto("/about");
    const button = page.getByRole("button", { name: "Menu" });
    await button.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await button.click();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("the other language opens at the same part of the page, from the header and from the menu", async ({ page }) => {
    await page.goto("/faq?x=1#track");
    await page.getByRole("banner").getByRole("link", { name: /^DA/ }).click();
    await expect(page).toHaveURL(/\/da\/faq\?x=1#track$/);
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: /^Sprog/ }).click();
    await page.getByRole("menuitemradio", { name: /^English/ }).click();
    await expect(page).toHaveURL(/3200\/faq\?x=1#track$/);
  });

  test("Language in the menu opens the same page in the other language and is remembered", async ({ page }) => {
    await page.goto("/search?q=algorithms");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: /^Language/ }).click();
    await page.getByRole("menuitemradio", { name: /^Dansk/ }).click();
    await expect(page).toHaveURL(/\/da\/search\?q=algorithms$/);
    expect(await page.evaluate(() => localStorage.getItem("locale"))).toBe("da");
  });

  test("signed in, the button says who and how many requests wait", async ({ page }) => {
    await signIn(page);
    await approvals(page, 2);
    await page.goto("/about");
    await page.getByRole("button", { name: "Account, Ada, 2 requests waiting" }).click();
    await expect(page.getByRole("menuitem", { name: /^Approvals/ })).toContainText("2 waiting");
    await expect(page.getByRole("menuitem", { name: "My plans" })).toHaveAttribute("href", "/plans");
    await expect(page.getByRole("menuitem", { name: /^Sign in/ })).toHaveCount(0);
  });
});

test.describe("search window", () => {
  const open = async (page: Page, path = "/about") => {
    await page.goto(path, { waitUntil: "networkidle" });
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Search courses" });
    await expect(dialog.getByRole("combobox")).toBeFocused();
    return dialog;
  };

  test("results while typing; a filter goes back to plain words; the last link opens /search with the same filters", async ({ page }) => {
    const dialog = await open(page);
    await page.keyboard.type("algorithms spring");
    await expect(dialog.getByRole("option", { name: /Algorithms and Data Structures 1/ })).toBeVisible();
    await expect(dialog.getByRole("option", { name: /^Show/ })).toHaveAttribute("href", /\/search\?period=spring&q=algorithms$/);
    expect(await axe(page, "[role=dialog]")).toEqual([]);
    await dialog.getByRole("button", { name: /^spring/ }).click();
    await expect(dialog.getByRole("button", { name: /^spring/ })).toHaveCount(0);
    await expect(dialog.getByRole("combobox")).toBeFocused();
    await expect(dialog.getByRole("combobox")).toHaveValue("algorithms spring");
  });

  test("arrow keys mark a course and Enter opens it; the words are kept, can be used again and cleared", async ({ page }) => {
    let dialog = await open(page);
    await page.keyboard.type("algorithms");
    const row = dialog.getByRole("option", { name: /Algorithms and Data Structures 1/ });
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("aria-selected", "false");
    while ((await row.getAttribute("aria-selected")) !== "true") await page.keyboard.press("ArrowDown");
    await expect(dialog.getByRole("combobox")).toHaveAttribute("aria-activedescendant", (await row.getAttribute("id"))!);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/course\/00105$/);

    dialog = await open(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter"); // the last search again: it fills the field and stays here
    await expect(dialog.getByRole("combobox")).toHaveValue("algorithms");
    await dialog.getByRole("button", { name: "Clear the field" }).click();
    await dialog.getByRole("button", { name: /^Clear \(/ }).click();
    await expect(dialog.getByRole("option", { name: "algorithms", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("searches"))).toBeNull();
  });

  test("more like the basket stands under the last searches", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("discover", JSON.stringify({ basket: [{ code: "00105" }, { code: "00700" }] })));
    const dialog = await open(page);
    await expect(dialog.getByRole("option", { name: "More like 00105 and 00700" })).toHaveAttribute("href", "/search?like=00105&like=00700");
  });

  test("nothing found offers the first word that finds something", async ({ page }) => {
    const dialog = await open(page);
    await page.keyboard.type("zzzz algorithms");
    await expect(dialog.getByText("No course matches “zzzz algorithms”").last()).toBeVisible();
    await dialog.getByRole("button", { name: "Search “algorithms”" }).click();
    await expect(dialog.getByRole("option", { name: /Algorithms and Data Structures 1/ })).toBeVisible();
  });

  test("nothing found with filters read from the words: the words without them, or the filters themselves (SRCH-07)", async ({ page }) => {
    const dialog = await open(page);
    await page.keyboard.type("algorithms january");
    await expect(dialog.getByText("No course matches “algorithms january”").last()).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Search “algorithms”" })).toBeVisible();
    await dialog.getByRole("combobox").fill("in danish, january");
    await expect(dialog.getByText("Take away a filter to see courses again.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Search “/ })).toHaveCount(0); // not "Search “danish”"
    await dialog.getByRole("link", { name: "Change the filters" }).click();
    await expect(page).toHaveURL(/\/search\?.*period=jan(&|$)/);
    await expect(page.getByRole("link", { name: /^Without 3 weeks in January: \d+ courses?$/ })).toBeVisible();
  });

  test("the search fails: it says so and the words stay", async ({ page }) => {
    const dialog = await open(page, `http://localhost:${PORTS.downWeb}/about`);
    await page.keyboard.type("algorithms");
    await expect(dialog.getByText("We could not search right now").last()).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(dialog.getByRole("combobox")).toHaveValue("algorithms");
  });
});

test.describe("phones", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the top bar has no search icon where the page has the field itself, or buttons of its own", async ({ page }) => {
    const icon = page.getByRole("banner").getByRole("link", { name: "Search courses" });
    for (const [path, n] of [["/", 0], ["/da", 0], ["/search", 0], ["/about", 1], ["/course/00105", 0]] as const) {
      await page.goto(path);
      await expect(path === "/da" ? page.getByRole("banner").getByRole("link", { name: "Søg i kurser" }) : icon, path).toHaveCount(n);
    }
  });

  test("the tab bar stands at the bottom of every page and hides nothing at its end", async ({ page }) => {
    const bar = page.locator("[data-tab-bar]");
    for (const [path, here] of [["/", "Courses"], ["/search", "Courses"], ["/plan", "Planner"], ["/compare", null], ["/about", null], ["/no-such-page", null]] as const) {
      await page.goto(path);
      await expect(bar.locator("[aria-current=page]"), path).toHaveText(here ? [here] : []);
      const box = (await bar.boundingBox())!;
      expect(Math.round(box.y + box.height), path).toBe(844);
      // The planner draws more once it runs: scroll until the end stays the end.
      const last = () =>
        page.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
          return Math.max(...[...document.querySelectorAll("footer a, footer p")].map((e) => e.getBoundingClientRect().bottom));
        });
      await expect.poll(last, path).toBeLessThanOrEqual(box.y);
    }
  });

  test("a course page has a way back in place of the logo", async ({ page }) => {
    await page.goto("/da/course/00105");
    await expect(page.getByRole("banner").getByRole("link", { name: "Tilbage til Kurser" })).toHaveAttribute("href", "/da/search");
    await expect(page.getByRole("banner").getByRole("link", { name: "DTU Compass" })).toHaveCount(0);
  });

  // The text size of the browser, as somebody with weak eyes sets it (WCAG 1.4.4 asks for twice the size). Not `zoom`: only what is in rem grows.
  test("with larger text the menu stays on the screen, and the logo keeps its name", async ({ playwright, baseURL }) => {
    for (const size of [20, 24, 32]) {
      const browser = await playwright.chromium.launch({ args: [`--blink-settings=defaultFontSize=${size}`] });
      const page = await browser.newPage({ baseURL });
      for (const [path, width] of [["/about", 320], ["/about", 390], ["/da/about", 360]] as const) {
        await page.setViewportSize({ width, height: 740 });
        await page.goto(path);
        const menu = (await page.getByRole("banner").getByRole("button", { name: "Menu" }).boundingBox())!;
        expect(menu.x + menu.width, `${size} px text, ${path}, ${width} px`).toBeLessThanOrEqual(width);
        await expect(page.getByRole("banner").getByRole("link", { name: "DTU Compass" })).toBeVisible();
      }
      await browser.close();
    }
  });

  test("the menu is a sheet with Sign in first; Theme is a sheet of its own", async ({ page }) => {
    await page.goto("/about");
    const burger = page.getByRole("button", { name: "Menu" });
    await burger.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("menuitem").first()).toContainText("Sign in");
    await expect(sheet.getByRole("menuitem", { name: "Compare" })).toHaveAttribute("href", "/compare");
    expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(844 * 0.9 + 1);
    await sheet.getByRole("menuitem", { name: /^Theme/ }).click();
    await expect(page.getByRole("dialog", { name: "Theme" })).toBeVisible();
    expect(await axe(page, "[role=dialog]")).toEqual([]);
    await page.getByRole("menuitemradio", { name: "Same as device" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(burger).toBeFocused();
  });
});

// A menu or window is a file of its own. Without a connection, or after a new version of the site, it may not come.
test.describe("a part that does not load", () => {
  /** Files are fetched by a press only: nothing is brought early. */
  const lazy = (page: Page) => page.addInitScript(() => Object.assign(window, { requestIdleCallback: () => 0 }));
  const chunks = "**/_next/static/chunks/**";
  /** Next's own announcer has the role alert too. */
  const problem = (page: Page) => page.getByRole("alert").filter({ hasText: "This could not load" });

  for (const [what, press, opened] of [
    ["the menu", (page: Page) => page.getByRole("button", { name: "Menu" }).click(), (page: Page) => page.getByRole("menu")],
    ["the search window", (page: Page) => page.keyboard.press("Control+k"), (page: Page) => page.getByRole("dialog", { name: "Search courses" })],
  ] as const)
    test(`${what}: the page stays, a message says so, and the next press tries again`, async ({ page }) => {
      await lazy(page);
      await page.goto("/about");
      const h1 = page.getByRole("main").getByRole("heading", { level: 1 });
      await expect(h1).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.route(chunks, (r) => r.abort());
      await press(page);
      const message = problem(page);
      await expect(message).toBeVisible();
      await expect(message.getByRole("link", { name: "Reload the page" })).toBeVisible();
      await expect(h1).toBeVisible();
      expect(await axe(page, "body > [role=alert]")).toEqual([]);
      await page.unroute(chunks);
      await press(page);
      await expect(opened(page)).toBeVisible();
      await expect(message).toHaveCount(0);
    });

  test("its cross closes the message and gives the focus back", async ({ page }) => {
    await lazy(page);
    await page.goto("/about");
    await page.waitForLoadState("networkidle");
    await page.route(chunks, (r) => r.abort());
    const button = page.getByRole("button", { name: "Menu" });
    await button.focus();
    await page.keyboard.press("Enter");
    const message = problem(page);
    await message.getByRole("button", { name: "Close" }).focus();
    await page.keyboard.press("Enter");
    await expect(message).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("there is one message for the page, and the next press takes it away", async ({ page }) => {
    await lazy(page);
    await page.goto("/about");
    await page.waitForLoadState("networkidle");
    await page.route(chunks, (r) => r.abort());
    const button = page.getByRole("button", { name: "Menu", exact: true });
    await button.click();
    await expect(problem(page)).toHaveCount(1);
    await page.keyboard.press("Control+k");
    await expect(problem(page)).toHaveCount(1);
    // Closed, it stays closed: the pointer over the button fetches again, but nobody asked.
    await problem(page).getByRole("button", { name: "Close" }).click();
    await page.mouse.move(5, 300);
    const again = page.waitForEvent("requestfailed");
    await button.hover();
    await again;
    await expect(problem(page)).toHaveCount(0);
    // The search window failed again: the press on Menu, which works now, takes its message away.
    await page.keyboard.press("Control+k");
    await expect(problem(page)).toHaveCount(1);
    await page.unroute(chunks);
    await button.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(problem(page)).toHaveCount(0);
  });

  test("both are there soon after the page, so they open without a connection", async ({ page, context }) => {
    const files = () => page.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.includes("/_next/static/chunks/")).length);
    await page.goto("/about");
    const first = await files();
    await expect.poll(files).toBeGreaterThan(first);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Search courses" })).toBeVisible();
  });
});

test.describe("an Android phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36" });

  test("the back gesture closes the search window instead of leaving the page (UX-06)", async ({ page }) => {
    // The gesture itself can't be made here: the page's last watcher is asked to close, as the browser does.
    await page.addInitScript(() => {
      const w = window as unknown as { CloseWatcher: new () => { requestClose(): void }; back?: () => void };
      const Real = w.CloseWatcher;
      w.CloseWatcher = class extends Real {
        constructor() {
          super();
          w.back = () => this.requestClose();
        }
      };
    });
    await page.goto("/about", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /^Search/ }).filter({ visible: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Search courses" });
    await expect(dialog).toBeVisible();
    await page.evaluate(() => (window as unknown as { back: () => void }).back());
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/about$/);
  });
});
