import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { nameOf } from "./plan-helpers";
import { A, checked, checks, openPlans, openYear1, pick, planOf, semester, YEAR1 } from "./plan-page";

// What moves when a plan opens (PLAN-05): the findings stand over the semesters, so an answer that comes late pushes them down.
const MSC = planOf("Master", YEAR1.items, { programme: "msc-computer-science-and-engineering" });
const SIZES = [
  { name: "computer", viewport: { width: 1280, height: 900 } },
  { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

type Seen = { head: number; tops: { top: number; at: number }[] };
/** Notes in every frame where the title of the first semester stands in the page, from the moment it is drawn. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const seen: Seen = { head: 0, tops: [] };
    Object.assign(window, { seen });
    const look = () => {
      if (!seen.head && document.querySelector("h1 button")) seen.head = performance.now();
      const title = [...document.querySelectorAll('[id^="semester-"]')].find((x) => x.checkVisibility());
      const top = title && Math.round(title.getBoundingClientRect().top + scrollY);
      if (top !== undefined && seen.tops.at(-1)?.top !== top) seen.tops.push({ top, at: performance.now() });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);
const tops = async (page: Page) => (await seen(page)).tops.map((x) => x.top);
const isCheck = (body: string | null) => !!body?.includes('"ects_target"');
/** From now on the check answers late, or never. */
const delay = (page: Page, wait: Promise<unknown>) =>
  page.route("**/plan", async (route) => {
    if (isCheck(route.request().postData())) await wait;
    await route.fallback();
  });
const keptChecks = (page: Page) => page.evaluate(() => localStorage.getItem("plan-checks"));
const findings = (page: Page) => page.locator("[data-check]");

for (const { name, ...use } of SIZES)
  test.describe(name, () => {
    test.use(use);

    for (const plan of [YEAR1, MSC])
      test(`a plan that opens again stays where it was first drawn: ${plan.title}`, async ({ page }) => {
        await watch(page);
        await openPlans(page, [plan]);
        await checked(page);
        const answer = page.waitForResponse((r) => isCheck(r.request().postData()));
        await page.reload();
        await answer;
        await page.waitForLoadState("networkidle");
        await checked(page);
        expect(await tops(page)).toHaveLength(1);
      });

    test("a slow answer: the plan stands with what was found last time, and does not move when the answer comes", async ({ page }) => {
      await watch(page);
      await openYear1(page);
      await checked(page);
      const found = await findings(page).count();
      expect(found).toBeGreaterThan(0);
      let answer!: () => void;
      await delay(page, new Promise<void>((resolve) => (answer = resolve)));
      await page.reload();
      await expect(semester(page, A)).toBeVisible();
      await expect(findings(page)).toHaveCount(found);
      const answered = page.waitForResponse((r) => isCheck(r.request().postData()));
      answer();
      await answered;
      await page.waitForLoadState("networkidle");
      await expect(findings(page)).toHaveCount(found);
      expect(await tops(page)).toHaveLength(1);
    });

    test("no answer: the plan is there, and says that it is not checked", async ({ page }) => {
      await openYear1(page);
      await checked(page);
      await page.route("**/plan", (r) => (isCheck(r.request().postData()) ? r.abort() : r.fallback()));
      await page.reload();
      await expect(semester(page, A)).toBeVisible();
      await expect(checks(page).getByText("We can’t check your plan right now")).toBeVisible();
      await expect(checks(page).getByRole("status")).toHaveText("Not checked");
      await expect(findings(page)).toHaveCount(0);
      await expect(semester(page, A)).toBeVisible();
    });

    test("the first opening waits a moment for the answer, and draws the plan without it", async ({ page }) => {
      await watch(page);
      await delay(page, new Promise(() => {}));
      await openYear1(page);
      await expect(semester(page, A)).toBeVisible();
      await expect(checks(page).getByRole("status")).toHaveText("Checking your plan…");
      const { head, tops } = await seen(page);
      expect(tops[0].at - head).toBeGreaterThan(400);
    });
  });

test("the kept answer goes with its plan (PLAN-01)", async ({ page }) => {
  await openPlans(page, [YEAR1, MSC]);
  await checked(page);
  await nameOf(page, "First year").click();
  await pick(page, "Master");
  await expect(nameOf(page, "Master")).toBeVisible();
  await expect.poll(async () => Object.keys(JSON.parse((await keptChecks(page)) ?? "{}").of ?? {})).toEqual(["p0", "p1"]);
  for (const [title, left] of [["Master", ["p0"]], ["First year", null]] as const) {
    await nameOf(page, title).click();
    await pick(page, "Delete this plan");
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete plan" }).click();
    await expect(nameOf(page, title)).toHaveCount(0);
    const kept = await keptChecks(page);
    expect(kept && Object.keys(JSON.parse(kept).of)).toEqual(left);
  }
});

test("nothing that was found in an account plan is kept in the browser", async ({ page }) => {
  await page.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
  const answered = page.waitForResponse((r) => isCheck(r.request().postData()));
  await page.goto("/plan");
  await answered;
  await expect(checks(page).getByRole("status")).not.toHaveText("Checking your plan…");
  expect(await keptChecks(page)).toBeNull();
});
