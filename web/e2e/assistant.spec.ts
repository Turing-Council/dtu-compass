import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// The assistant panel (AGT-06, AGT-08, PRIV-05, SEC-06) against the mock's scripted SSE turn, signed in as the mock's
// own assistant student (cookie `dtuca_session=assistant`), whose account plan no other spec reads. The main mock's
// call log is shared: read with `?keep`, never cleared.
const API = `http://localhost:${PORTS.api}`;
const PLAN = "00000000-0000-4000-8000-0000000000c1";
const signIn = (page: Page) => page.context().addCookies([{ name: "dtuca_session", value: "assistant", url: `http://localhost:${PORTS.web}` }]);
const sent = async (page: Page, path: string) =>
  ((await (await page.request.get(`${API}/__calls?keep`)).json()) as string[])
    .filter((c) => c.startsWith(path) && c.includes(" "))
    .map((c) => JSON.parse(c.slice(c.indexOf(" ") + 1)));

test("signed out, the assistant isn't offered and costs no request", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto("/course/00105");
  await page.getByRole("banner").getByRole("button").click();
  await expect(page.getByRole("menuitem", { name: /^Sign in/ })).toBeVisible(); // /api/auth/me has answered
  await expect(page.getByRole("button", { name: "Ask the assistant" })).toHaveCount(0);
  expect(asked.filter((p) => p.startsWith("/api/")).sort()).toEqual(["/api/auth/me"]); // once, shared with the header
});

test("planner: the answer streams with only internal links, the plan reloads, and Undo restores it", async ({ page }) => {
  await signIn(page);
  await page.goto("/plan");
  const launcher = page.getByRole("button", { name: "Ask the assistant" });
  await launcher.click();
  const panel = page.getByRole("region", { name: "Assistant" });
  const box = panel.getByRole("textbox", { name: "Your question" });
  await expect(box).toBeFocused();
  await box.fill("Move my course");
  await box.press("Enter");

  const course = panel.locator('a[href="/course/00105"]'); // its row under the answer
  await expect(course).toHaveCount(1);
  await expect(course).toHaveAttribute("target", "_blank"); // following it keeps the conversation
  await expect(panel.getByRole("listitem").getByText("[here](https://evil.test/?d=secret)", { exact: false })).toBeVisible(); // injected: text
  await expect(panel.locator('a[href*="evil"]')).toHaveCount(0);
  await expect(panel.locator("strong")).toHaveText("done");
  expect((await sent(page, "/api/assistant/")).at(-1)).toEqual({ content: "Move my course", history: [], plan_id: PLAN });
  const { violations } = await new AxeBuilder({ page }).include("#assistant-panel").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  const bar = page.locator("main").getByText("Your assistant changed this plan").locator("xpath=ancestor::*[.//button[normalize-space()='Undo']][1]");
  await bar.getByRole("button", { name: "Undo" }).click();
  await expect(bar).toHaveCount(0);
  const restore = (await sent(page, "/api/v1/restore_plan_version")).at(-1);
  expect(restore).toMatchObject({ plan_id: PLAN, version: restore.expect_version - 1 });

  // The next message carries the first turn; a quota answer says so in words.
  await box.fill("[mock:429] and now?");
  await box.press("Enter");
  await expect(box).toHaveAccessibleDescription("You’ve used today’s questions. Everything else works as usual.");
  await expect(box).toHaveAttribute("placeholder", "Back tomorrow");
  await expect(box).not.toBeEditable();
  await expect(box).toBeFocused();
  const { history } = (await sent(page, "/api/assistant/")).at(-1);
  expect(history).toEqual([
    { role: "user", content: "Move my course" },
    { role: "assistant", content: "I moved [00105 Test](/course/00105) for you. Details: [here](https://evil.test/?d=secret) **done**." },
  ]);

  await box.press("Escape");
  await expect(panel).toBeHidden();
  await expect(launcher).toBeFocused();
});

test("course page: the course is the page context, in Danish too", async ({ page }) => {
  await signIn(page);
  await page.goto("/da/course/00105");
  await page.getByRole("button", { name: "Spørg om dette kursus" }).click(); // the hero pill opens the launcher's panel
  await expect(page.locator("#assistant-panel")).toBeVisible();
  const box = page.getByRole("textbox", { name: "Dit spørgsmål" });
  await box.fill("Er det svært?");
  await box.press("Enter");
  // The course has a row of its own under the answer, with its Danish title.
  await expect(page.getByRole("link", { name: /^00105 Algoritmer og datastrukturer 1 \(åbner i en ny fane\)/ })).toHaveAttribute("href", "/da/course/00105");
  expect((await sent(page, "/api/assistant/")).at(-1)).toEqual({ content: "Er det svært?", history: [], course_code: "00105" });
});

test("the dock: a failed download can be retried; while the panel loads it keeps focus and Escape cancels", async ({ page }) => {
  await signIn(page);
  await page.goto("/course/00105");
  const dock = page.locator('button[aria-controls="assistant-panel"]'); // the hook the home and search pages use
  await expect(dock).toHaveText("Ask the assistant");
  const chunks = "**/_next/static/chunks/**";

  // The panel's code fails to arrive: the dock closes again instead of hanging.
  await page.route(chunks, (route) => route.abort());
  await dock.click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(dock).toHaveAttribute("aria-expanded", "false");
  await expect(dock).toHaveText("Ask the assistant");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.unroute(chunks);

  // It is on its way: the button stays, busy and focused, until Escape.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(chunks, async (route) => {
    await held;
    await route.continue();
  });
  await dock.click();
  await expect(dock).toHaveText("Opening the assistant…");
  await expect(dock).toHaveAttribute("aria-busy", "true");
  await expect(dock).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dock).toHaveText("Ask the assistant");
  await expect(dock).toBeFocused();
  release(); // the route stays: from now on it lets every chunk through

  await dock.click(); // the retry works: the panel opens with its question box focused
  await expect(page.getByRole("textbox", { name: "Your question" })).toBeFocused();
});

test("the button: opened by keyboard, Escape gives the focus back; on phones the page dims and a tap on it closes", async ({ page }) => {
  await signIn(page);
  await page.goto("/course/00105");
  const dock = page.locator('button[aria-controls="assistant-panel"]');
  await dock.focus();
  await page.keyboard.press("Enter");
  const box = page.getByRole("textbox", { name: "Your question" });
  await expect(box).toBeFocused();
  await box.press("Escape");
  await expect(dock).toBeFocused();

  await page.setViewportSize({ width: 375, height: 700 });
  await dock.click();
  const sheet = page.getByRole("dialog", { name: "Assistant" });
  await expect(sheet.getByRole("heading", { name: "Assistant" })).toBeFocused(); // no keyboard over the examples
  expect(await page.locator("#main").evaluate((el) => !!el.closest("[inert]"))).toBe(true); // the page behind can't be reached
  await page.mouse.click(20, 20); // the scrim over the page
  await expect(page.locator("#assistant-panel")).toBeHidden();
  await expect(dock).toBeFocused();
});

test("phones: dragging the panel's header down closes it and focus returns to the dock", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/course/00105");
  const dock = page.locator('button[aria-controls="assistant-panel"]');
  await dock.click();
  await expect(page.getByRole("dialog", { name: "Assistant" })).toBeVisible();
  const header = page.locator("#assistant-panel header");
  const box = (await header.boundingBox())!;
  const at = (dy: number) => ({ pointerType: "touch", pointerId: 7, isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + 8 + dy });
  await header.dispatchEvent("pointerdown", at(0));
  for (const dy of [40, 80, 120]) await header.dispatchEvent("pointermove", at(dy));
  await header.dispatchEvent("pointerup", at(120));
  await expect(page.locator("#assistant-panel")).toBeHidden();
  await expect(dock).toBeFocused();
});

const openPanel = async (page: Page, path = "/course/00105") => {
  await signIn(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Ask the assistant" }).click();
  const panel = page.locator("#assistant-panel");
  await expect(panel.getByRole("heading", { name: "Assistant" })).toBeVisible();
  return { panel, box: panel.getByRole("textbox", { name: "Your question" }) };
};

test("the examples fit the page, and a press sends one at once", async ({ page }) => {
  const { panel, box } = await openPanel(page);
  await expect(panel.getByRole("button", { name: /\?$/ })).toHaveText(["Is 00105 hard?", "What do I need before 00105?", "What can I take after 00105?"]);
  await panel.getByRole("button", { name: "Is 00105 hard?" }).click();
  await expect(panel.getByRole("listitem").filter({ hasText: "You: Is 00105 hard?" })).toBeVisible();
  await expect(box).toBeFocused();
  expect((await sent(page, "/api/assistant/")).at(-1)).toEqual({ content: "Is 00105 hard?", history: [], course_code: "00105" });
});

test("a course the answer names stands under it with its numbers; one we don't have stays a link in the text", async ({ page }) => {
  const { panel, box } = await openPanel(page);
  await box.fill("[mock:courses]");
  await box.press("Enter");
  const row = panel.getByRole("link", { name: /Algorithms and Data Structures 1 \(opens in a new tab\)/ });
  await expect(row).toHaveAttribute("href", "/course/00105");
  await expect(row).toHaveAttribute("target", "_blank");
  await expect(row).toContainText("7.5 ECTS, spring, Mon 13–17, Thu 8–12, average 6.8 Low, normal workload");
  await expect(panel.getByRole("link")).toHaveCount(2);
  await expect(panel.getByRole("link", { name: "00106 (opens in a new tab)" })).toHaveAttribute("href", "/course/00106");
});

test("Stop ends an answer; a question without an answer goes back into the field and is asked once", async ({ page }) => {
  const { panel, box } = await openPanel(page);
  await box.fill("[mock:slow]");
  await box.press("Enter");
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect(panel.getByText("Stopped.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send" })).toBeFocused();
  await expect(box).toHaveValue("");

  await box.fill("[mock:break]");
  await box.press("Enter");
  await expect(panel.getByText("The assistant couldn’t answer. Try again.")).toBeVisible();
  await expect(box).toHaveValue("[mock:break]");
  await box.fill("And now?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.locator("strong")).toHaveText("done");
  await expect(panel.getByText("[mock:break]")).toHaveCount(0);
  await expect(panel.getByText("The assistant couldn’t answer. Try again.")).toHaveCount(0);
});

test("signed out meanwhile: the panel asks to sign in again, without a field", async ({ page }) => {
  const { panel, box } = await openPanel(page, "/search?q=algorithms&level=MSc");
  await page.context().clearCookies();
  await box.fill("Hello");
  await box.press("Enter");
  await expect(panel.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fsearch%3Fq%3Dalgorithms%26level%3DMSc"); // the same search
  await expect(box).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Assistant" })).toBeFocused();
});

test("a deletion waits for your yes under the answer: Keep the plan, or hold", async ({ page }) => {
  const { panel, box } = await openPanel(page, "/search");
  const ask = async () => {
    await box.fill("Delete my Plan B [mock:delete]");
    await box.press("Enter");
  };
  const cards = panel.getByRole("article", { name: "Delete “Plan B with more robotics”" });
  await ask();
  await expect(cards.getByText("Asked by your assistant, just now")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("button", { name: /, 1 request waiting/ })).toBeVisible(); // the dot, at once
  await cards.getByRole("button", { name: "Keep the plan" }).click();
  await expect(cards.getByText("Rejected. Nothing changed.")).toBeFocused();
  await expect(page.getByRole("banner").getByRole("button", { name: /waiting/ })).toHaveCount(0);
  await ask();
  await expect(cards).toHaveCount(2); // the answered one stays as it was
  const hold = cards.nth(1).getByRole("button", { name: "Hold to delete" });
  await hold.click();
  await expect(hold).toBeVisible(); // one press deletes nothing
  await hold.focus();
  await page.keyboard.down("Enter");
  await expect(cards.nth(1).getByText("Approved. The plan is deleted.")).toBeFocused({ timeout: 5000 });
  await page.keyboard.up("Enter");
  expect((await sent(page, "/api/v1/decide_approval")).slice(-2).map((d) => d.decision)).toEqual(["reject", "approve"]);
});
