import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { kept, nameOf } from "./plan-helpers";
import { A, AUTUMN, card, checked, checks, dots, item, message, openPlans, openYear1, pick, planOf, S, said, semester, SPRING, step, YEAR, YEAR1 } from "./plan-page";

// The plan itself (PLAN-01, PLAN-02, PLAN-05…07, UX-01…04). Its windows, the first visit, import and sharing: plan-windows.spec.ts.
const DOWN = `http://localhost:${PORTS.downWeb}`;
const store = (page: Page, key = "plans") => page.evaluate((k) => localStorage.getItem(k), key);

test.describe("planner", () => {
  test("a clash: both courses say it, the week shows it, and one press solves it (PLAN-05)", async ({ page }) => {
    await openYear1(page);
    const problem = checks(page).getByRole("listitem").filter({ hasText: `Two courses at the same time in autumn ${YEAR}` });
    await expect(problem).toContainText("00700 and 00101 both run Monday 8–12.");
    await expect(checks(page).getByRole("status")).toContainText("2 problems");
    await expect(card(page, "00700", A)).toContainText("Mon 8–12 is taken twice");
    await expect(card(page, "00101", A)).toContainText("Mon 8–12 is taken twice");
    await expect(dots(page, "00120")).toHaveCount(2); // over two semesters it stands in both (ADR-003)
    await expect(card(page, "00120", A)).toContainText(`Goes on in spring ${YEAR + 1}`);
    await problem.getByRole("button", { name: `Move 00700 to spring ${YEAR + 1}` }).click();
    await expect(card(page, "00700", S)).toBeVisible();
    await expect(problem).toHaveCount(0);
    await expect(card(page, "00700", S)).not.toContainText("taken twice");
    await expect(checks(page).getByRole("status")).toContainText("1 problem");
    await expect(message(page)).toContainText(`00700 moved to spring ${YEAR + 1}`);
  });

  test("undo and redo from the keyboard and from the message, with the focus back on the course; kept on reload (PLAN-10)", async ({ page }) => {
    await openYear1(page);
    await step(page, "00102", "Remove from plan");
    await expect(dots(page, "00102")).toHaveCount(0);
    await expect(semester(page, A).getByRole("heading", { level: 2 })).toBeFocused();
    await expect(message(page)).toContainText("00102 removed");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(dots(page, "00102", A)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(dots(page, "00102")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(dots(page, "00102", A)).toBeVisible();
    await page.reload();
    await expect(dots(page, "00102", A)).toBeVisible();
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(YEAR1.items.map((i) => i.code)); // in their old order
  });

  test("status and grade: a semester that has not started takes neither; a grade is kept in this browser (PLAN-06)", async ({ page }) => {
    const last = `${YEAR - 2}-autumn`;
    await openPlans(page, [planOf("Started", [item("00101", last), item("00102")], { start_term: last })]);
    await step(page, "00102", "Status");
    await expect(page.getByRole("menuitemradio", { name: /^Passed/ })).toBeDisabled();
    await page.keyboard.press("Escape");
    await step(page, "00101", "Status");
    await pick(page, /^Passed/);
    await pick(page, "12"); // the grade is asked for next
    await expect(card(page, "00101", `Autumn ${YEAR - 2}`)).toContainText("Passed");
    await expect(said(page)).toContainText("00101: 12");
    await page.reload();
    await dots(page, "00101").click();
    await expect(page.getByRole("menuitem", { name: /^My grade/ })).toContainText("12");
  });

  test("Move to another semester: no dragging needed, and the focus goes with the course (PLAN-02, UX-01)", async ({ page }) => {
    await openYear1(page);
    await dots(page, "00102").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Move to another semester" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitemradio", { name: new RegExp(`^${A}`) })).toBeFocused(); // where it is now
    const to = page.getByRole("menuitemradio", { name: new RegExp(`^${S}`) });
    await expect(to).toBeDisabled(); // 00102 only runs in autumn: it says why and does nothing
    await expect(to).toContainText("Not offered in spring");
    const next = page.getByRole("menuitemradio", { name: new RegExp(`^Autumn ${YEAR + 1}`) });
    await expect(next).toContainText("Adds a semester");
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(dots(page, "00102", `Autumn ${YEAR + 1}`)).toBeFocused();
    await expect(dots(page, "00102")).toHaveCount(1);
    await expect(message(page)).toContainText(`00102 moved to autumn ${YEAR + 1}`);
  });

  test("Move to a semester far down the page brings the course into view (UX-01)", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 500 });
    await openPlans(page, [{ ...YEAR1, items: [...YEAR1.items, { ...item("00450", `${YEAR + 2}-autumn`), item_id: "far", status: "planned" }] }]);
    await step(page, "00102", "Move to another semester");
    await pick(page, new RegExp(`^Autumn ${YEAR + 2}`));
    const moved = dots(page, "00102", `Autumn ${YEAR + 2}`);
    await expect(moved).toBeFocused();
    await expect(moved).toBeInViewport();
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const)
    test(`a mouse drags a course to another semester: the same as its menu, kept on reload; Escape puts it back (PLAN-02, ${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.setViewportSize({ width: 1440, height: 900 });
      await openYear1(page);
      await checked(page);
      const from = semester(page, A);
      const to = semester(page, S);
      async function lift(code: string) {
        await card(page, code, A).evaluate((el) => el.scrollIntoView({ block: "center" })); // mid-screen, so the page doesn't scroll by itself
        const a = (await card(page, code, A).boundingBox())!;
        const b = (await to.boundingBox())!;
        await page.mouse.move(a.x + 60, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(a.x + 70, a.y + a.height / 2, { steps: 3 });
        await expect(said(page)).toContainText(`Picked up ${code}.`);
        await page.mouse.move(b.x + b.width / 2, a.y + a.height / 2, { steps: 10 });
        return a;
      }
      // Its old place is only looked at; the one under the pointer is the course.
      const a = await lift("00700");
      await expect(to.getByRole("button", { name: "Drop here" })).toBeVisible();
      await expect(from.locator("li[aria-hidden=true]")).toContainText("00700");
      await page.keyboard.press("Escape");
      await expect(from.locator("li[aria-hidden=true]")).toHaveCount(0);
      await page.mouse.move(a.x + 60, a.y + a.height / 2, { steps: 5 });
      await page.mouse.up();
      await expect(said(page)).toContainText(`00700 is back in autumn ${YEAR}.`);
      await expect(dots(page, "00700", A)).toBeFocused();

      // A course that doesn't run there: the semester says why, and it stays where it was.
      await lift("00102");
      await expect(to.getByText("Not offered in spring")).toBeVisible();
      await expect(to.locator("[aria-disabled=true]").first()).toBeVisible();
      await page.mouse.up();
      await expect(dots(page, "00102", A)).toBeVisible();
      await expect(to.getByText("Not offered in spring")).toHaveCount(0);

      await lift("00700");
      await page.mouse.up();
      await expect(dots(page, "00700", S)).toBeFocused();
      await expect(dots(page, "00700")).toHaveCount(1);
      await expect(message(page)).toContainText(`00700 moved to spring ${YEAR + 1}`);
      await page.reload();
      await expect(dots(page, "00700", S)).toBeVisible();
    });

  test("the timetable has an address: Back, a reload and a link come to the same week (PLAN-07)", async ({ page }) => {
    await openYear1(page);
    await page.getByRole("tab", { name: "Timetable" }).click();
    await page.getByRole("tab", { name: new RegExp(`^${S}`) }).click();
    await expect(page).toHaveURL(new RegExp(`view=timetable&term=spring-${YEAR + 1}$`));
    await expect(page.getByRole("table", { name: `Your week in spring ${YEAR + 1}` })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("table", { name: `Your week in spring ${YEAR + 1}` })).toBeVisible();
    await page.goto(`/plan?view=timetable&term=autumn-${YEAR}`);
    await expect(page.getByRole("table", { name: `Your week in autumn ${YEAR}` })).toBeVisible();
    // The clash of this week stands beside it, with every way out.
    await page.getByRole("button", { name: `Move 00700 to spring ${YEAR + 1}` }).click();
    await expect(page.getByText("Nothing clashes in this week")).toBeVisible();
    await page.getByRole("tab", { name: "Semesters" }).click();
    await expect(semester(page, S)).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("table", { name: `Your week in autumn ${YEAR}` })).toBeVisible();
  });

  test("a course with alternative schedules clashes only when none is free; the week shows the others (#96)", async ({ page }) => {
    // 00101 has E1A: scheme A of 00115 (E1A, E2A) overlaps it, scheme B (E3A, E4A) is free. The alternatives come
    // first in the plan on purpose: the week must not show a clash because the first scheme was taken in order.
    await openPlans(page, [planOf("Two schedules", [item("00115"), item("00101")])]);
    await checked(page);
    await expect(checks(page).getByText("Two courses at the same time")).toHaveCount(0);
    await expect(card(page, "00115", A)).not.toContainText("taken twice");
    await page.getByRole("tab", { name: "Timetable" }).click();
    await expect(page.getByRole("table", { name: `Your week in autumn ${YEAR}` }).getByText("or 00115").first()).toBeVisible();
    await expect(page.getByText("Nothing clashes in this week")).toBeVisible();
  });

  test("I've taken it: kept in this browser, read again after a reload, used by the check, and can be taken back", async ({ page }) => {
    await openPlans(page, [planOf("Taken", [item("00110"), item("00105", SPRING)])]);
    const tip = checks(page).getByText("00105 builds on one course");
    await expect(tip).toBeVisible();
    await checks(page).getByRole("button", { name: "I’ve taken it" }).click();
    await expect(tip).toHaveCount(0);
    await expect(checks(page).getByText("00102 or 00103 is marked as taken")).toBeVisible();
    expect(JSON.parse((await store(page, "taken-before"))!)).toEqual(["00102|00103"]);
    await page.reload();
    await expect(dots(page, "00105")).toBeVisible();
    await expect(checks(page).getByText("Checking")).toHaveCount(0);
    await expect(checks(page).getByRole("status")).toContainText(/warning/); // the answer is there
    await expect(tip).toHaveCount(0);
    await step(page, "00105", "I haven’t taken what it builds on");
    await expect(tip).toBeVisible();
    expect(JSON.parse((await store(page, "taken-before"))!)).toEqual([]);
  });

  test("See all: the parts and the rules of the programme; closing gives the focus back (PLAN-13)", async ({ page }) => {
    await openPlans(page, [planOf("Master", [item("12100"), item("38400"), item("00101")], { programme: "msc-computer-science-and-engineering" })]);
    const all = page.getByRole("button", { name: "See all" });
    await all.click();
    const window = page.getByRole("dialog", { name: "Parts of your degree" });
    await expect(window.getByText("10 of 10 ECTS")).toBeVisible();
    const core = window.getByRole("listitem").filter({ hasText: "Core courses" });
    await expect(core).toContainText("Choose 2 of 3. 1 of 2 planned: 00101");
    await expect(core.getByRole("img", { name: "Not met" })).toBeVisible();
    await expect(window.getByRole("listitem").filter({ hasText: "Quantitative sustainability" }).getByRole("img", { name: "Met", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(window).toBeHidden();
    await expect(all).toBeFocused();
    await expect(card(page, "12100", A)).toContainText("Foundation");
  });

  test("a window opened from a row or from another window gives the focus back to what is still on the page (UX-04)", async ({ page }) => {
    await openPlans(page, [planOf("Master", [item("00101")], { programme: "msc-computer-science-and-engineering" })]);
    const add = page.getByRole("dialog", { name: /^Add to / });
    const row = semester(page, A).getByRole("button", { name: "Add course", exact: true });
    await row.click();
    await expect(add).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(add).toBeHidden();
    await expect(row).toBeFocused();
    const all = page.getByRole("button", { name: "See all" });
    await all.click();
    await page.getByRole("dialog", { name: "Parts of your degree" }).getByRole("button", { name: /^Find courses/ }).first().click();
    await expect(add).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Parts of your degree" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(add).toBeHidden();
    await expect(all).toBeFocused();
  });

  test("a programme or start without rules says so (PLAN-13)", async ({ page }) => {
    await openPlans(page, [planOf("Early", [item("00101", "2023-autumn")], { start_term: "2023-autumn", programme: "msc-computer-science-and-engineering" })]);
    await expect(page.getByText("We have no degree rules for this programme yet, so parts are not shown.")).toBeVisible();
    await expect(page.getByRole("button", { name: "See all" })).toHaveCount(0);
  });

  test("import from a studieplan paste adds a new plan after a preview", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("textbox", { name: "Plan link, plan JSON or studieplan text" }).fill("00101 Introduction to Programming\n00102 Discrete Mathematics");
    await page.getByRole("button", { name: "Preview" }).last().click();
    await expect(page.getByText("2 courses over 1 term", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Add as new plan" }).click();
    await expect(page.getByRole("button", { name: "00101: move, status and more" })).toBeVisible();
  });

  test("a course added is kept when the plan has none of its facts: a code we don't know stays in the plan", async ({ page }) => {
    await openPlans(page, [planOf("Unknown", [item("00101"), item("09999")])]);
    await expect(card(page, "09999", A)).toContainText("We don’t know this code");
    await page.reload();
    await expect(dots(page, "09999")).toBeVisible();
  });

  test("Danish: the page, its checks and its menus, with nothing of the server's English (#83)", async ({ page }) => {
    await openPlans(page, [planOf("Dansk", [item("00101"), item("00700"), item("00110")])], "/da");
    const list = page.getByRole("region", { name: "Tjek af planen" });
    await expect(list.getByText(`To kurser på samme tid i efteråret ${YEAR}`)).toBeVisible();
    await expect(list.getByText("00110 kræver 00105 først")).toBeVisible();
    await expect(page.getByText(/needs 00105|same weekly slot/)).toHaveCount(0);
    await page.getByRole("button", { name: "00101: flyt, status og mere" }).click();
    await expect(page.getByRole("menuitem", { name: "Flyt til et andet semester" })).toBeVisible();
  });

  test("the first visit in Danish", async ({ page }) => {
    await page.goto("/da/plan");
    await expect(page.getByRole("heading", { level: 1, name: "Studieplanlægger" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start en plan" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Planlæg med din AI-assistent" })).toHaveAttribute("href", "/da/connect");
  });

  test("no approved templates: the template card is left out, blank and import lead, and nothing moves while the list loads", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let answered!: () => void;
    const listed = new Promise<void>((resolve) => (answered = resolve));
    await page.route(
      (u) => u.pathname === "/plan",
      async (route) => {
        if (route.request().method() !== "POST") return route.continue(); // the page itself; the POST is the list_templates server action
        await held; // the list stays loading until the test has looked
        await route.continue();
        answered();
      },
    );
    await page.goto(`http://localhost:${PORTS.noTemplatesWeb}/plan`);
    await expect(page.getByRole("heading", { name: "Start a plan" })).toBeVisible();
    const blank = page.getByRole("heading", { name: "Start blank" });
    await expect(blank).toBeVisible();
    expect(await page.getByRole("heading", { name: "From my programme" }).count()).toBe(0); // one look, no retry: not while the list is still loading
    const before = await blank.boundingBox();
    release();
    await listed;
    await page.waitForTimeout(500); // the answer is rendered
    await expect(page.getByRole("heading", { name: "From my programme" })).toHaveCount(0);
    expect(await blank.boundingBox()).toEqual(before); // the empty case never moves
    await expect(page.getByRole("button", { name: "Start blank" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Import" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "From my programme" })).toHaveCount(0);
    await expect(page.getByText("No programme templates yet")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Plan with your AI assistant" })).toHaveAttribute("href", "/connect"); // the secondary assistant link stays
  });

  test("course page: Add to plan, then it is said on other courses, all in the browser", async ({ page, request }) => {
    const html = await (await request.get("/course/00110")).text();
    expect(html).not.toContain("In your plan</button>"); // the cached page never carries plan state (§4.6)
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await page.getByRole("button", { name: "Create a plan" }).or(page.getByRole("link", { name: "Create a plan" })).click();
    await page.getByRole("button", { name: "Start blank" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible(); // it came along, in the next semester it runs
    await page.goto("/course/00105");
    await expect(page.getByRole("button", { name: "In your plan", exact: true })).toBeVisible();
    await page.goto("/plan");
    await expect(page.getByRole("button", { name: "00105: move, status and more" })).toBeVisible();
  });

});

// The student's plan never gets lost and never changes by itself (PLAN-01).
test.describe("keeping the plan", () => {
  test("a store we can't read is backed up, never lost; a bad import link says so", async ({ page }) => {
    // Set before the page's own scripts run: writing it after goto raced the planner's hydration, which saves its own store over it.
    await page.addInitScript(() => localStorage.setItem("plans", "{oops"));
    await page.goto("/plan");
    await expect(page.getByText("We couldn’t read the plans in this browser")).toBeVisible();
    expect(await store(page, "plans-backup")).toBe("{oops");
    await page.goto("/plan/import#v1.garbage!");
    await expect(page.getByText("This link has no plan in it.")).toBeVisible();
  });

  test("plans from a newer version are never written over, here or from a course page", async ({ page }) => {
    const future = JSON.stringify({ v: 2, plans: [{ id: "x", future: true }] });
    await page.goto("/plan");
    await page.evaluate((v) => localStorage.setItem("plans", v), future);
    await page.reload();
    await expect(page.getByText("These plans were saved by a newer version of DTU Compass")).toBeVisible();
    await page.getByRole("button", { name: "Start blank" }).click();
    expect(await store(page)).toBe(future);
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await expect(page.getByRole("dialog").getByText(/^Your plans were saved by a newer version/)).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: /^Add to/ })).toHaveCount(0);
    expect(await store(page)).toBe(future);
  });

  test("two tabs: a change in one shows in the other, and nothing of either is lost", async ({ page, context }) => {
    await openYear1(page);
    const other = await context.newPage();
    await other.goto("/plan");
    await step(page, "00102", "Remove from plan");
    await expect(dots(other, "00102")).toHaveCount(0);
    await expect(other.getByText("This plan was changed in another tab")).toBeVisible();
    await step(other, "00101", "Remove from plan");
    await expect(dots(page, "00101")).toHaveCount(0);
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(["00700", "00120", "00999", "00110"]);
    await other.close();
  });

  test("a browser that keeps nothing says so at once, and the plan can be downloaded (PLAN-01)", async ({ page }) => {
    await page.addInitScript((plan) => {
      const seed = JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", versions: [{ plan, label: "seed", at: 1 }], cursor: 0 }] });
      Storage.prototype.getItem = (key) => (key === "plans" ? seed : null);
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    }, YEAR1);
    await page.goto("/plan");
    await expect(nameOf(page, "First year")).toBeVisible();
    const banner = page.getByRole("status", { name: "Messages" });
    await expect(banner.getByText("This browser won’t keep your plan")).toBeVisible();
    await step(page, "00102", "Remove from plan"); // the page still works
    await expect(dots(page, "00102")).toHaveCount(0);
    const [file] = await Promise.all([page.waitForEvent("download"), banner.getByRole("button", { name: "Download my plan" }).click()]);
    expect(file.suggestedFilename()).toMatch(/\.json$/);
  });

  test("a save that fails says so, stays on the page, and Try again keeps it", async ({ page }) => {
    await openYear1(page);
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "plans" && !(window as { free?: boolean }).free) throw new DOMException("full", "QuotaExceededError");
        set.call(this, key, value);
      };
    });
    await step(page, "00102", "Remove from plan");
    await expect(page.getByRole("status", { name: "Messages" }).getByText("We couldn’t save your last change")).toBeVisible();
    await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
    expect((await kept(page))[0].items).toHaveLength(6);
    await page.evaluate(() => Object.assign(window, { free: true }));
    await page.getByRole("status", { name: "Messages" }).getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("status", { name: "Messages" }).getByText("We couldn’t save your last change")).toHaveCount(0);
    expect((await kept(page))[0].items).toHaveLength(5);
  });

  test("offline: the plan can be changed and is kept; what needs the connection waits (UX-04)", async ({ page, context }) => {
    await openYear1(page);
    await checked(page);
    await context.setOffline(true);
    await expect(page.getByText("You are offline", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share" })).toBeDisabled();
    await step(page, "00700", "Remove from plan");
    await expect(checks(page).getByText("We can’t check your plan right now")).toBeVisible();
    expect((await kept(page))[0].items.map((i) => i.code)).not.toContain("00700");
    await context.setOffline(false);
    await expect(page.getByText("You are offline", { exact: true })).toHaveCount(0);
    await expect(checks(page).getByText("Two courses at the same time")).toHaveCount(0);
    await expect(checks(page).getByText("We can’t check your plan right now")).toHaveCount(0);
  });

  test("the server is down: the plan is there with its name, and nothing of it changes", async ({ page }) => {
    await page.goto(`${DOWN}/plan`);
    const value = JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", versions: [{ plan: YEAR1, label: "seed", at: 1 }], cursor: 0 }] });
    await page.evaluate((v) => localStorage.setItem("plans", v), value);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "First year" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "We couldn’t load the course data" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download my plan" })).toBeVisible();
    expect((await kept(page))[0]).toMatchObject(YEAR1);
  });

  test("files of the site that do not load leave the plan in place, and its menus open (PERF-03)", async ({ page }) => {
    await openYear1(page);
    await checked(page);
    await page.waitForLoadState("networkidle");
    await page.route("**/_next/static/chunks/**", (r) => r.abort());
    await step(page, "00102", "Move to another semester");
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Timetable" }).click();
    await expect(page.getByRole("table").first()).toBeVisible();
    await page.getByRole("tab", { name: "Semesters" }).click();
    await expect(dots(page, "00102", A)).toBeVisible();
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
  });

  test("grades never leave the browser with the check", async ({ page }) => {
    const bodies: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST") bodies.push(r.postData() ?? "");
    });
    const last = `${YEAR - 2}-autumn`;
    await openPlans(page, [planOf("Graded", [item("00101", last, { status: "passed", grade: 12 }), item("00102", AUTUMN)], { start_term: last })]);
    await checked(page);
    await step(page, "00102", "Remove from plan");
    await expect.poll(() => bodies.filter((b) => b.includes("00101")).length).toBeGreaterThan(1);
    for (const b of bodies) expect(b).not.toMatch(/"grade"|\\"grade/);
  });
});
