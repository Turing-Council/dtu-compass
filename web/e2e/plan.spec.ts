import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const DOWN = `http://localhost:${PORTS.downWeb}`;
const checks = (page: Page) => page.getByRole("complementary", { name: "Checks" });

async function fromTemplate(page: Page) {
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "Start a plan" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Programme" })).toHaveValue("bsc-example-2026"); // list_templates answered
  await page.getByRole("button", { name: "Preview" }).first().click();
  await expect(page.getByRole("heading", { name: "Example BSc, first year" })).toBeVisible();
  await page.getByRole("button", { name: "Add as new plan" }).click();
  await expect(page.getByText("Saved in this browser only.")).toBeVisible(); // PLAN-01
}

test.describe("planner", () => {
  test("template → fix the clash → export a link → import it in a fresh browser", async ({ page, browser }) => {
    await fromTemplate(page);
    await expect(page.getByRole("textbox", { name: "Plan name" })).toHaveValue("Example BSc, first year");
    // The suggested elective is dashed and says so; the 26-week course shows in autumn and spring (ADR-003).
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).toContainText("Suggested");
    await expect(page.getByRole("button", { name: /^Edit 00120/ })).toHaveCount(2);
    await expect(page.getByText(/continues in Spring/)).toBeVisible();

    await expect(checks(page).getByText("00700 clashes with 00101 in the weekly timetable.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).toContainText("Clash");
    await checks(page).getByRole("button", { name: /^Apply fix: move 00700 to Spring/ }).click();
    await expect(checks(page).getByText(/clashes with/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).not.toContainText("Clash");
    await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

    await page.getByRole("button", { name: "Copy link" }).click();
    const link = await page.getByRole("textbox", { name: "Plan link" }).inputValue();
    expect(link).toMatch(/\/plan\/import#v1\.[\w-]+$/);

    // ACC-01: a fresh browser previews the plan and adds it; nothing is overwritten.
    const other = await browser.newContext();
    const fresh = await other.newPage();
    await fresh.goto(link);
    await expect(fresh.getByText("This plan came from a link or file.")).toBeVisible();
    await expect(fresh.getByRole("heading", { name: "Example BSc, first year" })).toBeVisible();
    await expect(fresh.getByText("6 courses over")).toBeVisible();
    await fresh.getByRole("button", { name: "Add as new plan" }).click();
    await expect(fresh).toHaveURL(/\/plan$/);
    await expect(fresh.getByRole("textbox", { name: "Plan name" })).toHaveValue("Example BSc, first year");
    await expect(fresh.getByRole("button", { name: /^Edit 00700/ })).not.toContainText("Clash");
    await other.close();
  });

  test("undo, redo and restore a version; kept on reload", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("textbox", { name: "Plan name" }).fill("Undo test");
    await page.getByRole("button", { name: "Start blank" }).click();
    const firstTerm = page.locator("[data-term]").first();
    await firstTerm.getByRole("button", { name: /^Add a course to/ }).click();
    await firstTerm.getByRole("combobox").fill("algo");
    await page.getByRole("option", { name: /00105/ }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();

    // Status and private grade, then restore version 1 from the history (a new version: nothing is lost).
    await page.getByRole("button", { name: /^Edit 00105/ }).click();
    await page.getByRole("combobox", { name: "Status" }).selectOption("passed");
    await page.getByRole("combobox", { name: "Grade (private)" }).selectOption("12");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toContainText("Passed · 12");
    await page.reload();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toContainText("Passed · 12");
    await page.getByText("History").click();
    await page.getByRole("button", { name: "Restore" }).last().click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
  });

  test("Move to… moves a course without dragging; Fill this term suggests courses", async ({ page }) => {
    await fromTemplate(page);
    await page.getByRole("button", { name: /^Edit 00102/ }).click();
    const move = page.getByRole("combobox", { name: "Move to…" });
    const spring = await move.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).find((v) => v.endsWith("-spring")));
    await move.selectOption(spring!);
    await expect(page.locator("[data-term$=spring]").first().getByRole("button", { name: /^Edit 00102/ })).toBeVisible();
    await page.locator("[data-term$=autumn]").first().getByRole("button", { name: "Fill this term" }).click();
    await expect(page.getByText(/^Suggestions for Autumn/)).toBeVisible();
    await page.locator("[data-term$=autumn]").first().getByRole("button", { name: /^Add 009/ }).first().click();
    await expect(page.getByRole("button", { name: /^Edit 009/ }).first()).toBeVisible();
  });

  test("phones get a per-day list instead of the week grid, with clashes in words (UX-02)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await fromTemplate(page);
    await page.getByRole("button", { name: "Week" }).first().click();
    await expect(page.getByRole("table")).toBeHidden();
    await expect(page.getByText(/8–12 · 00101, 00700 · Clash/).last()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("import from a studieplan paste adds a new plan after a preview", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("textbox", { name: "Plan link, plan JSON or studieplan text" }).fill("00101 Introduction to Programming\n00102 Discrete Mathematics");
    await page.getByRole("button", { name: "Preview" }).last().click();
    await expect(page.getByText("2 courses over 1 terms")).toBeVisible();
    await page.getByRole("button", { name: "Add as new plan" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00101/ })).toBeVisible();
  });

  test("a corrupt store is backed up, never lost; a bad import link says so", async ({ page }) => {
    await page.goto("/plan");
    await page.evaluate(() => localStorage.setItem("plans", "{oops"));
    await page.reload();
    await expect(page.getByText("We couldn't read the plans saved in this browser.")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("plans-unreadable"))).toBe("{oops");
    await page.goto("/plan/import#v1.garbage!");
    await expect(page.getByText("This link has no plan in it.")).toBeVisible();
  });

  test("API down: the plan stays editable and the checks say they are paused", async ({ page }) => {
    await page.goto(`${DOWN}/plan`);
    await expect(page.getByText("Checks paused").first()).toBeVisible(); // template list unavailable
    await page.getByRole("button", { name: "Start blank" }).click();
    await expect(checks(page).getByText(/^Checks paused: the server can't be reached/)).toBeVisible();
    await page.getByRole("button", { name: "Add a semester" }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled(); // view changes aren't plan versions
  });

  test("course page: Add to plan, then ✓ on chips, all in the browser", async ({ page, request }) => {
    const html = await (await request.get("/course/00110")).text();
    expect(html).not.toContain("[data-plan-chip="); // the cached page never carries plan state (§4.6): no ✓ rules
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "+ Add to plan" }).click();
    await expect(page.getByRole("combobox", { name: "Plan" })).toHaveValue("new");
    await expect(page.getByRole("combobox", { name: "Term" })).toHaveValue(/spring$/); // next term it's offered in
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Added to My plan.")).toBeVisible();
    await page.goto("/course/00110");
    const chip = page.locator('[data-plan-chip="00105"]').first();
    await expect.poll(() => chip.evaluate((el) => getComputedStyle(el, "::after").content)).toBe('"✓ in your plan"');
    await page.goto("/plan");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
  });

  test("Danish planner", async ({ page }) => {
    await page.goto("/da/plan");
    await expect(page.getByRole("heading", { level: 1, name: "Studieplanlægger" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start en plan" })).toBeVisible();
  });
});
