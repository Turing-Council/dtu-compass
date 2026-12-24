// PLAN-11: /compare holds up to four courses in its address. Against e2e/mock-api.ts.
import { expect, type Page, test } from "@playwright/test";

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: "networkidle" });
};
const main = (page: Page) => page.getByRole("main");
/** The cells of one line of the comparison, without its name. */
const row = (page: Page, label: string) => main(page).getByRole("row").filter({ has: page.getByRole("rowheader", { name: label }) }).getByRole("cell");
const saved = (page: Page, codes: string[]) => page.addInitScript((c) => localStorage.setItem("saved", c), JSON.stringify(codes));
const removers = (page: Page) => main(page).getByRole("button", { name: /^Remove / });
/** The list this browser keeps, which the bar on the other pages shows. */
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("compare") ?? "null") as string[] | null);
/** Holds back the next page's answer, so that a second press comes while the first page is still shown. */
const slowPages = (page: Page) =>
  page.route(/\/compare\?.*_rsc=/, async (route) => {
    await new Promise((done) => setTimeout(done, 800));
    await route.continue().catch(() => {}); // a newer press has dropped this one
  });

test.describe("computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("four courses side by side, with the server's sentence", async ({ page }) => {
    await open(page, "/compare?c=00105,00101,00450,00700");
    await expect(page.getByRole("heading", { level: 1, name: "Compare courses" })).toBeVisible();
    await expect(main(page)).toContainText("In short: 00105 runs in spring, 00101 in autumn, 00450 and 00700 in autumn and spring.");
    for (const code of ["00105", "00101", "00450", "00700"]) await expect(main(page).getByRole("button", { name: `Remove ${code}` })).toBeVisible();
    await expect(row(page, "ECTS")).toHaveText(["7.5", "5", "5", "2.5"]);
    await expect(row(page, "Average grade").nth(3)).toHaveText("Pass or fail");
    await expect(main(page).getByRole("button", { name: "Add a course" })).toHaveCount(0); // full
  });

  test("a number from too few answers is not shown", async ({ page }) => {
    await open(page, "/compare?c=00105,00999"); // 00999 has one answer
    for (const label of ["Workload", "Took more time than expected", "Student rating", "Learned a lot"]) await expect(row(page, label).nth(1), label).toHaveText("Too few to say");
    await expect(row(page, "Workload").first()).toContainText("3.6");
  });

  test("only what differs: the lines that are the same go, and are said in one sentence", async ({ page }) => {
    await open(page, "/compare?c=00105,00101");
    await expect(row(page, "Level")).toHaveCount(2);
    await main(page).getByRole("switch", { name: "Only show what differs" }).click();
    await expect(page).toHaveURL(/differs=1/);
    await expect(row(page, "Level")).toHaveCount(0);
    await expect(main(page)).toContainText("The same for all:");
    await page.reload({ waitUntil: "networkidle" });
    await expect(main(page).getByRole("switch", { name: "Only show what differs" })).toBeChecked();
  });

  test("old addresses still work: codes=, repeated c and lower case", async ({ page }) => {
    for (const path of ["/compare?codes=00105,00101", "/compare?c=00105&c=00101", "/compare?c=00105%2000101"]) {
      await open(page, path);
      await expect(main(page).getByRole("button", { name: /^Remove / }), path).toHaveCount(2);
    }
  });

  test("an unknown code, too many courses and two that overlap are said", async ({ page }) => {
    await open(page, "/compare?c=00105,00199");
    await expect(main(page).getByText("No course 00199")).toBeVisible();
    await expect(main(page).getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await expect(main(page)).toContainText("Add one more to compare.");

    await open(page, "/compare?c=00105,00101,00450,00700,00103");
    await expect(main(page).getByText("You can compare up to 4 courses")).toBeVisible();
    await expect(main(page).getByRole("button", { name: /^Remove / })).toHaveCount(4);

    await open(page, "/compare?c=00120,00115");
    await expect(main(page).getByText("00120 and 00115 overlap.")).toBeVisible();

    await open(page, "/compare?c=00198,00199"); // none of them exist: the server answers 404
    await expect(main(page).getByText("No courses 00198 and 00199")).toBeVisible();
    await expect(main(page).getByRole("button", { name: "Course code or name" })).toBeVisible();
  });

  test("removing a course changes the address, and Back brings it back", async ({ page }) => {
    await open(page, "/compare?c=00105,00101");
    await main(page).getByRole("button", { name: "Remove 00105" }).click();
    await expect(page).toHaveURL(/c=00101$/);
    await expect(main(page).getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await page.goBack();
    await expect(main(page).getByRole("button", { name: /^Remove / })).toHaveCount(2);
  });

  test("adding with the keyboard: the field, the first match, focus goes to the new course", async ({ page }) => {
    await open(page, "/compare?c=00105");
    const add = main(page).getByRole("button", { name: "Add a course" }).first();
    await add.focus();
    await page.keyboard.press("Enter");
    const field = page.getByRole("combobox", { name: "Course code or name" });
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(add).toBeFocused();
    await page.keyboard.press("Enter");
    await field.fill("00101");
    await expect(page.getByRole("option", { name: /Introduction to Programming/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("link", { name: /^Show .*result/ })).toHaveAttribute("href", /\/search\?q=00101/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/c=00105(,|%2C)00101/);
    await expect(main(page).getByRole("button", { name: /^Remove / })).toHaveCount(2);
    expect(await page.evaluate(() => document.activeElement?.closest("main") !== null)).toBe(true);
  });

  test("nothing chosen: the saved courses can be added", async ({ page }) => {
    await saved(page, ["00105", "00101"]);
    await open(page, "/compare");
    await expect(main(page).getByRole("heading", { name: "From your saved courses" })).toBeVisible();
    await expect(main(page).getByRole("link", { name: "See all 2" })).toHaveAttribute("href", "/saved");
    await main(page).getByRole("button", { name: "Add 00101 to the comparison" }).click();
    await expect(page).toHaveURL(/c=00101/);
  });

  test("two presses in a row both count, while the first answer is still on its way", async ({ page }) => {
    await saved(page, ["00105", "00101"]);
    await open(page, "/compare");
    await slowPages(page);
    await main(page).getByRole("button", { name: "Add 00105 to the comparison" }).click();
    await page.waitForTimeout(150);
    await main(page).getByRole("button", { name: "Add 00101 to the comparison" }).click();
    await expect(page).toHaveURL(/c=00105(,|%2C)00101$/);
    await expect(removers(page)).toHaveCount(2);

    await main(page).getByRole("button", { name: "Remove 00105" }).click();
    await page.waitForTimeout(150);
    await main(page).getByRole("button", { name: "Remove 00101" }).click();
    await expect(page).toHaveURL(/\/compare$/);
    await expect(removers(page)).toHaveCount(0);
    expect(await kept(page)).toEqual([]);
  });

  test("Back from the first course leaves Compare", async ({ page }) => {
    await saved(page, ["00105"]);
    await open(page, "/about");
    await open(page, "/compare");
    await main(page).getByRole("button", { name: "Add 00105 to the comparison" }).click();
    await expect(removers(page)).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/about$/);
  });

  test("the kept list follows Back and Forward, not a link that was just opened", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.getItem("filled") ?? (sessionStorage.setItem("filled", "1"), localStorage.setItem("compare", '["00700"]')));
    await open(page, "/compare?c=00105,00101,00450");
    expect(await kept(page)).toEqual(["00700"]);
    await main(page).getByRole("button", { name: "Remove 00101" }).click();
    await expect(removers(page)).toHaveCount(2);
    await page.goBack();
    await expect(removers(page)).toHaveCount(3);
    await expect.poll(() => kept(page)).toEqual(["00105", "00101", "00450"]);
    await page.goForward();
    await expect.poll(() => kept(page)).toEqual(["00105", "00450"]);
  });

  test("the kept list follows a Back that comes as soon as the page has changed", async ({ page }) => {
    await open(page, "/compare?c=00105,00101,00450");
    await page.evaluate(() => {
      const main = document.querySelector("main")!;
      const watch = new MutationObserver(() => {
        if (main.querySelectorAll("[data-remove]").length !== 2) return;
        watch.disconnect();
        history.back();
        for (const until = performance.now() + 150; performance.now() < until; ); // a busy computer: what follows the drawing waits
      });
      watch.observe(main, { childList: true, subtree: true });
    });
    await main(page).getByRole("button", { name: "Remove 00101" }).click();
    await expect.poll(() => kept(page)).toEqual(["00105", "00101", "00450"]);
    await expect(removers(page)).toHaveCount(3);
  });

  test("a place on a comparison that was just opened (# in the address), and Back from there, change no kept list", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("compare", '["00700"]'));
    await open(page, "/compare?c=00105,00101");
    await page.evaluate(() => void (location.hash = "main"));
    await expect(page).toHaveURL(/#main$/);
    expect(await kept(page)).toEqual(["00700"]);
    await page.goBack();
    await expect(page).not.toHaveURL(/#main$/);
    expect(await kept(page)).toEqual(["00700"]);
  });

  test("after \"Skip to content\" one Back puts the course back that was taken out (UX-01)", async ({ page }) => {
    await open(page, "/compare?c=00105,00101,00450");
    await page.getByRole("link", { name: "Skip to content" }).press("Enter");
    await expect(main(page)).toBeFocused();
    await main(page).getByRole("button", { name: "Remove 00101" }).click();
    await expect(removers(page)).toHaveCount(2);
    await page.goBack();
    await expect(removers(page)).toHaveCount(3);
    await expect.poll(() => kept(page)).toEqual(["00105", "00101", "00450"]);
  });

  test("the switch stands as the address says, also after Back", async ({ page }) => {
    await open(page, "/compare?c=00105,00101");
    const differs = main(page).getByRole("switch", { name: "Only show what differs" });
    await differs.click();
    await expect(page).toHaveURL(/differs=1/);
    await main(page).getByRole("button", { name: "Add a course" }).first().click();
    await page.getByRole("combobox", { name: "Course code or name" }).fill("00700");
    await page.getByRole("option", { name: /Seminar Writing/ }).click();
    await expect(removers(page)).toHaveCount(3);
    await differs.click();
    await expect(page).not.toHaveURL(/differs/);
    await page.goBack();
    await expect(page).toHaveURL(/c=00105(,|%2C)00101&differs=1/);
    await expect(differs).toBeChecked();
    await expect(row(page, "Level")).toHaveCount(0);
  });

  test("a line \"In short\" names a course for is not one of the same", async ({ page }) => {
    // Both have a normal workload (3.6 and 3.3), and the sentence says which is lighter.
    await open(page, "/compare?c=00105,00914&differs=1");
    await expect(main(page)).toContainText("00914 has the lightest workload.");
    await expect(row(page, "Workload")).toHaveCount(2);
    await expect(main(page).getByText("The same for all:").filter({ visible: true })).not.toContainText("workload");
  });

  test("codes that are no course do not push out one that is", async ({ page }) => {
    await open(page, "/compare?c=00198,00105,00101,00450,00700");
    await expect(removers(page)).toHaveCount(4);
    await expect(main(page).getByText("No course 00198")).toBeVisible();
    await expect(main(page).getByText("You can compare up to 4 courses")).toHaveCount(0);
    await expect(main(page)).toContainText("In short:");

    await open(page, "/compare?c=00198,00105,00101,00450,00700,00103");
    await expect(main(page).getByText("You can compare up to 4 courses")).toBeVisible();
    await expect(removers(page)).toHaveCount(4);
    await expect(main(page)).toContainText("In short:");
  });

  test("Enter right after typing takes the course when the answer is there, and Esc takes that back", async ({ page }) => {
    await open(page, "/compare?c=00105");
    await page.route("**/compare**", async (route) => {
      if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 800)); // the search's answer
      await route.continue();
    });
    const add = main(page).getByRole("button", { name: "Add a course" }).first();
    const field = page.getByRole("combobox", { name: "Course code or name" });
    await add.click();
    await field.fill("00700");
    await field.press("Enter");
    await field.press("Escape");
    await expect(field).toHaveCount(0);
    await page.waitForTimeout(1200);
    await expect(removers(page)).toHaveCount(1);

    await add.click();
    await field.fill("00101");
    await field.press("Enter");
    await expect(page).toHaveURL(/c=00105(,|%2C)00101$/);
  });

  test("without a connection a press says so and changes nothing", async ({ page, context }) => {
    await open(page, "/compare?c=00105,00101");
    await context.setOffline(true);
    await main(page).getByRole("button", { name: "Remove 00105" }).click();
    await expect(page.getByRole("region", { name: "Messages" })).toContainText("You have no internet connection.");
    await expect(removers(page)).toHaveCount(2);
    await expect(page).toHaveURL(/c=00105(,|%2C)00101$/);
    expect(await kept(page)).toBeNull();
  });

  test("after the message's Undo the focus is back on what had it", async ({ page }) => {
    await page.clock.setSystemTime(new Date("2026-10-01T10:00:00Z"));
    const plan = { title: "My first plan", programme: null, start_term: "2026-autumn", ects_target: 30, items: [] };
    await page.addInitScript((p) => localStorage.setItem("plans", p), JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", cursor: 0, versions: [{ label: "", at: 1, plan }] }] }));
    await open(page, "/compare?c=00105,00101");
    const toPlan = main(page).getByRole("button", { name: "Add to plan: 00105" });
    await toPlan.click();
    await page.getByRole("dialog").getByRole("button", { name: /^Add to Spring 2027/i }).click();
    await expect(page.getByRole("dialog", { name: "Add 00105 to your plan" })).toHaveCount(0);
    await page.getByRole("region", { name: "Messages" }).getByRole("button", { name: "Undo" }).click();
    await expect(main(page).getByRole("button", { name: "Add to plan: 00105" })).toBeFocused();
  });

  test("Danish", async ({ page }) => {
    await open(page, "/da/compare?c=00105,00101");
    await expect(page.getByRole("heading", { level: 1, name: "Sammenlign kurser" })).toBeVisible();
    await expect(main(page)).toContainText("Kort sagt: 00101 har de højeste karakterer. 00105 kører om foråret, 00101 om efteråret.");
    await expect(main(page).getByRole("link", { name: "Algoritmer og datastrukturer 1" })).toHaveAttribute("href", "/da/course/00105");
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("two courses at a time, chosen by their codes, and nothing sideways", async ({ page }) => {
    await open(page, "/compare?c=00105,00101,00450");
    await expect(main(page)).toContainText("Showing 2 of 3.");
    const chips = main(page).getByRole("group", { name: "Courses shown" });
    await expect(chips.getByRole("button", { pressed: true })).toHaveText([/00105/, /00101/]);
    await chips.getByRole("button", { name: "00450" }).click();
    await expect(chips.getByRole("button", { pressed: true })).toHaveText([/00101/, /00450/]);
    await expect(main(page).getByRole("button", { name: "Remove 00105" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });

  test("\"Add a course\" under two courses opens the sheet, and the focus goes to the new course", async ({ page }) => {
    await open(page, "/compare?c=00105,00101");
    await main(page).getByRole("button", { name: "Add a course" }).click();
    const field = page.getByRole("combobox", { name: "Course code or name" });
    await field.fill("00700");
    await page.getByRole("option", { name: /Seminar Writing/ }).click();
    await expect(main(page).getByRole("button", { name: "Remove 00700" })).toBeFocused();
  });

  test("the first course picked in the sheet takes the focus", async ({ page }) => {
    await open(page, "/compare");
    await main(page).getByRole("button", { name: "Add a course" }).first().click();
    await page.getByRole("combobox", { name: "Course code or name" }).fill("00700");
    await page.getByRole("option", { name: /Seminar Writing/ }).click();
    await expect(main(page).getByRole("button", { name: "Remove 00700" })).toBeFocused();
  });

  test("a long wrong word in the address stays inside its message", async ({ page }) => {
    await open(page, `/compare?c=00105,${"x".repeat(60)}`);
    await expect(main(page).getByText(/^No course X{60}/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});

test("the search window that does not load leaves the comparison as it is, and says so", async ({ page }) => {
  await open(page, "/compare?c=00105");
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  await main(page).getByRole("button", { name: "Add a course" }).first().click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Remove 00105" })).toBeVisible();
});
