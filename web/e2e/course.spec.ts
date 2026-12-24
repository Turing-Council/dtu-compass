import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { createPlan } from "./plan-helpers";

// The course page: its four tabs, old addresses, and what you can do with a course (CRS-01, CRS-03, CRS-09, CMP-01).
// The mock's day is fixed, so the semesters to choose from are always the same.
const OCTOBER = new Date("2026-10-01T10:00:00Z");
const PHONE = { width: 390, height: 844 };

type Item = { item_id: string; code: string; start_term: string; status: string };
const item = (code: string, start_term: string, status = "planned"): Item => ({ item_id: `i-${code}-${status}`, code, start_term, status });
const plans = (...items: Item[]) =>
  JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", cursor: 0, versions: [{ label: "", at: 1, plan: { title: "My first plan", programme: null, start_term: "2026-autumn", ects_target: 30, items } }] }] });

/** Opens a page with this in the browser's storage already (once: a reload keeps what the page wrote). */
async function open(page: Page, path: string, storage: Record<string, string> = {}) {
  await page.clock.setSystemTime(OCTOBER);
  await page.addInitScript((s) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, storage);
  await page.goto(path, { waitUntil: "networkidle" });
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).filter({ visible: true }).first();
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Parts of this course" }).getByRole("link", { name, exact: true });
const itemsIn = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem("plans")!).plans[0];
    return p.versions[p.cursor].plan.items.map((i: { code: string; start_term: string }) => `${i.code} ${i.start_term}`);
  });

test.describe("tabs", () => {
  test("each tab is a page with its own address; back and reload keep it", async ({ page }) => {
    await open(page, "/course/00105");
    await expect(tab(page, "Overview")).toHaveAttribute("aria-current", "page");
    for (const [name, address, heading] of [
      ["Student evaluations", "/course/00105/evaluations", "What students answered"],
      ["Prerequisites", "/course/00105/prerequisites", "Before this course"],
      ["Official description", "/course/00105/official", "Learning objectives"],
    ] as const) {
      await tab(page, name).click();
      await expect(page).toHaveURL(new RegExp(`${address}$`));
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algorithms and Data Structures 1");
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/prerequisites$/);
    await expect(page.getByRole("heading", { name: "Before this course" })).toBeVisible();
    await page.reload();
    await expect(tab(page, "Prerequisites")).toHaveAttribute("aria-current", "page");
  });

  test("they work without JavaScript, in both languages, and an unknown course is a 404 on every tab", async ({ browser, request }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto("/da/course/00105");
    await page.getByRole("navigation", { name: "Dele af kurset" }).getByRole("link", { name: "Evalueringer", exact: true }).click();
    await expect(page).toHaveURL(/\/da\/course\/00105\/evaluations$/);
    await ctx.close();
    for (const t of ["evaluations", "prerequisites", "official"]) {
      expect((await request.get(`/course/00105/${t}`)).status(), t).toBe(200);
      expect((await request.get(`/course/00199/${t}`)).status(), t).toBe(404);
      const dead = await request.get(`http://localhost:${PORTS.downWeb}/course/00105/${t}`);
      expect(dead.status(), t).toBeGreaterThanOrEqual(500);
      expect(dead.headers()["cache-control"], t).toContain("no-store");
    }
  });

  test("old links to a place on the long page open the tab it is on now", async ({ page }) => {
    for (const [old, now] of [
      ["/course/00105#evaluations", /\/course\/00105\/evaluations$/],
      ["/da/course/00105#evaluations", /\/da\/course\/00105\/evaluations$/],
      ["/course/00105#grades", /\/course\/00105#grades$/],
      ["/course/00105?term=2023-aug", /\/course\/00105\?term=2023-aug$/],
    ] as const) {
      await page.goto("about:blank");
      await page.goto(old);
      await expect(page, old).toHaveURL(now);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("on a narrow phone the open tab is in view", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page, "/da/course/00105/official");
    await expect(page.getByRole("link", { name: "Officiel", exact: true })).toBeInViewport({ ratio: 1 });
  });
});

test.describe("too few people to say", () => {
  // 00999: 4 students got a grade and 1 answered. Under the published smallest number (5) there is no number at all.
  test("no average and no share anywhere", async ({ page }) => {
    await page.goto("/course/00999");
    const tiles = page.getByRole("region", { name: "At a glance" });
    await expect(tiles.getByText("Too few to say", { exact: true })).toHaveCount(4); // the workload too
    await expect(tiles.getByText(/\d\/5|\d%|\d\.\d/)).toHaveCount(0);
    await expect(page.getByText("Too few grades to show")).toBeVisible();
    await expect(page.getByText("Too few answers to show")).toBeVisible();
    await expect(page.getByRole("img", { name: /^Grades: / })).toHaveCount(0);
    await page.goto("/course/00999/evaluations");
    await expect(page.getByRole("main").getByText(/% (dis)?agree|Average out of 5|out of 5, where|10\.4/)).toHaveCount(0);
  });

  // 00450: 4 grades in autumn 2023 and 4 answers in autumn 2024, between terms with enough of both.
  test("a term with too few has no number, and the line of past terms leaves it out", async ({ page }) => {
    await page.goto("/course/00450");
    await expect(page.getByRole("img", { name: /^Average grade by term: Autumn 2024 7\.0, Autumn 2025 7\.2\./ })).toBeVisible();
    await expect(page.getByText("11.5")).toHaveCount(0);
    await page.goto("/course/00450?term=2023-autumn");
    await expect(page.getByText("Too few grades to show")).toBeVisible();
    await page.goto("/course/00450/evaluations?term=2024-autumn");
    await expect(page.getByRole("row", { name: /^Autumn 2023/ })).toContainText("Too few to say");
    await expect(page.getByText("11.5")).toHaveCount(0);
    await expect(page.getByText("Too few answers to show").first()).toBeVisible();
    await expect(page.getByRole("main").getByText(/% (dis)?agree|Average out of 5|out of 5, where/)).toHaveCount(0);
  });
});

test.describe("add to plan", () => {
  test("without a plan it leads to making one, and the course comes along", async ({ page }) => {
    await open(page, "/course/00105");
    await button(page, "Add to plan").click();
    const box = page.getByRole("dialog", { name: "You have no plan yet" });
    await box.getByRole("link", { name: "Create a plan" }).or(box.getByRole("button", { name: "Create a plan" })).click();
    await expect(page).toHaveURL(/\/plan$/);
    await createPlan(page);
    await expect.poll(() => itemsIn(page)).toEqual(["00105 2027-spring"]);
  });

  test("choose the semester, add, undo, add again, remove", async ({ page }) => {
    await open(page, "/course/00105", { plans: plans() });
    await button(page, "Add to plan").click();
    const box = page.getByRole("dialog", { name: "Add 00105 to your plan" });
    await expect(box.getByRole("radio").first()).toBeChecked();
    await expect(box.getByText("Not offered in", { exact: false })).toBeVisible();
    await box.getByRole("button", { name: "Add to spring 2027" }).click();
    await expect(box).toBeHidden();
    await expect(page.getByText("00105 added to Spring 2027")).toBeVisible();
    await expect(button(page, "In your plan")).toBeFocused();
    expect(await itemsIn(page)).toEqual(["00105 2027-spring"]);

    await button(page, "Undo").click();
    await expect(button(page, "Add to plan")).toBeVisible();
    expect(await itemsIn(page)).toEqual([]);

    await button(page, "Add to plan").click();
    await box.getByRole("radio").nth(1).check();
    await box.getByRole("button", { name: "Add to spring 2028" }).click();
    await page.reload();
    await button(page, "In your plan").click();
    const there = page.getByRole("dialog", { name: "00105 is in your plan" });
    await expect(there.getByText("Spring 2028")).toBeVisible();
    await there.getByRole("button", { name: "Remove from plan" }).click();
    await expect(page.getByText("00105 removed from My first plan")).toBeVisible();
    expect(await itemsIn(page)).toEqual([]);
  });

  test("it says what is at the same time and what overlaps, and still lets you", async ({ page }) => {
    // The two give no extra ECTS for each other.
    await open(page, "/course/00110", { plans: plans(item("00115", "2027-autumn")) });
    await expect(page.getByText("You already have 00115 in your plan")).toBeVisible();
    await expect(page.getByRole("link", { name: "Compare the two" })).toHaveAttribute("href", "/compare?c=00110,00115");
    await button(page, "Add to plan").click();
    const box = page.getByRole("dialog", { name: "Add 00110 to your plan" });
    await expect(box.getByText("Overlaps with 00115 in your plan")).toBeVisible();
    await box.getByRole("button", { name: /^Add to autumn \d{4} anyway$/ }).click();
    await expect.poll(async () => (await itemsIn(page)).length).toBe(2);

    await page.goto("/course/00911"); // a spring course on Thursday morning, like 00105
    await page.evaluate((p) => localStorage.setItem("plans", p), plans(item("00105", "2027-spring")));
    await page.reload();
    await button(page, "Add to plan").click();
    await expect(page.getByRole("dialog").getByText(/^Same time as 00105/).first()).toBeVisible();
  });

  test("the keyboard alone: Enter opens it, Escape closes it and gives the focus back", async ({ page }) => {
    await open(page, "/course/00105", { plans: plans() });
    await button(page, "Add to plan").focus();
    await page.keyboard.press("Enter");
    const box = page.getByRole("dialog", { name: "Add 00105 to your plan" });
    await expect(box).toBeVisible();
    await expect(box.getByRole("heading")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
    await expect(button(page, "Add to plan")).toBeFocused();
  });

  test("a course that is no longer offered can't be added; it names the one that takes its place", async ({ page }) => {
    await open(page, "/course/00100");
    await expect(page.getByText("This course is no longer offered")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add to plan" })).toHaveCount(0);
    await page.getByRole("link", { name: "Open 00101" }).click();
    await expect(page).toHaveURL(/\/course\/00101$/);
  });
});

test("a window that does not load leaves the page in place, and the next press tries again", async ({ page }) => {
  await open(page, "/course/00105", { plans: plans() });
  const chunks = "**/_next/static/chunks/**";
  await page.route(chunks, (r) => r.abort());
  for (const name of ["Add to plan", "Report a problem", "2026–2027. Choose a year"]) {
    await button(page, name).click();
    const said = page.getByRole("alert").filter({ hasText: "This could not load" });
    await expect(said, name).toBeVisible();
    await said.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algorithms and Data Structures 1");
  }
  await page.unroute(chunks);
  await button(page, "Add to plan").click();
  await expect(page.getByRole("dialog", { name: "Add 00105 to your plan" })).toBeVisible();
});

test("the height of the bottom bar goes away with the bar", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1100 });
  await open(page, "/course/00105");
  const height = () => page.evaluate(() => document.documentElement.style.getPropertyValue("--bottom-bar"));
  await expect.poll(height).toMatch(/^[1-9]\d*px$/);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(height).toBe("");
});

test.describe("save, compare and the phone", () => {
  test("save stays after a reload", async ({ page }) => {
    await open(page, "/course/00105");
    await button(page, "Save").click();
    await expect(button(page, "Saved")).toBeVisible();
    await page.reload();
    await button(page, "Saved").click();
    await expect(button(page, "Save")).toBeVisible();
  });

  test("compare takes four courses, says so at the fifth, and opens them", async ({ page }) => {
    await open(page, "/course/00105", { compare: JSON.stringify(["00101", "00102", "00103", "00110"]) });
    await button(page, "Compare").click();
    await expect(page.getByText("You can compare 4 courses at a time. Take one out first.").first()).toBeVisible();
    await button(page, "Take 00110 out").click();
    await button(page, "Compare").click();
    await expect(button(page, "In compare")).toBeVisible();
    await expect(page.getByRole("link", { name: "Compare 4 courses" })).toHaveAttribute("href", "/compare?c=00101,00102,00103,00105");
  });

  test("on a phone: one main button at the bottom, the rest at the top and behind “…”", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page, "/course/00105", { plans: plans() });
    await expect(button(page, "Add to plan")).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Save 00105" }).click();
    await expect(page.getByRole("button", { name: "Save 00105" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Compare 00105" }).click();
    await expect(page.getByText(/^00105 added to compare/)).toBeVisible();

    const more = page.getByRole("button", { name: "More", exact: true });
    await more.click();
    const menu = page.getByRole("menu", { name: "Algorithms and Data Structures 1" });
    await expect(menu.getByRole("menuitem")).toHaveText(["Add to plan…", "In compare", "Saved", "More like this", /^Open on kurser\.dtu\.dk/, "Report a problem"]);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    await more.click();
    await menu.getByRole("menuitem", { name: "Add to plan…" }).click();
    await page.getByRole("dialog", { name: "Add 00105 to your plan" }).getByRole("button", { name: "Add to spring 2027" }).click();
    await expect(button(page, "In your plan")).toBeVisible();
    expect(await itemsIn(page)).toEqual(["00105 2027-spring"]);
  });
});
