import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// The "Ask about these results" link on /search opens the assistant launcher's panel for a signed-in student (the mock's assistant
// student). The card finds the launcher by its `aria-controls="assistant-panel"` button (components/ask-assistant.tsx).
test("the Ask about these results link opens the assistant panel", async ({ page }) => {
  await page.context().addCookies([{ name: "dtuca_session", value: "assistant", url: `http://localhost:${PORTS.web}` }]);
  await page.goto("/search?q=algorithms");
  await expect(page.getByRole("button", { name: "Ask the assistant" })).toBeVisible(); // the launcher has mounted
  await page.getByRole("link", { name: "Ask about these results" }).click();
  await expect(page).toHaveURL(/\/search\?q=algorithms/); // no navigation
  await expect(page.getByRole("region", { name: "DTU Compass assistant" })).toBeVisible();
  expect(await page.locator("#search-form #assistant-panel").count()).toBe(0); // the panel is outside the search form
});
