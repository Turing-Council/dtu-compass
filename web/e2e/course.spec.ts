import { expect, type Locator, type Page, test } from "@playwright/test";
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
/** A box that opens has come to rest. On something that still moves Playwright scrolls the page to try again, the box goes along, and the press can miss. */
const still = (box: Locator) => box.evaluate(async (el) => void (await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))));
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

test.describe("what DTU says about the course", () => {
  test("required is said as required: DTU's own words, and the courses it opens", async ({ page }) => {
    await open(page, "/course/00103");
    const fits = page.locator("#where-it-fits");
    await expect(fits.getByRole("heading", { name: "You must have before" })).toBeVisible();
    await expect(fits.getByText("An approved course in laboratory safety.")).toBeVisible();
    await tab(page, "Prerequisites").click();
    await expect(page.locator("#before").getByRole("heading", { name: "You must have before" })).toBeVisible();
    await expect(page.getByText("You can sign up without them.")).toHaveCount(0);

    await open(page, "/course/00105/prerequisites");
    const opens = page.locator("#opens");
    await expect(opens.getByText(/^(You must have|DTU recommends) this course before you take these\.$/)).toHaveText(["You must have this course before you take these.", "DTU recommends this course before you take these."]);
    await expect(opens.getByRole("list").first().getByRole("link")).toHaveText([/00110/]);
    await expect(opens.getByRole("list").last().getByRole("link")).toHaveText([/00450/]);
  });

  test("on a phone the courses before and after are counted, not the groups; every part has a name of its own", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page, "/course/00105");
    await expect(page.getByRole("link", { name: /^Where it fits/ })).toContainText("3 before, 2 after"); // 00101, and one of 00102 and 00103
    await open(page, "/course/00105/official");
    const names = await page.locator("main section[aria-labelledby]:visible").evaluateAll((all) => all.map((e) => document.getElementById(e.getAttribute("aria-labelledby")!)!.textContent));
    expect(names).toEqual([...new Set(names)]);
  });

  test("no answers: a new course waits for the first exam, one that has run or has ended does not", async ({ page }) => {
    await open(page, "/course/00103/evaluations");
    await expect(page.getByText("They come after the first exam.")).toBeVisible();
    await open(page, "/course/00102/evaluations"); // its grades are hidden, so it has run
    await expect(page.getByText("DTU has published no answers for this course.")).toBeVisible();
    await expect(page.getByText("They come after the first exam.")).toHaveCount(0);
    await open(page, "/course/00100/evaluations");
    await expect(page.locator("#evaluations").getByText("No answers", { exact: true })).toBeVisible();
    await expect(page.locator("#evaluations").getByText("This course is no longer offered.")).toBeVisible();
    await open(page, "/course/00100");
    await expect(page.getByRole("main").getByText("No answers", { exact: true })).toHaveCount(2); // workload and rating
    await expect(page.getByText("Not yet")).toHaveCount(0);
  });

  test("a text in the other language than the page says so", async ({ page }) => {
    const spoken = (name: string) => page.locator(`#about-${name} p`).first().evaluate((e) => e.closest("[lang]")!.getAttribute("lang"));
    await open(page, "/da/course/00103/official");
    expect(await spoken("content")).toBe("en");
    expect(await spoken("description")).toBe("da");
    await open(page, "/course/00103/official");
    expect(await spoken("content")).toBe("en");
    expect(await spoken("description")).toBe("da");
    await open(page, "/da/course/00103");
    await expect(page.locator("#where-it-fits blockquote")).toHaveAttribute("lang", "en");
  });

  test("the names of the times are never cut in the week, in both languages", async ({ page }) => {
    for (const width of [1024, 1100, 1280, 1440])
      for (const path of ["/course/00450", "/da/course/00450", "/course/00120"]) {
        await page.setViewportSize({ width, height: 900 });
        await open(page, path);
        const cells = page.getByRole("complementary").locator("td > div");
        const sizes = await cells.evaluateAll((all) =>
          all.map((e) => {
            const text = document.createRange();
            text.selectNodeContents(e);
            const [box, inside] = [e.getBoundingClientRect(), text.getBoundingClientRect()];
            return { row: box.top, height: box.height, over: e.textContent ? Math.max(box.top + 1 - inside.top, inside.bottom - box.bottom + 1, box.left - inside.left, inside.right - box.right) : 0 };
          }),
        );
        for (const c of sizes) {
          expect(c.over, `${path} at ${width}`).toBeLessThanOrEqual(0);
          expect(c.height, `${path} at ${width}: one row, one height`).toBeCloseTo(Math.max(...sizes.filter((x) => x.row === c.row).map((x) => x.height)), 0);
        }
      }
  });

  test("the week ends where the text around it ends, on both sides", async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "/course/00105");
      const weeks = await page.locator("#main table:visible:has(td > div)").evaluateAll((all) =>
        all.map((week) => {
          const around = week.parentElement!.getBoundingClientRect();
          const times = [...week.querySelectorAll("tbody th, td > div")].map((e) => e.getBoundingClientRect());
          return { left: Math.min(...times.map((x) => x.left)) - around.left, right: Math.max(...times.map((x) => x.right)) - around.right };
        }),
      );
      expect(weeks.length, `at ${width}`).toBeGreaterThan(0);
      for (const { left, right } of weeks) {
        expect(left, `at ${width}`).toBeCloseTo(0, 0);
        expect(right, `at ${width}`).toBeCloseTo(0, 0);
      }
    }
  });
});

test.describe("the focus follows", () => {
  test("the tab and the year you chose, without scrolling; not when a page just loads", async ({ page }) => {
    await open(page, "/course/00105");
    await expect(page.locator("body")).toBeFocused();
    await tab(page, "Prerequisites").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/prerequisites$/);
    await expect(tab(page, "Prerequisites")).toBeFocused();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("body")).toBeFocused();

    await button(page, "2026–2027. Choose a year").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "2025–2026" }).or(page.getByRole("menuitemradio", { name: "2025–2026" })).click();
    await expect(page).toHaveURL(/2025-2026/);
    await expect(button(page, "2025–2026. Choose a year")).toBeFocused();
    await expect(button(page, "2025–2026. Choose a year")).toBeInViewport();
  });

  test("on a phone: into the window that a row of “More” opens, and it stays there when the list has gone (UX-01)", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page, "/course/00105", { plans: plans() });
    const more = page.getByRole("button", { name: "More", exact: true });
    for (const [row, title] of [
      ["Add to plan…", "Add 00105 to your plan"],
      ["Report a problem", "Report a problem"],
    ]) {
      await more.click();
      await page.getByRole("menuitem", { name: row }).click();
      const heading = page.getByRole("dialog", { name: title }).getByRole("heading", { name: title });
      await expect(heading).toBeFocused();
      await expect(page.locator("[role=dialog]")).toHaveCount(1); // the list, hidden already, was still on its way down
      await expect(heading).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(more).toBeFocused();
    }
  });

  test("the text that Read more opens", async ({ page }) => {
    await open(page, "/course/00103/official");
    await button(page, "Read more: Content").focus();
    await page.keyboard.press("Enter");
    await expect(button(page, "Read more: Content")).toHaveCount(0);
    await expect(page.locator("#about-content :focus")).toContainText("The course goes through the parts");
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
    await expect(page.getByText(/^00105 added to spring 2027$/)).toBeVisible();
    await expect(button(page, "In your plan")).toBeFocused();
    expect(await itemsIn(page)).toEqual(["00105 2027-spring"]);

    await button(page, "Undo").click();
    await expect(button(page, "Add to plan")).toBeVisible();
    expect(await itemsIn(page)).toEqual([]);

    await button(page, "Add to plan").click();
    await still(box);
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

  test("Undo also opens the plan again that was open before", async ({ page }) => {
    const two = JSON.parse(plans());
    two.plans.push({ id: "q", cursor: 0, versions: [{ label: "", at: 1, plan: { ...two.plans[0].versions[0].plan, title: "Plan B" } }] });
    await open(page, "/course/00105", { plans: JSON.stringify(two) });
    const active = () => page.evaluate(() => JSON.parse(localStorage.getItem("plans")!).active);
    await button(page, "Add to plan").click();
    const box = page.getByRole("dialog", { name: "Add 00105 to your plan" });
    await box.getByRole("combobox").or(box.getByRole("button", { name: /My first plan/ })).first().click();
    await page.getByRole("option", { name: "Plan B" }).click();
    await box.getByRole("button", { name: "Add to spring 2027" }).click();
    await expect.poll(active).toBe("q");
    await button(page, "Undo").click();
    await expect.poll(active).toBe("p");
  });

  for (const [prefix, saved, parts] of [
    ["", "Saved", "Parts of this course"],
    ["/da", "Gemt", "Dele af kurset"],
  ])
    test(`the three buttons stay beside the title when their words get longer${prefix && ", in Danish"} (CRS-03)`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 900 });
      await open(page, `${prefix}/course/00105`, { plans: plans(item("00105", "2027-spring")) });
      const group = page.locator("main button[aria-haspopup=dialog]").filter({ visible: true }).first().locator("..");
      const place = async () => {
        const [box, tabs] = [(await group.boundingBox())!, (await page.getByRole("navigation", { name: parts }).boundingBox())!];
        return { top: box.y, end: Math.round(box.x + box.width), tabs: tabs.y };
      };
      for (const width of [1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const before = await place();
        expect(before.end, `${width} px`).toBeGreaterThan(0.8 * width);
        for (const n of [0, 1]) await group.getByRole("button").nth(n).click(); // Save and Compare
        await expect(group).toContainText(saved);
        expect(await place(), `${width} px`).toEqual(before);
        for (const n of [0, 1]) await group.getByRole("button").nth(n).click();
      }
    });

  test("the box follows another tab that takes the course out", async ({ page, context }) => {
    await open(page, "/course/00105", { plans: plans(item("00105", "2027-spring")) });
    await button(page, "In your plan").click();
    await expect(page.getByRole("dialog", { name: "00105 is in your plan" })).toBeVisible();
    const other = await context.newPage();
    await other.goto("/course/00105");
    await other.evaluate((p) => localStorage.setItem("plans", p), plans());
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(button(page, "Add to plan")).toHaveAttribute("aria-expanded", "false");
    await button(page, "Add to plan").click();
    await expect(page.getByRole("dialog", { name: "Add 00105 to your plan" })).toBeVisible();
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

  for (const size of [{ width: 1280, height: 900 }, PHONE])
    test(`a course that is no longer offered but in your plan says so, and can be taken out, at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, "/course/00100", { plans: plans(item("00100", "2026-autumn")) });
      if (size === PHONE) {
        await page.getByRole("button", { name: "More", exact: true }).click();
        await expect(page.getByRole("menuitem", { name: "In your plan" })).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await button(page, "In your plan").click();
      await page.getByRole("dialog", { name: "00100 is in your plan" }).getByRole("button", { name: "Remove from plan" }).click();
      await expect(button(page, "In your plan")).toHaveCount(0);
      await expect(page.getByRole("dialog", { name: "00100 is in your plan" })).toHaveCount(0);
      await expect(page.locator("#main")).toBeFocused(); // its button is gone too: not back to the top of the page (UX-01)
      expect(await itemsIn(page)).toEqual([]);
      await button(page, "Undo").click();
      await expect(button(page, "In your plan")).toHaveAttribute("aria-expanded", "false");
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
