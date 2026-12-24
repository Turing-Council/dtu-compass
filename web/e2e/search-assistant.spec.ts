import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// A signed-in student (the mock's assistant student) can ask the assistant on /search. Its panel is outside the search
// form, so Enter in it never searches.
test("the assistant opens over the results and stays outside the search form", async ({ page }) => {
  await page.context().addCookies([{ name: "dtuca_session", value: "assistant", url: `http://localhost:${PORTS.web}` }]);
  await page.goto("/search?q=algorithms");
  await page.getByRole("button", { name: "Ask the assistant" }).click();
  await expect(page.getByRole("region", { name: "DTU Compass assistant" })).toBeVisible();
  await expect(page).toHaveURL(/\/search\?q=algorithms/);
  expect(await page.locator("form[role=search] #assistant-panel").count()).toBe(0);
});
