import { expect, type Page, test } from "@playwright/test";
import { AUTUMN, card, checks, dots, item, openPlans, openYear1, pick, planOf, S, semester, sheet, step, YEAR } from "./plan-page";

// The planner on a 375 × 812 phone (UX-02): one semester at a time, menus and checks as sheets. Desktop: plan.spec.ts.
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

const A = `Autumn ${YEAR}`;
const tab = (page: Page, name: string) => page.getByRole("tab", { name: new RegExp(`${name}`) });
const height = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.height;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("phone: one semester shows; the move goes along with the course, and Undo stands over the tab bar", async ({ page }) => {
  await openYear1(page);
  await expect(semester(page, A)).toBeVisible();
  await expect(semester(page, S)).toBeHidden();
  await dots(page, "00700", A).click();
  const move = sheet(page).getByRole("menuitem", { name: "Move to another semester" });
  expect(await height(move)).toBeGreaterThanOrEqual(44);
  await move.click();
  await pick(page, new RegExp(`^${S}`));
  await expect(sheet(page)).toBeHidden();
  await expect(tab(page, S)).toHaveAttribute("aria-selected", "true");
  await expect(dots(page, "00700", S)).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`term=spring-${YEAR + 1}$`));
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeInViewport();
  const bar = (await page.locator("[data-tab-bar]").boundingBox())!;
  const box = (await undo.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  await undo.click();
  await expect(tab(page, A)).toHaveAttribute("aria-selected", "true");
  await expect(dots(page, "00700", A)).toBeFocused();
});

test("phone: status in the sheet; Escape gives the focus back to the course", async ({ page }) => {
  const last = `${YEAR - 2}-autumn`;
  await openPlans(page, [planOf("Started", [item("00101", last), item("00102", AUTUMN)], { start_term: last })]);
  await tab(page, `Autumn ${YEAR - 2}`).click();
  await step(page, "00101", "Status", `Autumn ${YEAR - 2}`);
  await pick(page, /^Passed/);
  await expect(sheet(page).getByText("Private, unless you share it.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();
  await expect(dots(page, "00101", `Autumn ${YEAR - 2}`)).toBeFocused();
  await expect(card(page, "00101", `Autumn ${YEAR - 2}`)).toContainText("Passed");
});

test("phone: a clash of the semester stands over the page with its ways out; the other checks are lines that open", async ({ page }) => {
  await openYear1(page);
  const problem = page.getByRole("region", { name: "Two courses at the same time", exact: true });
  await expect(problem).toContainText("Mon 8–12");
  // "Find a course" leads from the sheet to a window: closing it goes back to the button under both.
  const other = problem.getByRole("button", { name: "Other fixes" });
  await other.click();
  await sheet(page).getByRole("button", { name: "Find a course that fits instead" }).click();
  const add = page.getByRole("dialog", { name: /^Add to / });
  await expect(add).toBeVisible();
  await expect(sheet(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(other).toBeFocused();

  await problem.getByRole("button", { name: "Other fixes" }).click();
  await sheet(page).getByRole("button", { name: new RegExp(`^Move 00700 to spring ${YEAR + 1}`) }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(problem).toHaveCount(0);

  const line = checks(page).getByRole("listitem").getByRole("button").first();
  expect(await height(line)).toBeGreaterThanOrEqual(44);
  await line.click();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();
  await expect(line).toBeFocused();
});

test("phone: the timetable is a list per day, says the clash in words, and Back leaves it (UX-02)", async ({ page }) => {
  await openYear1(page);
  await semester(page, A).getByRole("button", { name: "Open timetable" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Timetable" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  const monday = page.getByRole("region", { name: "Monday" });
  await expect(monday).toContainText("00101");
  await expect(monday).toContainText("00700");
  await expect(monday.getByRole("img", { name: "Problem" }).first()).toBeVisible(); // not by colour alone
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(semester(page, A)).toBeVisible();
});

test("phone: many semesters stay in one row that scrolls by itself; the page never does", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openPlans(page, [planOf("Long", [0, 1, 2, 3, 4].map((n) => item("00102", `${YEAR + n}-autumn`)))]);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const last = tab(page, `Autumn ${YEAR + 4}`);
  await last.click();
  await expect(last).toBeInViewport();
  await expect(semester(page, `Autumn ${YEAR + 4}`)).toBeVisible();
});
