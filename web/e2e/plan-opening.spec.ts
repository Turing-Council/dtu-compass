import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { linkOf, nameOf } from "./plan-helpers";
import { A, checked, checks, dots, item, openPlans, openYear1, pick, planOf, semester, step, YEAR1 } from "./plan-page";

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
/** The browser's own layout shift from the first frame on: the sum, and whether the footer was seen to move. */
const watchShift = (page: Page) =>
  page.addInitScript(() => {
    const shift = { sum: 0, footer: false };
    Object.assign(window, { shift });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; sources: { node: Node | null }[] })[]) {
        shift.sum += e.value;
        shift.footer ||= e.sources.some((x) => x.node?.nodeName === "FOOTER");
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
const shifted = (page: Page) => page.evaluate(() => (window as unknown as { shift: { sum: number; footer: boolean } }).shift);
const footer = (page: Page) => page.getByRole("contentinfo");

const isCheck = (body: string | null) => !!body?.includes('"ects_target"');
/** From now on the check answers late, or never. */
const delay = (page: Page, wait: Promise<unknown>) =>
  page.route("**/plan", async (route) => {
    if (isCheck(route.request().postData())) await wait;
    await route.fallback();
  });
const noAnswer = (page: Page) => page.route("**/plan*", (r) => (isCheck(r.request().postData()) ? r.abort() : r.fallback()));
/** Makes the kept answers of 24 December 2020. */
const checkedLongAgo = (page: Page) =>
  page.evaluate((at) => {
    const kept = JSON.parse(localStorage.getItem("plan-checks")!);
    for (const id in kept.of) kept.of[id].at = at;
    localStorage.setItem("plan-checks", JSON.stringify(kept));
  }, Date.UTC(2020, 11, 24, 12));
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

    test("no answer: what was found last time stays, and says from when it is (PLAN-05)", async ({ page }) => {
      await openYear1(page);
      await checked(page);
      const found = await findings(page).count();
      await checkedLongAgo(page);
      await noAnswer(page);
      await page.reload();
      await expect(checks(page).getByText("We can’t check your plan right now")).toBeVisible();
      await expect(findings(page)).toHaveCount(found);
      await expect(checks(page).getByText(/These findings are from the last check, 24 December 2020\.$/)).toBeVisible();
      await expect(checks(page).getByRole("status")).toContainText("From the last check, 24 December 2020");
      // By itself on the page, and beside the timetable: there the clash says it too.
      const label = page.locator("[data-check]").getByText("From the last check, 24 December 2020");
      await expect(label).toHaveCount(name === "phone" ? 1 : 0);
      await page.goto("/plan?view=timetable");
      await expect(label).toBeVisible();
      await expect(checks(page)).toHaveCount(0);
      // An answer takes the words away.
      await page.unrouteAll();
      await page.goto("/plan");
      await checked(page);
      await expect(page.getByText(/last check/)).toHaveCount(0);
    });

    test("no answer after a change: the findings say from when they are, and that the plan is another one now", async ({ page }) => {
      await openYear1(page);
      await checked(page);
      await noAnswer(page);
      await step(page, "00102", "Remove from plan");
      await expect(checks(page).getByText(/from the last check, today \d\d:\d\d\. The plan has changed since\.$/)).toBeVisible();
    });

    test("no answer for a plan without problems: it says that the last check found none", async ({ page }) => {
      await openPlans(page, [planOf("Good", [item("00101")], { ects_target: 5 })]);
      await expect(checks(page).getByText("No problems found")).toBeVisible();
      await checkedLongAgo(page);
      await noAnswer(page);
      await page.reload();
      await expect(checks(page).getByText(/The last check, 24 December 2020, found no problems\.$/)).toBeVisible();
      await expect(checks(page).getByText("No problems found")).toHaveCount(0);
    });

    test("Try again: its row stays while the server is asked, and when it goes the focus is on the title of the checks (UX-01)", async ({ page }) => {
      await openYear1(page);
      await checked(page);
      await noAnswer(page);
      await page.reload();
      const sorry = checks(page).getByRole("listitem").filter({ hasText: "We can’t check your plan right now" });
      const button = sorry.getByRole("button");
      await button.focus();
      const { height } = (await sorry.boundingBox())!;
      // Asked again, by the button and by itself with the connection, and again no answer.
      for (const ask of [() => page.keyboard.press("Enter"), () => page.evaluate(() => dispatchEvent(new Event("online")))]) {
        await page.unrouteAll();
        let give!: () => void;
        const held = new Promise<void>((resolve) => (give = resolve));
        await page.route("**/plan*", async (r) => (isCheck(r.request().postData()) ? held.then(() => r.abort()) : r.fallback()));
        await ask();
        await expect(button).toHaveText("Checking…");
        await expect(button).toBeFocused();
        await expect(sorry).toContainText("These findings are from the last check, today");
        expect((await sorry.boundingBox())!.height).toBe(height);
        give();
        await expect(button).toHaveText("Try again");
        await expect(button).toBeFocused();
      }
      // And now with one, while the title is above what is on the screen.
      await page.unrouteAll();
      await page.setViewportSize({ width: page.viewportSize()!.width, height: 450 });
      await button.evaluate((el) => el.scrollIntoView({ block: "start" }));
      const title = page.getByRole("heading", { name: "Plan checks" });
      await expect(title).not.toBeInViewport();
      await page.keyboard.press("Enter");
      await expect(sorry).toHaveCount(0);
      await expect(title).toBeFocused();
      await expect(title).toBeInViewport({ ratio: 1 });
    });

    test("Undo while the plan can't be checked: the focus goes to the course, not to the title of the checks (PLAN-10)", async ({ page }) => {
      await openYear1(page);
      await checked(page);
      await noAnswer(page);
      await step(page, "00102", "Remove from plan");
      const button = checks(page).getByRole("button", { name: "Try again" });
      await expect(button).toBeVisible();
      await button.focus();
      await page.keyboard.press("ControlOrMeta+z");
      await expect(dots(page, "00102", A)).toBeFocused();
      await expect(button).toBeVisible(); // asked again, and again no answer
      await expect(dots(page, "00102", A)).toBeFocused();
    });

    test("no answer the first time: the plan is there, and says that it is not checked", async ({ page }) => {
      await noAnswer(page);
      await openYear1(page);
      await expect(semester(page, A)).toBeVisible();
      await expect(checks(page).getByText("We can’t check your plan right now")).toBeVisible();
      await expect(checks(page).getByRole("status")).toHaveText("Not checked");
      await expect(findings(page)).toHaveCount(0);
    });

    test("the first opening waits a moment for the answer, and draws the plan without it", async ({ page }) => {
      await watch(page);
      await delay(page, new Promise(() => {}));
      await openPlans(page, [YEAR1]); // not openYear1, which waits for the answer
      await expect(semester(page, A)).toBeVisible();
      await expect(checks(page).getByRole("status")).toHaveText("Checking your plan…");
      const { head, tops } = await seen(page);
      expect(tops[0].at - head).toBeGreaterThan(400);
    });

    // The loading shapes are shorter than most plans and longer than the import form: the footer shows when the page stands.
    const PAGES: [string, (page: Page) => Promise<unknown>][] = [
      ["a saved plan", (page) => openYear1(page).then(() => checked(page)).then(() => page.reload()).then(() => checked(page))],
      ["a plan without courses", (page) => openPlans(page, [planOf("Empty", [])])],
      ["the first visit", (page) => page.goto("/plan").then(() => expect(page.getByRole("button", { name: "Create a plan" })).toBeVisible())],
      ["the import form", (page) => page.goto("/plan/import").then(() => expect(page.getByRole("textbox")).toBeVisible())],
      ["a plan link", (page) => page.goto(linkOf(YEAR1)).then(() => expect(semester(page, A)).toBeVisible())],
    ];
    for (const [what, open] of PAGES)
      test(`the footer does not move when the planner takes the place of its loading shapes: ${what}`, async ({ page }) => {
        await watchShift(page);
        await open(page);
        await page.waitForLoadState("networkidle");
        await expect(footer(page)).toBeVisible();
        const { sum, footer: moved } = await shifted(page);
        expect(moved).toBe(false);
        expect(sum).toBeLessThan(0.1);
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

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("the planner says what it needs, and the footer is there: nothing takes the place of the loading shapes", async ({ page }) => {
    for (const url of ["/plan", "/plan/import"]) {
      await page.goto(url);
      await expect(page.getByText(/JavaScript/).first()).toBeVisible();
      await expect(page.getByText(/JavaScript/).first()).toContainText("If you sign in, the plans in your account are stored on our server."); // as the privacy page says (PRIV-03)
      await expect(footer(page)).toBeVisible();
    }
  });
});
