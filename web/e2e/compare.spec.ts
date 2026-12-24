// PLAN-11: /compare holds up to four courses in its address. Against e2e/mock-api.ts.
import { expect, type Page, test } from "@playwright/test";

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: "networkidle" });
};
const main = (page: Page) => page.getByRole("main");
/** The cells of one line of the comparison, without its name. */
const row = (page: Page, label: string) => main(page).getByRole("row").filter({ has: page.getByRole("rowheader", { name: label }) }).getByRole("cell");
const saved = (page: Page, codes: string[]) => page.addInitScript((c) => localStorage.setItem("saved", c), JSON.stringify(codes));

test.describe("computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("four courses side by side, with the server's sentence", async ({ page }) => {
    await open(page, "/compare?c=00105,00101,00450,00700");
    await expect(page.getByRole("heading", { level: 1, name: "Compare courses" })).toBeVisible();
    await expect(main(page)).toContainText("In short: 00105 has the highest grades. The workload is about the same.");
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

  test("a course goes into the plan from its column", async ({ page }) => {
    await open(page, "/compare?c=00105,00101");
    await main(page).getByRole("button", { name: "Add to plan: 00105" }).click();
    const dialog = page.getByRole("dialog", { name: "Add 00105 to your plan" });
    await dialog.getByRole("button", { name: /20\d\d/ }).first().click();
    await expect(dialog).toHaveCount(0);
    await expect(main(page).getByRole("link", { name: "In your plan: 00105" })).toHaveAttribute("href", "/plan");
    expect(await page.evaluate(() => localStorage.getItem("plans"))).toContain("00105");
  });

  test("Danish", async ({ page }) => {
    await open(page, "/da/compare?c=00105,00101");
    await expect(page.getByRole("heading", { level: 1, name: "Sammenlign kurser" })).toBeVisible();
    await expect(main(page)).toContainText("Kort sagt: 00105 har de højeste karakterer.");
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
});

test("the search window that does not load leaves the comparison as it is, and says so", async ({ page }) => {
  await open(page, "/compare?c=00105");
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  await main(page).getByRole("button", { name: "Add a course" }).first().click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Remove 00105" })).toBeVisible();
});
