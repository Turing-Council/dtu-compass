// What axe can't judge, scripted (UX-01, UX-02, issue #67): the keyboard journey, focus, landmarks, the planner's
// live regions, target sizes (WCAG 2.5.8), reduced motion and reflow at 320 px / 200 % zoom. Method and results:
// docs/a11y/j1-audit.md.
import { expect, type Page, test } from "@playwright/test";

async function templatePlan(page: Page) {
  await page.goto("/plan");
  await expect(page.getByRole("combobox", { name: "Programme", exact: true })).toHaveValue("bsc-example-2026");
  await page.getByRole("button", { name: "Preview" }).first().click();
  await page.getByRole("button", { name: "Add as new plan" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Example BSc, first year" })).toBeFocused();
}

/** The focused field looks different without the focus. The caret does not count: `screenshot` hides it. */
async function focusShows(page: Page) {
  const at = await page.evaluateHandle(() => document.activeElement as HTMLElement);
  const box = (await at.boundingBox())!;
  const size = page.viewportSize()!;
  const [x, y] = [Math.max(0, box.x - 12), Math.max(0, box.y - 12)];
  const clip = { x, y, width: Math.min(size.width - x, box.width + 24), height: Math.min(size.height - y, box.height + 24) };
  const look = () => page.screenshot({ clip, animations: "disabled" });
  const on = await look();
  await at.evaluate((el) => el.blur());
  const off = await look();
  await at.evaluate((el) => el.focus());
  return !on.equals(off);
}

const J1 = ["/", "/search?q=algorithms", "/course/00105", "/course/00105/evaluations", "/course/00701/prerequisites", "/course/00105/official", "/da/course/00105", "/search", "/plan", "/connect", "/methodology", "/faq", "/privacy", "/data", "/no-such-page"];

test.describe("keyboard", () => {
  test("skip link: first Tab, visible, lands in main", async ({ page }) => {
    await page.goto("/search?q=algorithms");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    const box = (await skip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.width).toBeGreaterThanOrEqual(24);
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("main"))).toBe(true); // not back in the header
  });

  for (const url of J1) {
    test(`every Tab stop shows a focus ring, nothing traps, focus stays on screen: ${url}`, async ({ page }) => {
      await page.goto(url);
      const problems: string[] = [];
      // Explore lists every course with four actions each (+ Plan, + Compare, More like this, Not this) under the rows.
      const stops = url === "/search" ? 300 : 120;
      for (let i = 0; i < stops; i++) {
        await page.keyboard.press("Tab");
        const r = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body || el === document.documentElement) return null; // focus left the page: no trap
          const cs = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          const outlined = (s: CSSStyleDeclaration) => s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 && s.outlineColor !== "rgba(0, 0, 0, 0)";
          // The link of a course card or row is stretched over it by its ::after, and so is its ring.
          const over = getComputedStyle(el, "::after");
          const ring = outlined(cs) || (over.content !== "none" && over.position === "absolute" && outlined(over));
          const name = `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}"`;
          return { name, ring, input: el.matches("input"), onscreen: b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight, label: !!(el.getAttribute("aria-label") || el.textContent?.trim() || (el as HTMLInputElement).labels?.length || el.getAttribute("aria-labelledby")) };
        });
        if (!r) return expect(problems).toEqual([]); // reached the end of the page
        // A field in a box has the ring on the box, a slider on its handle: there the picture has to change with the focus.
        if (!r.ring && !(r.input && (await focusShows(page)))) problems.push(`no focus ring: ${r.name}`);
        if (!r.onscreen) problems.push(`focus off screen: ${r.name}`);
        if (!r.label) problems.push(`no name: ${r.name}`);
      }
      throw new Error(`more than ${stops} Tab stops on ${url}: a trap or an endless list`);
    });
  }

  test("info popover: Enter opens, Escape closes and returns focus", async ({ page }) => {
    await page.goto("/course/00105");
    const trigger = page.locator("button[popovertarget]").first();
    await trigger.focus();
    await page.keyboard.press("Enter");
    const pop = page.locator(`#${await trigger.getAttribute("popovertarget")}`);
    await expect(pop).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("plan: History popover and card disclosures work from the keyboard", async ({ page }) => {
    await templatePlan(page);
    const history = page.getByRole("button", { name: /^History/ });
    await history.focus();
    await page.keyboard.press("Enter");
    const pop = page.locator(`#${await history.getAttribute("popovertarget")}`);
    await expect(pop).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(history).toBeFocused();

    const card = page.getByRole("button", { name: /^Edit 00101/ }).first();
    await card.focus();
    await page.keyboard.press("Enter");
    await expect(card).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Enter");
    await expect(card).toHaveAttribute("aria-expanded", "false");
  });

  test("plan: Move to… announces and keeps focus on the card (live region)", async ({ page }) => {
    await templatePlan(page);
    const live = page.locator("p.sr-only[aria-live=polite]");
    await page.getByRole("button", { name: /^Edit 00700/ }).click();
    await page.getByRole("combobox", { name: /^Move to/ }).selectOption({ index: 1 });
    await page.getByRole("button", { name: "Move", exact: true }).click();
    await expect(live).toContainText(/00700/);
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).toBeFocused();
  });
});

test.describe("semantics", () => {
  for (const url of J1) {
    test(`landmarks and headings: ${url}`, async ({ page }) => {
      await page.goto(url);
      expect(await page.locator("main, [role=main]").count()).toBe(1);
      expect(await page.locator("header, [role=banner]").count()).toBeGreaterThanOrEqual(1);
      expect(await page.locator("footer, [role=contentinfo]").count()).toBe(1);
      expect(await page.locator("h1").count()).toBe(1);
      const levels = await page.locator("h1, h2, h3, h4, h5, h6").evaluateAll((hs) => hs.map((h) => Number(h.tagName[1])));
      levels.forEach((l, i) => expect(l - (levels[i - 1] ?? 0), `heading jump in ${levels.join("")}`).toBeLessThanOrEqual(1));
      // Every nav landmark is named, so several of them can be told apart.
      for (const nav of await page.locator("nav").all()) expect(await nav.getAttribute("aria-label") ?? await nav.getAttribute("aria-labelledby")).toBeTruthy();
    });
  }

  test("every data table has header cells and a name", async ({ page }) => {
    for (const url of ["/course/00105", "/course/00105/evaluations", "/course/00700"]) {
      await page.goto(url);
      for (const t of await page.locator("table").all()) {
        expect(await t.locator("th").count(), `${url}: table without th`).toBeGreaterThan(0);
        const named = await t.evaluate((e) => !!(e.querySelector("caption")?.textContent?.trim() || e.getAttribute("aria-label") || e.getAttribute("aria-labelledby")));
        expect(named, `${url}: unnamed table`).toBe(true);
      }
    }
    await templatePlan(page);
    await page.getByRole("button", { name: /^Week/ }).first().click();
    const week = page.locator("table").first();
    await expect(week).toBeVisible();
    expect(await week.evaluate((e) => !!(e.querySelector("caption")?.textContent?.trim() || e.getAttribute("aria-label") || e.getAttribute("aria-labelledby")))).toBe(true);
  });

  test("clashes and issues are never colour alone: a word and a shape come with them", async ({ page }) => {
    await templatePlan(page);
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).toContainText("Clash");
    const checks = page.getByRole("complementary", { name: "Checks" });
    await expect(checks.getByText(/^(Problem|Warning|Note): /).first()).toBeVisible(); // each issue names its severity
    await page.getByRole("button", { name: /^Week/ }).first().click();
    await expect(page.locator("main").getByText("Clash", { exact: true }).first()).toBeVisible(); // the week cell says it
  });

  test("planner checks announce their count politely", async ({ page }) => {
    await templatePlan(page);
    await expect(page.getByRole("complementary", { name: "Checks" }).locator("[aria-live=polite]")).toBeAttached();
  });
});

test.describe("targets, motion, reflow", () => {
  const SMALL = 'a[href], button, summary, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), [role=button], [role=option]';
  for (const [name, setup] of [
    ["home", (p: Page) => p.goto("/")],
    ["search", (p: Page) => p.goto("/search?q=algorithms")],
    ["course", (p: Page) => p.goto("/course/00105")],
    ["course, on a phone", async (p: Page) => {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.goto("/course/00105/evaluations");
    }],
    ["course, prerequisites", (p: Page) => p.goto("/course/00701/prerequisites")],
    ["explore", (p: Page) => p.goto("/search")],
    ["plan", templatePlan],
    ["connect", (p: Page) => p.goto("/connect")],
    ["privacy", (p: Page) => p.goto("/privacy")],
    ["not found", (p: Page) => p.goto("/no-such-page")],
  ] as const) {
    test(`targets are at least 24x24 CSS px (2.5.8), or sit in running text: ${name}`, async ({ page }) => {
      await setup(page);
      const small = await page.evaluate((sel) => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(sel)) {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || cs.visibility === "hidden" || el.closest("[class*=sr-only]")) continue;
          if (r.width >= 24 && r.height >= 24) continue;
          // `hit-pad` (globals.css): a press lands on the ::after around it too.
          const pad = getComputedStyle(el, "::after");
          if (pad.content !== "none" && pad.position === "absolute" && parseFloat(pad.width) >= 24 && parseFloat(pad.height) >= 24) continue;
          // Inline exception: a link inside a sentence.
          const text = el.closest("p, li, dd")?.textContent ?? "";
          if (el.tagName === "A" && cs.display === "inline" && text.length > (el.textContent?.length ?? 0) + 20) continue;
          out.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}"`);
        }
        // Checkboxes and radios: the label is the target.
        for (const el of document.querySelectorAll<HTMLInputElement>("input[type=checkbox], input[type=radio]")) {
          const r = (el.closest("label") ?? el).getBoundingClientRect();
          if (r.width && (r.width < 24 || r.height < 24)) out.push(`label of ${el.name} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        return out;
      }, SMALL);
      expect(small).toEqual([]);
    });
  }

  test("reduced motion: no transition or animation runs longer than a frame", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await templatePlan(page);
    const long = await page.evaluate(() => {
      const ms = (v: string) => Math.max(...v.split(",").map((x) => parseFloat(x) * (x.trim().endsWith("ms") ? 1 : 1000)));
      return [...document.querySelectorAll<HTMLElement>("*")]
        .filter((e) => {
          const cs = getComputedStyle(e);
          return ms(cs.transitionDuration) > 1 || ms(cs.animationDuration) > 1 || cs.scrollBehavior === "smooth";
        })
        .map((e) => e.tagName + "." + e.className.toString().slice(0, 40));
    });
    expect(long).toEqual([]);
  });

  for (const width of [320, 640]) {
    // 320 px is WCAG 1.4.10; 640 px is a 1280 px window at 200 % zoom.
    test(`reflow at ${width} px: no horizontal page scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      for (const url of ["/", "/search?q=algorithms", "/course/00105", "/course/00105/evaluations", "/course/00701/prerequisites", "/course/00999/official", "/course/00700", "/search", "/search?like=00105", "/connect", "/methodology", "/faq", "/privacy", "/data", "/no-such-page"]) {
        await page.goto(url);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${url} at ${width}`).toBeLessThanOrEqual(0);
      }
      await templatePlan(page);
      await page.getByRole("button", { name: /^Week/ }).first().click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `plan at ${width}`).toBeLessThanOrEqual(0);
    });
  }
});
