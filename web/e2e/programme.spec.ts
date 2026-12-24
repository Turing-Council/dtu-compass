import { expect, test } from "@playwright/test";

// MSc programme progress in the planner (PLAN-13, CAT-16), against the mock API's one programme (e2e/fixtures.ts CSE).
// The parts and rules of a plan that has one: plan.spec.ts.
test("a new plan for CSE with the September 2025 intake shows the parts of the degree", async ({ page }) => {
  await page.goto("/plan");
  await page.getByRole("combobox", { name: "MSc programme" }).selectOption({ label: "Computer Science and Engineering" });
  await page.getByRole("combobox", { name: "Intake" }).selectOption({ label: "September 2025" });
  await page.getByRole("button", { name: "Start blank" }).click();
  await expect(page.getByRole("img", { name: /^0 of 120 ECTS planned/ })).toBeVisible();
  await expect(page.getByText(/^MSc in Computer Science and Engineering, start/)).toBeVisible();
  await page.getByRole("button", { name: "See all" }).click();
  const window = page.getByRole("dialog", { name: "Parts of your degree" });
  await expect(window.getByText("Choose 2 of 3")).toBeVisible();
  await expect(window.getByRole("img", { name: "Not met" })).toHaveCount(4);
});
