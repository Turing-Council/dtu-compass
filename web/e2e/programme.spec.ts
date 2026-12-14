import { expect, test } from "@playwright/test";

// MSc programme progress in the planner (PLAN-13, CAT-16), against the mock API's one programme (e2e/fixtures.ts CSE).
test.describe("programme progress", () => {
  test("pick CSE with the September 2025 intake, add two foundation courses: the foundation block reads 10 / 10", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("combobox", { name: "MSc programme" }).selectOption({ label: "Computer Science and Engineering" });
    await page.getByRole("combobox", { name: "Intake" }).selectOption({ label: "September 2025" });
    await page.getByRole("button", { name: "Start blank" }).click();

    const card = page.getByRole("region", { name: /^Programme progress/ });
    await expect(card).toContainText("0 / 120 ECTS");
    // On a desktop the requirements are open: mandatory and "choose" groups read at a glance.
    await expect(card.getByText("Choose 2 of 3", { exact: true })).toBeVisible();
    await expect(card.getByText("Mandatory", { exact: true })).toBeVisible(); // the one-course group; the foundation ones say "Mandatory: one of"
    await expect(card).toContainText("0 of 4 requirements met");
    await card.getByRole("button", { name: /^Add 12100 Quantitative Sustainability Assessment/ }).click();
    await card.getByRole("button", { name: /^Add 38400 Innovation in Engineering/ }).click();

    await expect(card.getByRole("heading", { level: 3, name: /^Polytechnical foundation\s+10 \/ 10 ECTS$/ })).toBeVisible();
    await expect(card).toContainText("10 / 120 ECTS");
    await expect(card).toContainText("2 of 4 requirements met");
    await expect(card.locator("li[tabindex]").filter({ hasText: "38400" })).toBeFocused(); // "+ Plan" turned into text: focus stays on the chip
    await expect(card.getByText("in plan", { exact: true })).toHaveCount(2);
    // The board's cards carry the category as a mono tag.
    await expect(page.locator("li[data-card]").filter({ hasText: "12100" }).getByText("POLY", { exact: true })).toBeVisible();
    await expect(page.locator("li[data-card]").filter({ hasText: "38400" }).getByText("POLY", { exact: true })).toBeVisible();
  });

  test("the plan options set the programme and the intake of a plan that has none", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("button", { name: "Start blank" }).click();
    const options = page.locator("[id$='-options']");
    await options.getByRole("combobox", { name: "MSc programme" }).selectOption({ label: "Computer Science and Engineering" });
    await options.getByRole("combobox", { name: "Intake" }).selectOption({ label: "February 2026" });
    await expect(page.getByRole("region", { name: /^Programme progress/ })).toContainText("Computer Science and Engineering");
  });

  test("an intake the rules don't cover says so in one line", async ({ page }) => {
    const plan = { title: "Early", programme: "msc-computer-science-and-engineering", start_term: "2023-autumn", ects_target: 30, items: [] };
    const store = { v: 1, active: "p1", plans: [{ id: "p1", versions: [{ plan, label: "seed", at: 1 }], cursor: 0 }] };
    await page.addInitScript((value) => localStorage.setItem("plans", value), JSON.stringify(store));
    await page.goto("/plan");
    await expect(page.getByText("Rules aren't covered for this programme intake yet", { exact: false })).toBeVisible();
    await expect(page.getByRole("region", { name: /^Programme progress/ })).toHaveCount(0);
  });
});
