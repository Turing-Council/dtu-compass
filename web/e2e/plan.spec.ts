import { expect, type Locator, type Page, type Request, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { createPlan, kept, linkOf, nameOf, secondTab } from "./plan-helpers";
import { A, answered, AUTUMN, card, checked, checks, dots, item, message, openPlans, openYear1, pick, planOf, S, said, semester, SPRING, step, still, YEAR, YEAR1 } from "./plan-page";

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
    await expect(said(page)).toHaveText("Undone: Removed 00102");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(dots(page, "00102")).toHaveCount(0);
    await expect(said(page)).toHaveText("Done again: Removed 00102");
    await expect(semester(page, A).getByRole("heading", { level: 2 })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(dots(page, "00102", A)).toBeFocused();
    await expect(said(page)).toHaveText("Undone: Removed 00102");
    // The course moves, so its button is another one: the focus goes along both ways.
    await step(page, "00700", "Move to another semester");
    await pick(page, new RegExp(`^${S}`));
    await expect(dots(page, "00700", S)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(dots(page, "00700", A)).toBeFocused();
    // Behind an open window the keys do nothing; from the menu it is said too.
    await page.getByRole("button", { name: "Edit plan", exact: true }).click();
    const form = page.getByRole("dialog", { name: "Edit plan" });
    await form.getByRole("button", { name: "Save changes" }).focus();
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await page.keyboard.press("Escape");
    await expect(form).toBeHidden();
    await expect(dots(page, "00700", A)).toBeVisible();
    await nameOf(page, "First year").click();
    await pick(page, /^Redo/);
    await expect(said(page)).toHaveText(`Done again: Moved 00700 to spring ${YEAR + 1}`);
    await nameOf(page, "First year").click();
    await pick(page, /^Undo/);
    await expect(dots(page, "00700", A)).toBeVisible();
    await page.reload();
    await expect(dots(page, "00102", A)).toBeVisible();
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(YEAR1.items.map((i) => i.code)); // in their old order
  });

  test("a message offers Undo only while it can take that change back (PLAN-10)", async ({ page }) => {
    const last = `${YEAR - 2}-autumn`;
    await openPlans(page, [planOf("Started", [item("00101", last), item("00102")], { start_term: last })]);
    await step(page, "00102", "Remove from plan");
    await expect(message(page).getByRole("button", { name: "Undo" })).toBeVisible();
    await step(page, "00101", "Status");
    await pick(page, /^Failed/);
    await expect(message(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
    await expect(said(page)).toHaveText("00101: Failed");
    await step(page, "00101", "Remove from plan");
    await expect(message(page)).toContainText("00101 removed");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(message(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
  });

  test("moving a course says what happens to its status and grade; back again it is as it was (PLAN-02, PLAN-06)", async ({ page }) => {
    const last = `${YEAR - 2}-autumn`;
    await openPlans(page, [planOf("Started", [item("00101", last, { status: "passed", grade: 12 }), item("00102", last, { status: "failed", grade: 0 }), item("00700")], { start_term: last })]);
    const move = async (code: string, year: number) => {
      await step(page, code, "Move to another semester");
      await pick(page, new RegExp(`^Autumn ${year}`));
    };
    const now = async (code: string) => (await kept(page))[0].items.find((i) => i.code === code);
    await move("00101", YEAR);
    await expect(message(page)).toContainText(`00101 moved to autumn ${YEAR}. It is planned again, without its grade 12.`);
    await move("00102", YEAR);
    await expect(message(page)).toContainText("It is planned again, without its grade 00.");
    await move("00102", YEAR - 2);
    await expect(message(page)).toContainText("It is “Failed” again, with the grade 00.");
    expect(await now("00102")).toMatchObject({ status: "failed", grade: 0, start_term: last });
    await move("00101", YEAR - 2);
    expect(await now("00101")).toMatchObject({ status: "passed", grade: 12, start_term: last });
    await move("00700", YEAR - 2);
    await expect(message(page)).toContainText("It counts as passed.");
  });

  test("another plan never shows the checks of the last one, nor their fixes (PLAN-05)", async ({ page }) => {
    await openPlans(page, [YEAR1, planOf("Second", [item("00450"), item("00102"), item("00115")])]);
    await expect(checks(page).getByRole("status")).toContainText("2 problems");
    await page.route("**/plan**", (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
    await nameOf(page, "First year").click();
    await pick(page, "Second");
    await expect(nameOf(page, "Second")).toBeVisible();
    await expect(checks(page).getByRole("status")).toHaveText(/^(Checking your plan…|Not checked)$/);
    await expect(checks(page).getByRole("status")).toHaveText("Not checked");
    await expect(page.getByText(/taken twice|same time/)).toHaveCount(0);
    await expect(checks(page).getByRole("button", { name: /^(Move|Remove)/ })).toHaveCount(0);
  });

  test("facts of a course that this browser kept are replaced by the ones of today (PLAN-02)", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("plan-courses", JSON.stringify({ "00102": { code: "00102", title: "OLD TITLE", ects: 10, slots: ["E1A"], periods: ["autumn"], weeks: 13, span: 1 } })));
    await openPlans(page, [planOf("Kept", [item("00102")])]);
    await expect(card(page, "00102", A)).toContainText("Discrete Mathematics");
    await expect(page.getByText("OLD TITLE")).toHaveCount(0);
    expect(await store(page, "plan-courses")).toContain("Discrete Mathematics");
  });

  test("a plan the check does not take says why, not “try again” (PLAN-05)", async ({ page }) => {
    await openPlans(page, [planOf("Bachelor", [item("00101")], { programme: "bsc-software-technology", thesis: { start_term: SPRING, ects: 30 } })]);
    await expect(checks(page)).toContainText("This plan can’t be checked");
    await expect(checks(page)).toContainText("Remove the thesis, or choose your master’s programme");
    await expect(checks(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
  });

  test("a mouse drags a course to another period of the same semester (PLAN-02)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1300 }); // January is away from the edge, where a drag scrolls the page
    await openPlans(page, [planOf("Periods", [item("00102")])]);
    const january = semester(page, A).getByRole("region", { name: "January, 3 weeks" });
    await expect(january.getByRole("button", { name: new RegExp(`^Add 3-week course ?, January ${YEAR + 1}$`) })).toBeVisible();
    await answered(page);
    await expect(card(page, "00102", A)).toContainText("Discrete Mathematics");
    const drag = async (to: { x: number; y: number; width: number; height: number }) => {
      const a = (await page.getByRole("listitem").filter({ has: dots(page, "00102") }).last().boundingBox())!;
      await page.mouse.move(a.x + 60, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + 70, a.y + a.height / 2, { steps: 3 });
      await page.mouse.move(to.x + to.width / 2, to.y + Math.min(20, to.height / 2), { steps: 10 });
    };
    await drag((await january.boundingBox())!);
    await expect(january).toHaveClass(/outline-primary/);
    await page.mouse.up();
    await expect(january.getByRole("button", { name: "00102: move, status and more" })).toBeFocused();
    await expect(message(page)).toContainText(`00102 moved to January ${YEAR + 1}`);
    expect((await kept(page))[0].items[0].start_term).toBe(`${YEAR + 1}-jan`);
    await answered(page);
    await drag((await semester(page, A).boundingBox())!);
    await expect(semester(page, A).getByRole("button", { name: "Drop here" })).toBeVisible();
    await page.mouse.up();
    await expect(message(page)).toContainText(`00102 moved to autumn ${YEAR}`);
    await expect(january.getByRole("button", { name: "00102: move, status and more" })).toHaveCount(0);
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
    // what the planner cannot check is said, never passed or failed (CAT-16)
    const check = window.getByRole("region", { name: "Check yourself" });
    await expect(check.getByRole("listitem")).toHaveText([/^Electives: any MSc course at DTU/, /^The project \(00105\) has to be approved/]);
    await expect(check.getByRole("img")).toHaveCount(0);
    await expect(check.getByRole("link", { name: "Read the programme specification" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(window).toBeHidden();
    await expect(all).toBeFocused();
    await expect(card(page, "12100", A)).toContainText("Foundation");
  });

  test("a window opened from a row or from another window gives the focus back to what is still on the page (UX-04)", async ({ page }) => {
    await openPlans(page, [planOf("Master", [item("00101")], { programme: "msc-computer-science-and-engineering" })]);
    const add = page.getByRole("dialog", { name: /^Add to / });
    const row = semester(page, A).getByRole("button", { name: /^Add course/ });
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

  test("Find courses of a rule lists the courses of that rule only; the filter can be taken away (PLAN-13)", async ({ page }) => {
    await openPlans(page, [planOf("Master", [], { programme: "msc-computer-science-and-engineering" })]);
    await page.getByRole("button", { name: "See all" }).click();
    await page.getByRole("dialog", { name: "Parts of your degree" }).getByRole("button", { name: "Find courses , Project" }).click();
    const add = page.getByRole("dialog", { name: /^Add to / });
    const found = add.getByRole("list", { name: "Search" }).getByRole("listitem");
    await expect(found).toHaveCount(1);
    await expect(found).toContainText("00105");
    await add.getByRole("button", { name: "Remove the filter Project" }).click();
    await expect(found).not.toHaveCount(1);
  });

  test("a programme or start without rules says so (PLAN-13)", async ({ page }) => {
    await openPlans(page, [planOf("Early", [item("00101", "2023-autumn")], { start_term: "2023-autumn", programme: "msc-computer-science-and-engineering" })]);
    await expect(page.getByText("We have no degree rules for this programme yet, so parts are not shown.")).toBeVisible();
    await expect(page.getByRole("button", { name: "See all" })).toHaveCount(0);
  });

  test("two semesters stand in a row on a computer, and a course number stays inside its place in the week (PLAN-04)", async ({ page }) => {
    await openPlans(page, [planOf("Master", YEAR1.items, { programme: "msc-computer-science-and-engineering" })]); // four semesters
    await checked(page);
    for (const [width, inRow] of [[320, 1], [390, 1], [1024, 2], [1280, 2], [1920, 2]]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.locator("#plan-semesters section > div > h2").evaluateAll((titles) => titles.filter((t) => t.checkVisibility()).filter((t, _, all) => t.getBoundingClientRect().top === all[0].getBoundingClientRect().top).length), `${width} px`).toBe(inRow);
      const outside = await page.locator("#plan-semesters td > div").evaluateAll((places) =>
        places.filter((place) => {
          if (!place.checkVisibility() || !/^\d{5}$/.test(place.textContent)) return false;
          const text = document.createRange();
          text.selectNodeContents(place);
          const [t, p] = [text.getBoundingClientRect(), place.getBoundingClientRect()];
          return t.left < p.left || t.right > p.right || t.top < p.top || t.bottom > p.bottom;
        }).map((place) => place.textContent),
      );
      expect(outside, `${width} px`).toEqual([]);
    }
  });

  test("a course has the square of its part from the list at the top; without a programme there is none (PLAN-13)", async ({ page }) => {
    await openPlans(page, [planOf("Master", YEAR1.items, { programme: "msc-computer-science-and-engineering" }), YEAR1]);
    await checked(page);
    const square = (el: Locator) => el.locator("[data-part]");
    const colour = (el: Locator) => el.evaluate((x) => getComputedStyle(x).backgroundColor);
    const key = page.getByText("Programme-specific", { exact: true }).locator("xpath=ancestor::*[*[@aria-hidden]][1]/*[@aria-hidden]");
    const blue = await colour(key);
    await expect(square(card(page, "00101", A))).toHaveCSS("background-color", blue);
    await expect(square(card(page, "00700", A))).not.toHaveCSS("background-color", blue);
    await expect(square(semester(page, A).getByRole("cell", { name: "00102" }))).toHaveCSS("background-color", blue);
    await page.getByRole("tab", { name: "Timetable" }).click();
    await expect(square(page.getByRole("cell", { name: /00102/ }))).toHaveCSS("background-color", blue);
    await nameOf(page, "Master").click();
    await pick(page, "First year");
    await expect(nameOf(page, "First year")).toBeVisible();
    await expect(square(page.locator("main"))).toHaveCount(0);
  });

  test("the answer of the check waits while a menu is open: the rows stay under the pointer (PLAN-05)", async ({ page }) => {
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    const isCheck = (r: Request) => !!r.postData()?.includes('"ects_target"');
    await page.route("**/plan", async (route) => {
      if (isCheck(route.request())) await held;
      await route.fallback();
    });
    await openPlans(page, [YEAR1]);
    await dots(page, "00102").click();
    const row = page.getByRole("menuitem", { name: "Remove from plan" });
    await still(row);
    const at = (await row.boundingBox())!;
    await page.mouse.move(at.x + 40, at.y + at.height / 2);
    await page.mouse.down();
    const came = page.waitForEvent("requestfinished", isCheck);
    answer();
    await came;
    await page.waitForTimeout(300); // time to draw it
    expect(await row.boundingBox()).toEqual(at);
    await page.mouse.up();
    await expect(dots(page, "00102")).toHaveCount(0);
    await expect(checks(page).getByRole("status")).toContainText("2 problems");
  });

  test("a menu that is opened right after \"Remove from plan\" keeps the focus (UX-01)", async ({ page }) => {
    await openYear1(page);
    const next = await dots(page, "00101", A).elementHandle();
    await dots(page, "00102", A).click();
    const row = page.getByRole("menuitem", { name: "Remove from plan" });
    await still(row);
    await row.evaluate((el, next) => {
      (el as HTMLElement).click();
      setTimeout(() => {
        (next as HTMLElement).focus();
        (next as HTMLElement).click();
      }, 150);
    }, next);
    await expect(dots(page, "00102")).toHaveCount(0);
    await expect(page.getByRole("menu")).toBeVisible();
    await page.waitForTimeout(500); // the last try for the place of the focus after the removal is over
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=menu]"))).toBe(true);
  });

  test("nothing is said about degree rules while the check is on its way (PLAN-13)", async ({ page }) => {
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/plan", async (route) => {
      if (route.request().postData()?.includes('"ects_target"')) await held;
      await route.fallback();
    });
    await openPlans(page, [planOf("My plan", [item("00101")], { programme: "msc-computer-science-and-engineering" })]);
    await expect(card(page, "00101", A)).toBeVisible();
    await expect(checks(page).getByRole("status")).toContainText("Checking");
    await expect(page.getByText(/no degree rules/i)).toHaveCount(0);
    answer();
    await expect(page.getByRole("button", { name: "See all" })).toBeVisible();
    await expect(page.getByText(/no degree rules/i)).toHaveCount(0);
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

  test("course page: Add to plan, then it is said on other courses, all in the browser", async ({ page, request }) => {
    const html = await (await request.get("/course/00110")).text();
    expect(html).not.toContain("In your plan</button>"); // the cached page never carries plan state (§4.6)
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await page.getByRole("button", { name: "Create a plan" }).or(page.getByRole("link", { name: "Create a plan" })).click();
    await createPlan(page);
    await expect(dots(page, "00105")).toBeVisible(); // it came along, in the next semester it runs
    await page.goto("/course/00105");
    await expect(page.getByRole("button", { name: "In your plan", exact: true })).toBeVisible();
    await page.goto("/plan");
    await expect(page.getByRole("button", { name: "00105: move, status and more" })).toBeVisible();
  });

});

// The student's plan never gets lost and never changes by itself (PLAN-01).
test.describe("keeping the plan", () => {
  test("a plan with a 3-week course before its first semester opens: stored, from a link, and after the start is edited", async ({ page }) => {
    const early = (title: string, period: string) => planOf(title, [item("00999", `${YEAR + 1}-${period}`), item("00110", `${YEAR + 1}-autumn`)], { start_term: period === "jan" ? SPRING : `${YEAR + 1}-autumn` });
    await openPlans(page, [early("January", "jan"), early("June", "jun"), YEAR1]);
    await expect(card(page, "00999", A)).toBeVisible();
    await nameOf(page, "January").click();
    await page.getByRole("menuitemradio", { name: "June" }).click();
    await expect(card(page, "00999", S)).toBeVisible();
    await nameOf(page, "June").click();
    await page.getByRole("menuitemradio", { name: "First year" }).click();
    await page.getByRole("button", { name: "Edit plan", exact: true }).click();
    await page.getByRole("combobox", { name: "When did you start?" }).click();
    await page.getByRole("option", { name: `Spring ${YEAR + 1}`, exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(card(page, "00999", A)).toBeVisible();
    await page.goto(linkOf(early("Shared", "jan")));
    await expect(page.getByRole("heading", { level: 1, name: "Shared" })).toBeVisible();
    await expect(page.getByText("View only")).toBeVisible();
  });

  test("when the page breaks while it draws a plan, it says that the plan is still there, with ways out (UX-04)", async ({ page }) => {
    // The names of the days are only asked for to draw a week: while `broken` is set, that fails.
    await page.addInitScript(() => {
      const Real = Intl.DateTimeFormat;
      Intl.DateTimeFormat = new Proxy(Real, {
        construct(target, args) {
          if (sessionStorage.getItem("broken") && args[1]?.weekday) throw new Error("test: the week can't be drawn");
          return Reflect.construct(target, args);
        },
      });
    });
    await openPlans(page, [YEAR1]);
    await step(page, "00102", "Remove from plan");
    await expect(dots(page, "00102")).toHaveCount(0);
    await page.evaluate(() => sessionStorage.setItem("broken", "1"));
    await page.reload();
    const alert = page.getByRole("alert").filter({ hasText: "We couldn’t show this plan" });
    await expect(alert).toContainText("Your plan is still in this browser.");
    await expect(alert.getByRole("link", { name: "My plans" })).toHaveAttribute("href", "/plans");
    const file = page.waitForEvent("download");
    await alert.getByRole("button", { name: "Download my plan" }).click();
    expect((await file).suggestedFilename()).toBe("first-year.json");
    await page.evaluate(() => sessionStorage.removeItem("broken"));
    await alert.getByRole("button", { name: "Undo the last change" }).click();
    await expect(dots(page, "00102")).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test("a store we can't read is backed up, never lost", async ({ page }) => {
    // Set before the page's own scripts run: writing it after goto raced the planner's hydration, which saves its own store over it.
    await page.addInitScript(() => localStorage.setItem("plans", "{oops"));
    await page.goto("/plan");
    await expect(page.getByText("We couldn’t read the plans in this browser")).toBeVisible();
    expect(await store(page, "plans-backup")).toBe("{oops");
  });

  test("plans from a newer version are never written over, here or from a course page", async ({ page }) => {
    const future = JSON.stringify({ v: 2, plans: [{ id: "x", future: true }] });
    await page.goto("/plan");
    await page.evaluate((v) => localStorage.setItem("plans", v), future);
    await page.reload();
    await expect(page.getByText("These plans were saved by a newer version of DTU Compass")).toBeVisible();
    await page.getByRole("button", { name: "Start from this" }).click();
    await expect(page.getByText("These plans were saved by a newer version of DTU Compass")).toBeVisible();
    expect(await store(page)).toBe(future);
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await expect(page.getByRole("dialog").getByText(/^Your plans were saved by a newer version/)).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: /^Add to/ })).toHaveCount(0);
    expect(await store(page)).toBe(future);
  });

  test("two tabs: a change in one shows in the other, and nothing of either is lost", async ({ page }) => {
    await openYear1(page);
    const other = await secondTab(page, "First year");
    await answered(other);
    await step(page, "00102", "Remove from plan");
    await expect(dots(other, "00102")).toHaveCount(0);
    await expect(other.getByText("This plan was changed in another tab")).toBeVisible();
    await step(other, "00101", "Remove from plan");
    await expect(dots(page, "00101")).toHaveCount(0);
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(["00700", "00120", "00999", "00110"]);
    await other.close();
  });

  test("two tabs: a change made while the second one is still opening is not written over", async ({ page }) => {
    await page.addInitScript(() => {
      // The other tab takes 00102 out just after this one has read the plans, and before it has drawn them.
      const [get, listen] = [Storage.prototype.getItem, window.addEventListener];
      let read = false;
      Storage.prototype.getItem = function (key) {
        const value = get.call(this, key);
        if (key === "plans" && value) {
          read = true;
          queueMicrotask(() => (read = false));
        }
        return value;
      };
      window.addEventListener = function (this: Window, ...args: Parameters<typeof listen>) {
        listen.apply(this, args);
        if (args[0] !== "storage" || !read) return;
        window.addEventListener = listen;
        const all = JSON.parse(get.call(localStorage, "plans")!);
        const [plan] = all.plans;
        const now = plan.versions[plan.cursor].plan;
        const items = now.items.filter((i: { code: string }) => i.code !== "00102");
        all.plans = [{ ...plan, versions: [...plan.versions, { plan: { ...now, items }, label: "Removed 00102", at: Date.now() }], cursor: plan.cursor + 1 }];
        const newValue = JSON.stringify(all);
        localStorage.setItem("plans", newValue);
        window.dispatchEvent(new StorageEvent("storage", { key: "plans", newValue }));
        Object.assign(window, { changed: true });
      } as typeof listen;
    });
    await openYear1(page);
    expect(await page.evaluate(() => "changed" in window)).toBe(true);
    await expect(dots(page, "00102")).toHaveCount(0);
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(["00101", "00700", "00120", "00999", "00110"]);
  });

  test("two tabs: a plan deleted in one is called deleted in the other", async ({ page }) => {
    await openPlans(page, [YEAR1, planOf("Second", [item("00102")])]);
    const other = await secondTab(page, "First year");
    await other.evaluate(() => {
      const all = JSON.parse(localStorage.getItem("plans")!);
      localStorage.setItem("plans", JSON.stringify({ ...all, active: "p1", plans: all.plans.slice(1) }));
    });
    await expect(nameOf(page, "Second")).toBeVisible();
    await expect(page.getByText("That plan was deleted somewhere else")).toBeVisible();
    await expect(page.getByText("This plan was changed in another tab")).toHaveCount(0);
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
    await expect(page.getByText(/The checks are from today \d\d:\d\d and run again with the connection\./)).toBeVisible();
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
