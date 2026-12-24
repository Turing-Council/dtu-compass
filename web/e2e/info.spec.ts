// The text pages (ADM-01), Connect your AI (AGT-12) and the page for a wrong address (UX-02).
import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const top = (page: Page, id: string) => page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);

test("On this page on a computer: real links, the part you read is marked, also by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/privacy");
  const list = page.getByRole("navigation", { name: "On this page" });
  await expect(list.getByRole("link", { name: "In this browser" })).toHaveAttribute("aria-current", "location");
  const link = list.getByRole("link", { name: "Error reports" });
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#errors$/);
  await expect(link).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("heading", { name: "Error reports" })).toBeFocused(); // the next Tab goes on from there
  await expect(list.locator("[aria-current]")).toHaveCount(1);
  expect(await top(page, "errors")).toBeGreaterThanOrEqual(0); // not under the header
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(list.getByRole("link", { name: "Questions", exact: true })).toHaveAttribute("aria-current", "location");
});

test("On this page on a phone: a field opens the parts in a sheet, a choice goes there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/methodology");
  const field = page.getByRole("button", { name: "On this page" });
  const sheet = page.getByRole("dialog", { name: "On this page" });
  await expect(async () => {
    if (!(await sheet.isVisible())) await field.click({ timeout: 1000 });
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(field).toBeFocused();
  await field.click();
  await sheet.getByRole("link", { name: "Best value" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/#best-value$/);
  await expect(page.getByRole("heading", { name: "Best value" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Best value" })).toBeFocused();
});

for (const [device, size] of [["computer", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const)
  for (const { lang, prefix, title, part } of [
    { lang: "English", prefix: "", title: "On this page", part: "Best value" },
    { lang: "Danish", prefix: "/da", title: "På denne side", part: "Bedste værdi" },
  ])
    test(`On this page: Back from the next page shows this one again, at that part, and Back once more its top (${device}, ${lang})`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto(`${prefix}/methodology`, { waitUntil: "networkidle" });
      const h1 = page.getByRole("heading", { level: 1 });
      const words = await h1.innerText();
      if (device === "phone") await page.getByRole("button", { name: title }).click();
      await page.getByRole(device === "phone" ? "dialog" : "navigation", { name: title }).getByRole("link", { name: part }).click();
      await expect(page).toHaveURL(/#best-value$/);
      const heading = page.getByRole("heading", { name: part });
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      await page.getByRole("banner").getByRole("link", { name: "DTU Compass" }).click();
      await expect(h1).not.toHaveText(words);
      await page.goBack();
      await expect(page).toHaveURL(/\/methodology#best-value$/);
      await expect(h1).toHaveText(words);
      await expect(heading).toBeInViewport();
      await page.goBack();
      await expect(page).toHaveURL(/\/methodology$/);
      await expect(h1).toBeInViewport();
    });

test("a question opens from its address", async ({ page }) => {
  await page.goto("/faq#track");
  await expect(page.getByText(/^No\. There are no ads/)).toBeVisible();
  await expect(page.getByText(/^A free guide to DTU courses/)).toBeHidden();
});

test("printing opens every answer and leaves out the list of parts", async ({ page }) => {
  await page.goto("/faq");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText(/^A free guide to DTU courses/)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "On this page" })).toBeHidden();
});

test("connect: the address holds both choices; copying says so and copies what the step shows", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/da/connect?client=codex&access=plans");
  await expect(page.getByRole("heading", { name: "Tilføj den i Codex" })).toBeVisible();
  await page.goto("/connect");
  const steps = page.getByRole("main").getByRole("list").filter({ hasText: "Open Settings" });
  await expect(steps.getByText(/\/mcp\/public$/)).toBeVisible();
  await page.getByRole("link", { name: "Claude Code" }).click();
  await expect(page).toHaveURL(/\?client=claudeCode$/);
  await expect(page.getByRole("link", { name: "Claude Code" })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Copy" }).first().click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^claude mcp add --transport http dtu-compass http.*\/mcp\/public$/);
});

test("connect on a phone: the assistant is chosen from a list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/connect?access=plans");
  const list = page.getByRole("dialog", { name: "Your assistant" });
  await expect(async () => {
    if (!(await list.isVisible())) await page.getByRole("button", { name: "Your assistant Claude" }).click({ timeout: 1000 });
    await expect(list).toBeVisible({ timeout: 1000 });
  }).toPass();
  await list.getByRole("link", { name: "Cursor" }).click();
  await expect(page).toHaveURL(/\?client=cursor&access=plans$/);
  await expect(list).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Add it to Cursor" })).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("questions open, the choices on Connect are links and a wrong address can search", async ({ page }) => {
    await page.goto("/faq");
    await page.getByText("What does workload mean?").click();
    await expect(page.getByText(/^The average answer to/)).toBeVisible();
    await page.goto("/connect");
    await page.getByRole("link", { name: "With my plans" }).click();
    await expect(page.getByText("Choose Connect and sign in")).toBeVisible();
    expect((await page.goto("/no-such-page"))?.status()).toBe(404);
    await page.getByRole("main").getByRole("searchbox", { name: "Search for a course" }).fill("algorithms");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=algorithms$/);
  });
});

test("not available: Try again loads the same address, in the language of the page", async ({ page }) => {
  const url = `http://localhost:${PORTS.downWeb}/da/course/00105`;
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: "DTU Compass er ikke tilgængelig lige nu" })).toBeVisible();
  // No dates now, and no gap in their place.
  await expect(page.getByRole("contentinfo")).toContainText("Kurser fra kurser.dtu.dk, karakterer fra karakterer.dtu.dk og evalueringer fra evaluering.dtu.dk.");
  const again = page.waitForRequest((r) => r.url() === url && r.isNavigationRequest());
  await page.getByRole("link", { name: "Prøv igen" }).click();
  await again;
});

test("Your account shows its rows also when the api names no council account page", async ({ page, context }) => {
  await context.addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: { user: { display_name: "Ada" }, assistant: true } }));
  await page.goto("/privacy#your-account");
  await expect(page.getByRole("link", { name: "Download", exact: true })).toBeVisible();
  await expect(page.getByText("Disconnect AI assistants, or delete the council account itself.")).toHaveCount(0);
});

// The page for when the layout itself fails (app/global-error.tsx) draws its own document.
test("Something went wrong: the site's fonts and the chosen theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto("/about");
  // The menu is part of the layout and asks how wide the screen is: with that broken, the layout falls.
  await page.evaluate(() => Object.assign(window, { matchMedia: () => { throw new Error("broken on purpose"); } }));
  await page.getByRole("button", { name: "Menu" }).click();
  const title = page.getByRole("heading", { name: "Something went wrong" });
  await expect(title).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^outfit/i);
  expect(await page.getByText("Nothing is wrong on your side.").evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^inter/i);
});

test("the header has no search field where the page has one: a page that does not exist", async ({ page }) => {
  await page.goto("/nope", { waitUntil: "networkidle" }); // the shortcut listens once the scripts have run
  await expect(page.getByRole("main").getByRole("searchbox")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Search courses" })).toHaveCount(0);
  await page.keyboard.press("Control+k"); // the shortcut works everywhere
  await expect(page.getByRole("dialog", { name: "Search courses" })).toBeVisible();
});

test("the skip link is a button with room around its words", async ({ page }) => {
  await page.goto("/about");
  await page.keyboard.press("Tab");
  const link = page.getByRole("link", { name: "Skip to content" });
  await expect(link).toBeFocused();
  expect(await link.evaluate((el) => getComputedStyle(el).padding)).toBe("8px 16px");
});
