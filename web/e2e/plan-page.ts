import { expect, type Page } from "@playwright/test";
import { AUTUMN, item, openPlans, planOf, SPRING, still, YEAR } from "./plan-helpers";

/** A plan with one clash (00101 and 00700, Mon 8-12), a course over two semesters (00120) and a three-week course (00999). */
export const YEAR1 = planOf("First year", [item("00101"), item("00102"), item("00700"), item("00120"), item("00999", `${YEAR + 1}-jan`), item("00110", SPRING)]);
export async function openYear1(page: Page, prefix = "") {
  await openPlans(page, [YEAR1], prefix);
  await answered(page);
}
/** The first check has answered: its answer moves the semesters down the page. In both languages. */
export const answered = (page: Page) => expect(page.locator("[aria-labelledby=checks-title] [role=status]")).not.toHaveText(/^(Checking|Tjekker) /);

/** The names of the two semesters of these plans. */
export const [A, S] = [`Autumn ${YEAR}`, `Spring ${YEAR + 1}`];
export const semester = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
export const dots = (page: Page, code: string, name?: string) => (name ? semester(page, name) : page).getByRole("button", { name: `${code}: move, status and more` });
export const card = (page: Page, code: string, name: string) => semester(page, name).getByRole("listitem").filter({ has: page.getByRole("button", { name: `${code}: move, status and more` }) });
export const checks = (page: Page) => page.getByRole("region", { name: "Plan checks" });
/** The message at the bottom after a change ("Undo"): its region is announced. */
export const message = (page: Page) => page.getByRole("region", { name: "Messages" });
/** A menu or a window on a phone; the message at the bottom has the role dialog too. */
export const sheet = (page: Page) => page.locator("[data-kind=sheet]");
export const said = (page: Page) => page.locator("main p.sr-only[aria-live=polite]");

/** Opens the menu of a course and goes to one of its steps. */
export async function step(page: Page, code: string, name: string, inSemester?: string) {
  await dots(page, code, inSemester).click();
  await pick(page, name);
}
/** Presses a row of the open menu; rows to choose from and rows that do something have other roles. */
export async function pick(page: Page, name: string | RegExp) {
  const row = page.getByRole("menuitem", { name }).or(page.getByRole("menuitemradio", { name })).first();
  await expect(row).toBeVisible();
  await still(row);
  await row.click();
}
/** The colours and the check have settled: the page says how many problems there are. */
export const checked = (page: Page) => expect(checks(page).getByRole("status")).toContainText(/problem|warning|tip/);
export { AUTUMN, item, openPlans, planOf, SPRING, still, YEAR };
