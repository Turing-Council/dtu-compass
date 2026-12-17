import { expect, type Page, test } from "@playwright/test";

// The planner on a 375 × 812 phone (I-5, UX-02): add, move, status and undo, the bottom sheet, the sticky bar, the
// folded checks and semesters, and the example plan. Desktop behaviour is covered by plan.spec.ts.
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

const bar = (page: Page) => page.locator('[data-tour="plan-bar"]');
const height = async (page: Page, locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.height;

async function blank(page: Page) {
  await page.goto("/plan");
  // The empty state shows a read-only example drawn with the same board (no API call, no templates needed).
  await expect(page.getByRole("heading", { name: "Software Technology, first year" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start from this" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0); // read-only: no editing controls
  await page.getByRole("textbox", { name: "Plan name" }).fill("Phone");
  await page.getByRole("button", { name: "Start blank" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Phone" })).toBeFocused();
  // The timeline starts on the first screen (I-5 #1): its first semester line is in view at 375 × 812.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.getByRole("button", { name: /^(Autumn|Spring) \d{4}\s/ }).first()).toBeInViewport();
}

test("phone: add a course, move it in the sheet, set its status, undo from the sticky bar", async ({ page }) => {
  await blank(page);
  // The plan starts in the coming autumn or spring, depending on today's date; the course moves to the other one.
  const start = (await page.locator("[data-term]").first().getAttribute("data-term"))!;
  const [from, to, toName] = start.endsWith("autumn") ? ["autumn", "spring", "Spring"] : ["spring", "autumn", "Autumn"];
  const add = page.locator(`[data-term$=${from}]`).first().getByRole("button", { name: /^Add course to/ });
  expect(await height(page, add)).toBeGreaterThanOrEqual(44);
  await add.click();
  const search = page.getByRole("combobox", { name: /^Add course to/ });
  expect(await search.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px"); // no zoom on focus in iOS Safari
  await search.fill("algo");
  await page.getByRole("option", { name: /00105/ }).click();
  const card = page.getByRole("button", { name: /^Edit 00105/ });
  await expect(card).toBeVisible();

  // Card actions open in a bottom sheet; Move is one tap on a term, named in full.
  await card.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  const target = sheet.getByRole("button", { name: new RegExp(`^${toName} \\d{4}`) }).first();
  expect(await height(page, target)).toBeGreaterThanOrEqual(44);
  await target.click();
  await expect(sheet).toBeHidden();
  const moved = page.locator(`[data-term$=${to}]`).first().getByRole("button", { name: /^Edit 00105/ });
  await expect(moved).toBeFocused(); // focus follows the card (UX-01)
  await expect(page.getByText(new RegExp(`^Moved 00105 to ${toName} \\d{4}\\.$`))).toBeAttached();

  // Status in the sheet: a 16 px, 44 px select.
  await moved.click();
  const status = sheet.getByRole("combobox", { name: "Status" });
  expect(await status.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
  expect(await height(page, status)).toBeGreaterThanOrEqual(44);
  await status.selectOption("passed");
  await expect(sheet.getByRole("combobox", { name: "Grade (private)" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(moved).toBeFocused(); // Escape returns focus to the card
  await expect(moved).toContainText("Passed");

  // Undo stays on screen in the sticky bar, however far down the page is.
  await page.mouse.wheel(0, 2000);
  const undo = bar(page).getByRole("button", { name: "Undo" });
  await expect(undo).toBeInViewport();
  await undo.click();
  await expect(moved).toContainText("Planned");
  await undo.click();
  await expect(page.locator(`[data-term$=${from}]`).first().getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
  await expect(moved).toHaveCount(0);
});

test("phone: checks fold to a count, past semesters fold to one line, Jump to opens one", async ({ page }) => {
  // A plan that started two years ago: its first semesters are over.
  const y = new Date().getFullYear() - 2;
  const plan = { title: "Long", programme: null, start_term: `${y}-autumn`, ects_target: 30, items: [{ item_id: "i1", code: "00105", start_term: `${y}-autumn`, status: "passed" }] };
  await page.addInitScript((store) => localStorage.setItem("plans", store), JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", versions: [{ plan, label: "Created", at: 1 }], cursor: 0, until: `${y + 3}-jan` }] }));
  await page.goto("/plan");
  await expect(page.getByRole("heading", { level: 2, name: "Long" })).toBeVisible();

  const checks = page.getByRole("button", { name: /^Checks/ });
  await expect(checks).toHaveAttribute("aria-expanded", "false");

  const first = page.getByRole("button", { name: new RegExp(`^Autumn ${y}\\s`) });
  await expect(first).toHaveAttribute("aria-expanded", "false"); // over: folded to one line with its ECTS
  await expect(first).toContainText("ECTS");
  await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeHidden();

  await bar(page).getByRole("combobox", { name: "Jump to" }).selectOption(`${y}-autumn`);
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(first).toBeFocused();
  await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
});

test("phone: moving a card into a folded semester unfolds it and focuses the card (UX-01)", async ({ page }) => {
  const y = new Date().getFullYear() - 2;
  const items = [
    { item_id: "i1", code: "00105", start_term: `${y}-autumn`, status: "passed" },
    { item_id: "i2", code: "00102", start_term: `${y + 2}-autumn`, status: "planned" },
  ];
  const plan = { title: "Long", programme: null, start_term: `${y}-autumn`, ects_target: 30, items };
  await page.addInitScript((store) => localStorage.setItem("plans", store), JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", versions: [{ plan, label: "Created", at: 1 }], cursor: 0, until: `${y + 3}-jan` }] }));
  await page.goto("/plan");
  // The semester's own fold row (the move adds a Checks group of the same name).
  const first = page.locator(`#sem-${y}-autumn`);
  await expect(first).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: /^Edit 00102/ }).click();
  // The sheet lists the card's term and the next three; earlier and later terms are behind "More terms" (T9).
  await expect(page.getByRole("dialog").getByRole("button", { name: new RegExp(`^Autumn ${y}`) })).toBeHidden();
  await page.getByRole("dialog").getByText(/^More terms \(\d+\)$/).click();
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^Autumn ${y}`) }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(first).toHaveAttribute("aria-expanded", "true");
  const moved = page.locator(`[data-term="${y}-autumn"]`).getByRole("button", { name: /^Edit 00102/ });
  await expect(moved).toBeFocused();
  await expect(moved).toBeInViewport();
});
