import { deflateSync } from "node:zlib";
import { expect, type Locator, type Page } from "@playwright/test";

/** The autumn that comes next year: every plan of these tests lies in the future, whatever the date is. */
export const YEAR = new Date().getFullYear() + 1;
export const AUTUMN = `${YEAR}-autumn`;
export const SPRING = `${YEAR + 1}-spring`;

type Item = { code: string; start_term: string; status?: string; grade?: number };
export const item = (code: string, start_term = AUTUMN, rest: Partial<Item> = {}): Item => ({ code, start_term, ...rest });
export const planOf = (title: string, items: Item[], rest: object = {}) => ({ programme: null as string | null, title, start_term: AUTUMN, ects_target: 30, items: items.map((i, n) => ({ item_id: `i${n + 1}`, status: "planned", ...i })), ...rest });
export type TestPlan = ReturnType<typeof planOf>;

/** A plan link as the server makes it. */
export const linkOf = (plan: object) => `/plan/import#v1.${deflateSync(JSON.stringify(plan)).toString("base64url")}`;

/** Puts plans in this browser once (a reload keeps what the page changed) and opens the first. */
export async function openPlans(page: Page, plans: TestPlan[], prefix = "") {
  const store = { v: 1, active: "p0", plans: plans.map((plan, n) => ({ id: `p${n}`, versions: [{ plan, label: "seed", at: 1 }], cursor: 0 })) };
  await page.addInitScript((value) => {
    if (!localStorage.getItem("plans")) localStorage.setItem("plans", value);
  }, JSON.stringify(store));
  await page.goto(`${prefix}/plan`);
  await expect(nameOf(page, plans[0].title)).toBeVisible();
}

/**
 * What has just opened has come to rest. On something that still moves Playwright scrolls the page to try again, a floating
 * box goes along with the page, and the press can miss.
 */
export const still = (part: Locator) =>
  part.evaluate(async (el) => {
    const moving = (el.closest("[data-base-ui-portal]") ?? el).getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations !== Infinity);
    await Promise.allSettled(moving.map((a) => a.finished));
  });

/** The plan's name, which opens the menu of the plans. */
export const nameOf = (page: Page, title: string) => page.getByRole("heading", { level: 1 }).getByRole("button", { name: title, exact: true });

/** The planner in a second tab, once the open plan (`title`) is on it. Before that it has not read what this browser keeps. */
export async function secondTab(page: Page, title: string) {
  const other = await page.context().newPage();
  await other.goto("/plan");
  await expect(nameOf(other, title)).toBeVisible();
  return other;
}

/** What this browser keeps: the current state of each plan. */
export const kept = (page: Page) =>
  page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("plans") ?? '{"plans":[]}');
    return store.plans.map((p: { versions: { plan: unknown }[]; cursor: number }) => p.versions[p.cursor].plan) as TestPlan[];
  });

/** The first visit's "Create a plan", for a study without rules: two semesters from the coming one. */
export async function createPlan(page: Page) {
  await page.getByRole("button", { name: "Create a plan" }).click();
  const form = page.getByRole("dialog", { name: "New plan" });
  await form.getByRole("combobox", { name: "What do you study?" }).click();
  await page.getByRole("option", { name: /^Another programme or exchange/ }).click();
  await form.getByRole("button", { name: "Create plan" }).click();
  await expect(form).toBeHidden();
}
