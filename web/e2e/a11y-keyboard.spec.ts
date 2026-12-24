// What axe can't judge, scripted (UX-01, UX-02, issue #67): the keyboard journey, focus, landmarks, the planner's
// live regions, target sizes (WCAG 2.5.8), reduced motion and reflow at 320 px / 200 % zoom. Method and results:
// docs/a11y/j1-audit.md.
import { expect, type Page, test } from "@playwright/test";
import { A, card, checked, checks, dots, message, openYear1 } from "./plan-page";

const templatePlan = (page: Page) => openYear1(page);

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

  const LANGS = {
    English: { path: "/search", skips: { main: "Skip to content", results: "Skip to the courses" }, filters: "Filters", autumn: "Autumn", show: /^Show \d+ course/ },
    Danish: { path: "/da/search", skips: { main: "Gå til indhold", results: "Gå til kurserne" }, filters: "Filtre", autumn: "Efterår", show: /^Vis \d+ kurs/ },
  };
  for (const [device, size] of [["computer", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const)
    for (const [lang, to] of [["English", "main"], ["English", "results"], ["Danish", "main"], ["Danish", "results"]] as const)
      test(`skip link to #${to}: it is no step for Back, which takes back the filter that was chosen after it (${device}, ${lang})`, async ({ page }) => {
        const { path, skips, filters, autumn, show } = LANGS[lang];
        await page.setViewportSize(size);
        await page.goto(path, { waitUntil: "networkidle" });
        const courses = () => page.locator("[data-card-link]").evaluateAll((all) => all.map((a) => a.getAttribute("href")));
        const all = await courses();
        const title = await page.locator("#list-title").innerText();
        await page.getByRole("link", { name: skips[to] }).press("Enter");
        await expect(page.locator(`#${to}`)).toBeFocused();
        await page.keyboard.press("Tab");
        expect(await page.evaluate((id) => !!document.activeElement?.closest(`#${id}`), to)).toBe(true);
        const onPhone = device === "phone";
        if (onPhone) await page.getByRole("button", { name: filters, exact: true }).click();
        const box = (onPhone ? page.getByRole("dialog", { name: filters }) : page).getByRole("checkbox", { name: autumn });
        await box.check();
        await expect(page).toHaveURL(/period=autumn/);
        if (onPhone) await page.getByRole("dialog").getByRole("button", { name: show }).click();
        await expect.poll(courses).not.toEqual(all);
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect.poll(courses).toEqual(all);
        await expect(page.locator("#list-title")).toHaveText(title);
        if (onPhone) await page.getByRole("button", { name: filters, exact: true }).click();
        await expect(box).not.toBeChecked();
      });

  test("skip link: a press for a new tab stays the browser's, and without scripts it is a link to main", async ({ page, browser }) => {
    await page.goto("/about", { waitUntil: "networkidle" });
    const link = page.getByRole("link", { name: "Skip to content" });
    await link.focus();
    const tab = page.context().waitForEvent("page");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(await tab).toHaveURL(/\/about#main$/);
    await expect(link).toBeFocused();
    const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    await plain.goto("/about");
    await plain.keyboard.press("Tab");
    await plain.keyboard.press("Enter");
    await expect(plain).toHaveURL(/\/about#main$/);
    await expect(plain.locator("main")).toBeFocused();
    await plain.context().close();
  });

  for (const url of J1) {
    test(`every Tab stop shows a focus ring, nothing traps, focus stays on screen: ${url}`, async ({ page }) => {
      // Not only "load": a course's similar courses are drawn up to 0.3 s after it and push the footer, and the focus in it, down.
      await page.goto(url, { waitUntil: "networkidle" });
      if (url === "/plan") await expect(page.getByRole("button", { name: "Start from this" })).toBeVisible(); // the planner comes after the page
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

  test("in a menu the row the keys are on shows a focus ring, beside its button and in a sheet", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("saved", '["00105","00101"]'));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/saved", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "More for 00105" }).focus();
      await page.keyboard.press("Enter");
      const rows = page.locator("[role=menuitem], [role=menuitemradio], [role=dialog] button, [role=dialog] a");
      await expect(rows.first()).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await expect.poll(() => page.evaluate(() => ((s) => `${s.outlineStyle} ${s.outlineWidth}`)(getComputedStyle(document.activeElement!))), `${width} px`).toBe("solid 2px");
      expect(await rows.evaluateAll((all) => all.includes(document.activeElement as HTMLElement)), `${width} px: the focus is on a row`).toBe(true);
    }
  });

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

  test("plan: a course's menu works from the keyboard, and Escape gives the focus back", async ({ page }) => {
    await templatePlan(page);
    const menu = dots(page, "00101", A);
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test("plan: every Tab stop shows a focus ring and has a name, nothing traps", async ({ page }) => {
    await templatePlan(page);
    await checked(page);
    const problems: string[] = [];
    for (let i = 0; i < 120; i++) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || el === document.documentElement) return null;
        const cs = getComputedStyle(el);
        const over = getComputedStyle(el, "::after");
        const ring = (s: CSSStyleDeclaration) => s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2;
        const name = (el.getAttribute("aria-label") || el.textContent || "").trim();
        return { name, ok: !!name && (ring(cs) || (over.position === "absolute" && ring(over))) };
      });
      if (!stop) return expect(problems).toEqual([]);
      if (!stop.ok) problems.push(stop.name || "no name");
    }
    throw new Error("more than 120 Tab stops: a trap or an endless list");
  });

  test("plan: Move announces and keeps the focus on the course (live region)", async ({ page }) => {
    await templatePlan(page);
    await dots(page, "00700", A).click();
    await page.getByRole("menuitem", { name: "Move to another semester" }).click();
    await page.getByRole("menuitemradio", { disabled: false, checked: false }).first().click();
    await expect(message(page)).toContainText(/00700 moved/);
    await expect(message(page)).toHaveAttribute("aria-live", "polite");
    await expect(dots(page, "00700")).toBeFocused();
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
    await page.getByRole("tab", { name: "Timetable" }).click();
    const week = page.locator("table").first();
    await expect(week).toBeVisible();
    expect(await week.evaluate((e) => !!(e.querySelector("caption")?.textContent?.trim() || e.getAttribute("aria-label") || e.getAttribute("aria-labelledby")))).toBe(true);
  });

  test("clashes and issues are never colour alone: a word and a shape come with them", async ({ page }) => {
    await templatePlan(page);
    await expect(card(page, "00700", A)).toContainText("Mon 8–12 is taken twice");
    await expect(checks(page).getByRole("status")).toContainText("2 problems"); // how many of each kind, in words
    await expect(card(page, "00700", A).locator("p", { hasText: "is taken twice" }).locator("svg")).toBeVisible(); // a mark beside the words
    await page.getByRole("tab", { name: "Timetable" }).click();
    await expect(page.getByRole("table").first().getByRole("img", { name: "Problem" }).first()).toBeVisible(); // the week says it
  });

  test("planner checks announce their count politely", async ({ page }) => {
    await templatePlan(page);
    await expect(checks(page).getByRole("status")).toBeAttached();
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
    await checked(page); // the grey shapes are gone: they only wait, and nothing in them moves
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
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `plan at ${width}`).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "Open timetable" }).first().click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `timetable at ${width}`).toBeLessThanOrEqual(0);
    });
  }
});
