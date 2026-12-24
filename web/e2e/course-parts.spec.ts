import { expect, type Locator, type Page, test } from "@playwright/test";

// The shared course parts on /styleguide: what needs a browser. Their words and numbers are tested in tests/course-parts.test.mjs.

test("bookmark: works with the keyboard, keeps its name, stays after a reload and follows another tab", async ({ page, context }) => {
  await page.goto("/styleguide", { waitUntil: "networkidle" });
  const save = page.getByRole("button", { name: "Save 00001", exact: true });
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(save).toHaveAttribute("aria-pressed", "true"); // same name, other state
  expect(await page.evaluate(() => localStorage.getItem("saved"))).toBe('["00001"]');
  await expect(page.getByRole("button", { name: "Gem 00001", exact: true })).toHaveAttribute("aria-pressed", "true"); // every bookmark of the course follows

  const other = await context.newPage();
  await other.goto("/styleguide", { waitUntil: "networkidle" });
  const there = other.getByRole("button", { name: "Save 00001", exact: true });
  await expect(there).toHaveAttribute("aria-pressed", "true");
  await there.click();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("bookmark: says so when the browser does not store anything", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto("/styleguide", { waitUntil: "networkidle" });
  const save = page.getByRole("button", { name: "Save 00001", exact: true });
  await save.click();
  await expect(page.getByRole("region", { name: "Messages" }).getByText("We couldn’t save this course.")).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("course card: one link for the whole card, and the buttons on it are not covered by it", async ({ page }) => {
  await page.goto("/styleguide");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Save 00000", exact: true }) });
  await expect(card.getByRole("link")).toHaveCount(1);
  const hit = await card.evaluate((li) => {
    const r = li.getBoundingClientRect();
    scrollBy(0, r.top - 100);
    const at = (x: number, y: number) => document.elementFromPoint(r.left + x, 100 + y)?.closest("a,button")?.tagName;
    const b = li.querySelector("button[aria-pressed]")!.getBoundingClientRect();
    return { corner: at(6, r.height - 6), middle: at(r.width / 2, r.height / 2), save: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest("a,button")?.tagName };
  });
  expect(hit).toEqual({ corner: "A", middle: "A", save: "BUTTON" });
});

test("course card: a workload from few answers is left out on a phone, and said on a computer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Save 00003", exact: true }) });
  await expect(card.getByText("Small sample")).toBeVisible();
  expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(256);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(card.getByText("Small sample")).toBeHidden();
  const grade = await card.getByText("Grades hidden").boundingBox();
  const box = (await card.boundingBox())!;
  expect(box.x + box.width - (grade!.x + grade!.width)).toBeLessThan(24); // still on the right
});

const cardOf = (page: Page, code: string) => page.getByRole("listitem").filter({ has: page.getByRole("button", { name: `Save ${code}`, exact: true }) });
const size = (el: Locator) => el.evaluate((e) => getComputedStyle(e).fontSize);

test("a rating from under 5 answers shows no number", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  const card = cardOf(page, "00007"); // rating 5.0 from 4 answers
  await expect(card.getByText("Too few to say", { exact: true })).toBeVisible();
  await expect(card.getByText("5.0")).toHaveCount(0);
  await expect(card.getByText("(4)")).toHaveCount(0);
  await expect(cardOf(page, "00005").getByText("(9)")).toBeVisible();
  await expect(page.locator("dl").filter({ hasText: "Student rating" }).getByText("Only 4 students answered.")).toBeVisible();
});

test("pass or fail: Low and High stand beside the pass rate, and on a phone it is as big as an average", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: /^Example of a pass or fail course/ }), hasNot: page.getByRole("button") });
  await expect(cardOf(page, "00007").getByText("Low", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(row.getByText("Low", { exact: true })).toHaveCount(1);
  const average = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Example course nobody finds special" }), hasNot: page.getByRole("button") }).getByText("8.1", { exact: true });
  const look = (el: Locator) => el.evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight, getComputedStyle(e).color]);
  expect(await look(row.getByText("82%", { exact: true }))).toEqual(await look(average)); // as strong as an average in the list too
  await expect(cardOf(page, "00001").getByText(/^(Low|Normal|High)$/).filter({ visible: true })).toHaveCount(0); // 94% is usual: no word
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(cardOf(page, "00007").getByText("Low", { exact: true }).filter({ visible: true })).toHaveCount(1);
  const shown = (code: string, n: string) => cardOf(page, code).getByText(n, { exact: true }).filter({ visible: true });
  expect(await size(shown("00007", "82%"))).toBe(await size(shown("00004", "8.1")));
});

test("a small sample on a tile is the grey tag of the lists, not a warning", async ({ page }) => {
  await page.goto("/styleguide");
  const tile = (value: string) => page.locator("dl").filter({ hasText: "Average grade" }).filter({ hasText: value }).first();
  const look = (el: Locator) => el.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  expect(await look(tile("9.8").getByText("Small sample", { exact: true }))).toEqual(await look(tile("8.1").getByText("Normal", { exact: true })));
});

test("cards in one row: same height, with the rating and the grades at the same height, whatever stands above", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  // Two lines of title; one more line below the term; both.
  const at = await Promise.all(
    ["00003", "00004", "00007"].map(async (code) => {
      const li = cardOf(page, code);
      return li.evaluate((e: HTMLElement) => {
        const top = e.getBoundingClientRect().top;
        const [rating, grades] = e.querySelector(".mt-auto")!.children;
        return { top, height: e.offsetHeight, rating: rating.getBoundingClientRect().top - top, grades: grades.getBoundingClientRect().top - top };
      });
    }),
  );
  expect(at[1]).toEqual(at[0]);
  expect(at[2]).toEqual(at[0]);
});

test("pass or fail on a computer: the words on the left stay on one line beside a small sample, in both languages", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/styleguide");
  for (const [save, left, right, below] of [
    ["Save 00008", "Pass or fail", "Small sample", "pass"],
    ["Gem 00008", "Bestået/ikke bestået", "Lille stikprøve", "består"],
  ]) {
    const card = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: save, exact: true }) });
    await card.evaluate((e: HTMLElement) => (e.style.width = "305px")); // three beside the filters
    const words = card.getByText(left, { exact: true });
    expect((await words.boundingBox())!.height).toBeLessThan(24);
    const tag = (await card.getByText(right, { exact: true }).filter({ visible: true }).boundingBox())!;
    const box = (await words.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(tag.x); // and do not lie on the other side
    const pass = (await card.getByText(below, { exact: true }).filter({ visible: true }).boundingBox())!;
    expect(pass.y).toBeGreaterThanOrEqual(tag.y + tag.height - 4);
    const edge = (await card.boundingBox())!;
    for (const right of [tag.x + tag.width, pass.x + pass.width]) expect(right).toBeLessThan(edge.x + edge.width); // nothing leaves the card
  }
});
