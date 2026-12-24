import { expect, type Page, test } from "@playwright/test";

// The plain parts on the styleguide (UX-01): keyboard and focus of what opens over the page. Every part is there twice (light
// and dark box): the first one is used.
const open = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/styleguide");
};
const button = (page: Page, name: string) => page.locator("#parts ~ div").getByRole("button", { name, exact: true }).first();
/** A key before hydration does nothing: press until it opened. */
const openWith = async (page: Page, name: string, shown: ReturnType<Page["getByRole"]>) => {
  await expect(async () => {
    if (!(await shown.isVisible())) {
      await button(page, name).focus();
      await page.keyboard.press("Enter");
    }
    await expect(shown).toBeVisible({ timeout: 1000 });
  }).toPass();
};

for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
  test(`menu on a ${device}: arrow keys move, Enter chooses, Esc closes and the focus goes back`, async ({ page }) => {
    await open(page, width);
    const menu = page.getByRole("menu", { name: "Sort by" });
    await openWith(page, "Sort by", menu);
    const row = (name: string) => menu.getByRole("menuitemradio", { name });
    await expect(row("Best match")).toBeFocused();
    await expect(row("Best match")).toBeChecked();
    await page.keyboard.press("ArrowDown");
    await expect(row("Average grade")).toBeFocused();
    await page.keyboard.press("End");
    await expect(row("Workload")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(row("Best match")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(button(page, "Sort by")).toBeFocused();
    await openWith(page, "Sort by", menu);
    await expect(row("Average grade")).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(button(page, "Sort by")).toBeFocused();
  });

  test(`menu on a ${device}: a disabled row says why and does nothing; the danger row opens the question`, async ({ page }) => {
    await open(page, width);
    const menu = page.getByRole("menu", { name: "Example course" });
    await openWith(page, "Actions", menu);
    const off = menu.getByRole("menuitem", { name: "Add my grade You can do this when the exam is over." });
    await expect(off).toHaveAttribute("aria-disabled", "true");
    await off.hover(); // waits until the sheet has stopped sliding up: a forced click does not, and then the row may still be below the screen
    await off.click({ force: true });
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: "Delete this plan" }).click();
    const ask = page.getByRole("alertdialog", { name: "Delete “Plan B”?" });
    await expect(ask.getByRole("button", { name: "Keep it" })).toBeFocused();
    await ask.getByRole("button", { name: "Delete plan" }).click();
    await expect(ask).toBeHidden();
    await expect(page.getByText("Plan B deleted", { exact: true }).first()).toBeVisible();
  });

  test(`window on a ${device}: the focus goes to the title, stays inside, and back`, async ({ page }) => {
    await open(page, width);
    const win = page.getByRole("dialog", { name: "Name your plan" });
    await openWith(page, "Modal", win);
    await expect(win.getByRole("heading", { name: "Name your plan" })).toBeFocused();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      // After the last control the focus is on the library's hidden guard for a few ms, then on the first one.
      await expect.poll(() => win.evaluate((w) => w.contains(document.activeElement)), { timeout: 1000 }).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(win).toBeHidden();
    await expect(button(page, "Modal")).toBeFocused();
    // The close button and a press outside close it too.
    await openWith(page, "Modal", win);
    await win.getByRole("button", { name: "Close" }).click();
    await expect(win).toBeHidden();
    await openWith(page, "Modal", win);
    await page.mouse.click(5, 5);
    await expect(win).toBeHidden();
    await expect(button(page, "Modal")).toBeFocused();
  });

  test(`select list on a ${device}: typing filters, the last row stays, Enter chooses`, async ({ page }) => {
    await open(page, width);
    const search = page.getByRole("combobox", { name: "Search programmes" });
    const field = page.getByRole("combobox", { name: /^What do you study\?/ }).or(page.getByRole("button", { name: /^What do you study\?/ })).first();
    const show = () =>
      expect(async () => {
        if (!(await search.isVisible())) {
          await field.focus();
          await page.keyboard.press("Enter");
        }
        await expect(search).toBeVisible({ timeout: 1000 });
      }).toPass();
    await show();
    await expect(search).toBeFocused();
    await page.keyboard.type("architecture");
    await expect(page.getByText(/^No programme matches/)).toBeVisible();
    await expect(page.getByRole("option")).toHaveText([/^Another programme or exchange/]);
    await search.fill("math");
    await expect(page.getByRole("option")).toHaveCount(2);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(search).toBeHidden();
    await expect(field).toContainText("MSc in Mathematical Modelling and Computation");
    await expect(field).toBeFocused();
    await show();
    await expect(page.getByRole("option")).toHaveCount(6);
    await expect(page.getByRole("option", { name: /Mathematical/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(search).toBeHidden();
    await expect(field).toBeFocused();
  });

  test(`select field on a ${device}: arrow keys and Enter`, async ({ page }) => {
    await open(page, width);
    const field = page.getByRole("combobox", { name: /^Term/ }).first();
    const list = page.getByRole("listbox", { name: "Term" });
    await expect(async () => {
      if (!(await list.isVisible())) {
        await field.focus();
        await page.keyboard.press("Enter");
      }
      await expect(list).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(list.getByRole("option", { name: "Autumn 2026" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(list.getByRole("option", { name: "Spring 2027" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(list).toBeHidden();
    await expect(field).toContainText("Spring 2027");
    await expect(field).toBeFocused();
  });
}

test("sheet: at most 90% of the height, the content scrolls and the foot stays", async ({ page }) => {
  await open(page, 390);
  const sheet = page.getByRole("dialog", { name: "Add courses" });
  await openWith(page, "Drawer", sheet);
  await expect(async () => {
    const box = (await sheet.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(720);
    expect(Math.round(box.y + box.height)).toBe(800);
  }).toPass();
  const main = sheet.getByRole("button", { name: "Add 2 courses, 15 ECTS" });
  await expect(main).toBeInViewport({ ratio: 1 });
  await sheet.getByText("Line 24.").scrollIntoViewIfNeeded();
  await expect(sheet.getByText("Line 24.")).toBeInViewport();
  await expect(main).toBeInViewport({ ratio: 1 });
  await expect(sheet.getByRole("heading")).toBeInViewport();
});

test("toast: Undo works, the message goes after 6 seconds, and not while the pointer is on it", async ({ page }) => {
  await open(page, 1280);
  const text = page.getByRole("region", { name: "Messages" }).getByText("00000 removed from Autumn 2027", { exact: true });
  await page.waitForLoadState("networkidle"); // a press before hydration does nothing, and a second one would show a second message
  await button(page, "Done").click();
  await expect(text).toBeVisible();
  await text.hover();
  await page.waitForTimeout(7000);
  await expect(text).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(text).toBeHidden({ timeout: 8000 });
  await button(page, "Done").click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("region", { name: "Messages" }).getByText("00000 is back", { exact: true })).toBeVisible();
});

test("range slider: arrow keys move one step, and the handles don't pass each other", async ({ page }) => {
  await open(page, 1280);
  const low = page.getByRole("slider", { name: "Lowest workload" }).first();
  const high = page.getByRole("slider", { name: "Highest workload" }).first();
  await expect(high).toHaveValue("2");
  await expect(async () => {
    await low.focus();
    await page.keyboard.press("End");
    await expect(low).toHaveValue("2", { timeout: 500 });
  }).toPass();
  await expect(page.getByText("Normal to normal").first()).toBeVisible();
  await high.focus();
  await page.keyboard.press("ArrowRight");
  await expect(high).toHaveValue("3");
});
