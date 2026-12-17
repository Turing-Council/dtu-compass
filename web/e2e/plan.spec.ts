import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const DOWN = `http://localhost:${PORTS.downWeb}`;
const API = `http://localhost:${PORTS.api}`;
async function streamText(stream: NodeJS.ReadableStream): Promise<string> {
  let out = "";
  for await (const chunk of stream) out += chunk.toString();
  return out;
}
const checks = (page: Page) => page.getByRole("complementary", { name: "Checks" });

async function fromTemplate(page: Page) {
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "Start a plan" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Programme", exact: true })).toHaveValue("bsc-example-2026"); // list_templates answered
  await page.getByRole("button", { name: "Preview" }).first().click();
  await expect(page.getByRole("heading", { name: "Example BSc, first year" })).toBeVisible();
  await page.getByRole("button", { name: "Add as new plan" }).click();
  await expect(page.getByText("Saved in this browser only.")).toBeVisible(); // PLAN-01
  // Focus lands on the new plan's name, so keyboard and screen-reader users start there.
  await expect(page.getByRole("heading", { level: 2, name: "Example BSc, first year" })).toBeFocused();
}

test.describe("planner", () => {
  test("template → fix the clash → export a link → import it in a fresh browser", async ({ page, browser }) => {
    await fromTemplate(page);
    await expect(page.getByRole("textbox", { name: "Plan name" })).toHaveValue("Example BSc, first year");
    // The suggested elective is dashed and says so; the 26-week course shows in autumn and spring (ADR-003).
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).toContainText("Suggested");
    await expect(page.getByRole("button", { name: /^Edit 00120/ })).toHaveCount(2);
    await expect(page.getByText(/continues in Spring/)).toBeVisible();

    await expect(checks(page).getByText(/^00700 clashes with 00101 in the weekly timetable \(E1A, Autumn \d{4}\)\.$/)).toBeVisible(); // the check's own facts: slot and term
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).toContainText("Clash · E1A"); // both cards say it, with the slot
    await expect(page.getByRole("button", { name: /^Edit 00101/ })).toContainText("Clash · E1A");
    await expect(page.getByText("1 schedule clash", { exact: true })).toBeVisible(); // the header pill counts the pair once
    await expect(page.locator("[data-term] > svg path")).toHaveCount(1); // one decorative curve for the pair
    await checks(page).getByRole("button", { name: /^Apply fix: move 00700 to Spring/ }).click();
    await expect(checks(page).getByText(/clashes with/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Edit 00700/ })).not.toContainText("Clash");
    await expect(page.getByText("No schedule clashes", { exact: true })).toBeVisible();
    await expect(page.locator("[data-term] > svg path")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

    await page.getByRole("button", { name: "Copy link" }).click();
    const link = await page.getByRole("textbox", { name: "Plan link" }).inputValue();
    expect(link).toMatch(/\/plan\/import#v1\.[\w-]+$/);

    // ACC-01: a fresh browser previews the plan and adds it; nothing is overwritten.
    const other = await browser.newContext();
    const fresh = await other.newPage();
    await fresh.goto(link);
    await expect(fresh.getByText("This plan came from a link or file.")).toBeVisible();
    await expect(fresh.getByRole("heading", { name: "Example BSc, first year" })).toBeVisible();
    await expect(fresh.getByText("6 courses over")).toBeVisible();
    await fresh.getByRole("button", { name: "Add as new plan" }).click();
    await expect(fresh).toHaveURL(/\/plan$/);
    await expect(fresh.getByRole("textbox", { name: "Plan name" })).toHaveValue("Example BSc, first year");
    await expect(fresh.getByRole("button", { name: /^Edit 00700/ })).not.toContainText("Clash");
    await other.close();
  });

  test("only a card just added animates in; never on load", async ({ page }) => {
    // Mark every card the board animates (WAAPI), so the check doesn't race the 200 ms animation.
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<Element["animate"]>) {
        if (this.matches("li[data-card]")) this.setAttribute("data-entered", "");
        return animate.apply(this, args);
      };
    });
    await fromTemplate(page);
    const entered = page.locator("li[data-card][data-entered]");
    await expect(entered).toHaveCount(0);
    const firstTerm = page.locator("[data-term]").first();
    await firstTerm.getByRole("button", { name: /^Add course to/ }).click();
    await page.getByRole("combobox", { name: /^Add course to/ }).fill("algo");
    await page.getByRole("option", { name: /00110/ }).click(); // not on the template (00105 is)
    await expect(entered).toHaveCount(1);
    await expect(entered).toContainText("00110");
    await page.reload();
    await expect(page.getByRole("button", { name: /^Edit 00110/ })).toBeVisible();
    await expect(entered).toHaveCount(0);
  });

  test("undo, redo and restore a version; kept on reload", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("textbox", { name: "Plan name" }).fill("Undo test");
    await page.getByRole("button", { name: "Start blank" }).click();
    const firstTerm = page.locator("[data-term]").first();
    await firstTerm.getByRole("button", { name: /^Add course to/ }).click();
    await page.getByRole("combobox", { name: /^Add course to/ }).fill("algo");
    await page.getByRole("option", { name: /00105/ }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();

    // Status and private grade, then restore version 1 from the history (a new version: nothing is lost).
    await page.getByRole("button", { name: /^Edit 00105/ }).click();
    await page.getByRole("combobox", { name: "Status" }).selectOption("passed");
    await page.getByRole("combobox", { name: "Grade (private)" }).selectOption("12");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toContainText("Passed · 12");
    await page.reload();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toContainText("Passed · 12");
    await page.getByRole("button", { name: "History" }).click();
    await page.getByRole("button", { name: "Restore" }).last().click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
  });

  test("Move to… moves a course without dragging; Fill this term suggests courses", async ({ page, request }) => {
    await fromTemplate(page);
    await page.getByRole("button", { name: /^Edit 00102/ }).click();
    const move = page.getByRole("combobox", { name: "Move to…" });
    const spring = await move.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).find((v) => v.endsWith("-spring")));
    await move.selectOption(spring!);
    await page.getByRole("button", { name: "Move", exact: true }).click();
    const moved = page.locator("[data-term$=spring]").first().getByRole("button", { name: /^Edit 00102/ });
    await expect(moved).toBeVisible();
    await expect(moved).toBeFocused(); // focus follows the card (UX-01)
    await expect(page.getByText(/^Moved 00102 to Spring \d{4}\.$/)).toBeAttached(); // and the live region says so
    await moved.click();
    await page.getByRole("button", { name: "Remove 00102" }).click();
    await expect(page.locator("[data-term$=spring]").first().getByRole("heading", { level: 3 })).toBeFocused();
    await expect(page.getByText("Removed 00102.")).toBeAttached();
    const seen = ((await (await request.get(`${API}/__calls?keep`)).json()) as string[]).length; // ?keep: parallel tests share this log, so none of them clears it
    await page.locator("[data-term$=autumn]").first().getByRole("button", { name: "Fill this term" }).click();
    await expect(page.getByText(/^Suggestions for Autumn/)).toBeVisible();
    // SRCH-04 / PLAN-07: the plan goes with the call, and the API does the fitting (no client-side slot list).
    // Only the fill call carries a plan; a course page elsewhere sends a bare basket. The call can land after the panel shows, so poll.
    let recommend: string[] = [];
    await expect(async () => {
      const calls: string[] = ((await (await request.get(`${API}/__calls?keep`)).json()) as string[]).slice(seen);
      recommend = calls.filter((c) => c.startsWith("/api/v1/recommend_courses ") && c.includes('"plan_json"'));
      expect(recommend).toHaveLength(1);
    }).toPass();
    const sent = JSON.parse(recommend[0].slice("/api/v1/recommend_courses ".length));
    expect(sent.filter.fits_terms).toEqual([expect.stringMatching(/^\d{4}-autumn$/)]);
    expect(sent.filter.prereqs_met).toBe(true);
    expect(sent.filter.exclude_slots).toBeUndefined();
    expect(sent.filter.periods).toBeUndefined();
    expect(sent.plan_json.items.length).toBeGreaterThan(0);
    expect(sent.plan_json.items[0].grade).toBeUndefined(); // grades never leave the browser
    await expect(page.getByText(/prerequisites met/)).toBeVisible(); // the hint no longer tells students to check them
    await expect(page.getByText(/Rating \d\.\d\/5 \(\d+\)|No rating yet/).first()).toBeVisible(); // the same numbers as a search row
    await page.getByRole("button", { name: /^Add 009/ }).first().click();
    await expect(page.getByRole("button", { name: /^Edit 009/ }).first()).toBeVisible();
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const)
    test(`a mouse drags a card to another term: the same move as Move to…, kept on reload; Escape puts it back (PLAN-02, ${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await fromTemplate(page);
      const card = page.getByRole("button", { name: /^Edit 00102/ });
      const jan = page.locator("[data-term$='-jan']").first();
      // Press on the card, pass the 4 px threshold, then travel to the January column beside it.
      async function lift() {
        await card.evaluate((el) => el.scrollIntoView({ block: "center" })); // mid-screen, so auto-scroll stays off
        const from = (await card.boundingBox())!;
        const to = (await jan.boundingBox())!;
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2, { steps: 3 });
        await expect(page.getByText(/^Picked up 00102\./)).toBeAttached(); // announced
        await page.mouse.move(to.x + to.width / 2, from.y + from.height / 2, { steps: 10 });
        await expect(jan).toHaveAttribute("data-drop", "");
        return from;
      }

      // Escape cancels: the card goes back, nothing moves, and letting go afterwards doesn't open it.
      // Released over the card's own spot, which would click it: the release is swallowed.
      const from = await lift();
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-dragged]")).toHaveCount(0); // back in place and hittable again
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2, { steps: 5 });
      await page.mouse.up();
      await expect(page.getByText(/^00102 is back in Autumn \d{4}\.$/)).toBeAttached();
      await expect(jan.getByRole("button", { name: /^Edit 00102/ })).toHaveCount(0);
      await expect(page.locator("[data-term$=autumn]").first().getByRole("button", { name: /^Edit 00102/ })).toHaveAttribute("aria-expanded", "false");

      // Dropped on January: moved, announced, focus follows it, the card isn't opened by the release, and it's saved.
      await lift();
      await page.mouse.up();
      const moved = jan.getByRole("button", { name: /^Edit 00102/ });
      await expect(moved).toBeVisible();
      await expect(moved).toBeFocused();
      await expect(moved).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByText(/^Moved 00102 to January \d{4}\.$/)).toBeAttached();
      await expect(page.locator("[data-dragging], [data-dragged], [data-drop]")).toHaveCount(0);
      await page.reload();
      await expect(page.locator("[data-term$='-jan']").first().getByRole("button", { name: /^Edit 00102/ })).toBeVisible();

      // A plain click still opens the card (no drag below the threshold).
      await page.locator("[data-term$='-jan']").first().getByRole("button", { name: /^Edit 00102/ }).click();
      await expect(page.getByRole("combobox", { name: "Move to…" })).toBeVisible();
    });

  test("phones get a per-day list instead of the week grid, with clashes in words (UX-02)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await fromTemplate(page);
    // The plan's settings fold away on phones.
    await expect(page.getByRole("textbox", { name: "Plan name" })).toBeHidden();
    await page.getByRole("button", { name: /^Plan options/ }).click();
    await expect(page.getByRole("textbox", { name: "Plan name" })).toBeVisible();
    await page.getByRole("button", { name: "Week" }).first().click();
    await expect(page.getByRole("table")).toBeHidden();
    await expect(page.getByText(/8–12 · 00101, 00700 · Clash/).last()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a course with alternative schedules clashes only when none is free; the week shows the others (#96)", async ({ page }) => {
    await page.goto("/plan");
    // 00101 has E1A: scheme A of 00115 (E1A, E2A) overlaps it, scheme B (E3A, E4A) is free. The alternatives come
    // first in the plan on purpose: the week must not hatch Mon 8-12 because the first scheme was taken in order.
    await page.getByRole("textbox", { name: "Plan link, plan JSON or studieplan text" }).fill("00115 Mathematics 1 (two schedules)\n00101 Introduction to Programming");
    await page.getByRole("button", { name: "Preview" }).last().click();
    await page.getByRole("button", { name: "Add as new plan" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00115/ })).toBeVisible();
    await expect(checks(page).getByText(/clashes with/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Edit 00115/ })).not.toContainText("Clash");
    await page.getByRole("button", { name: "Week" }).first().click();
    await expect(page.getByRole("table").getByText("or 00115")).toBeVisible(); // scheme A's free cell, dashed
    await expect(page.getByText("Clash", { exact: true })).toHaveCount(0);
  });

  test("import from a studieplan paste adds a new plan after a preview", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("textbox", { name: "Plan link, plan JSON or studieplan text" }).fill("00101 Introduction to Programming\n00102 Discrete Mathematics");
    await page.getByRole("button", { name: "Preview" }).last().click();
    await expect(page.getByText("2 courses over 1 term", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Add as new plan" }).click();
    await expect(page.getByRole("button", { name: /^Edit 00101/ })).toBeVisible();
  });

  test("a corrupt store is backed up, never lost; a bad import link says so", async ({ page }) => {
    // Set before the page's own scripts run: writing it after goto raced the planner's hydration, which saves its own store over it.
    // (It runs on every load in this test, including the later /plan/import goto, which doesn't read the store.)
    await page.addInitScript(() => localStorage.setItem("plans", "{oops"));
    await page.goto("/plan");
    await expect(page.getByText("We couldn't read the plans saved in this browser.")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("plans-backup"))).toBe("{oops");
    await page.goto("/plan/import#v1.garbage!");
    await expect(page.getByText("This link has no plan in it.")).toBeVisible();
  });

  test("the summer switch, a keyboard-opened Add panel that doesn't animate, and a Move under reduced motion (T7, T11, T2)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/plan");
    await page.getByRole("button", { name: "Start blank" }).click();
    // "Show July and August" is a switch now (it was a pressed button).
    const summer = page.getByRole("switch", { name: "Show July and August" });
    await expect(summer).not.toBeChecked();
    await expect(page.locator("[data-term$='-jul']")).toHaveCount(0);
    await summer.click();
    await expect(summer).toBeChecked();
    await expect(page.locator("[data-term$='-jul']").first()).toBeAttached();
    await summer.click();
    await expect(page.locator("[data-term$='-jul']")).toHaveCount(0);

    // Opened from the keyboard, the Add panel just appears: no entry animation on it or on its field.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const firstTerm = page.locator("[data-term]").first();
    await firstTerm.getByRole("button", { name: /^Add course to/ }).focus();
    await page.keyboard.press("Enter");
    const search = page.getByRole("combobox", { name: /^Add course to/ });
    await expect(search).toBeFocused();
    expect(await search.evaluate((el) => el.closest(".bg-popover")!.getAnimations({ subtree: true }).length)).toBe(0);
    await search.fill("algo");
    await page.getByRole("option", { name: /00105/ }).click();

    // Reduced motion: Move still moves the card and focus follows it; nothing glides.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: /^Edit 00105/ }).click();
    const move = page.getByRole("combobox", { name: "Move to…" });
    const next = await move.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).find((v) => v.endsWith("-jan")));
    await move.selectOption(next!);
    await page.getByRole("button", { name: "Move", exact: true }).click();
    const moved = page.locator("[data-term$='-jan']").first().getByRole("button", { name: /^Edit 00105/ });
    await expect(moved).toBeFocused();
  });

  test("Delete plan waits in the More menu (New plan stays out) and is hold to confirm; a keyboard-opened menu just appears (T9, T12, T17)", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("textbox", { name: "Plan name" }).fill("Doomed");
    await page.getByRole("button", { name: "Start blank" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Doomed" })).toBeFocused();
    await expect(page.getByRole("button", { name: "+ New plan" })).toBeVisible(); // a core action: never in the menu
    await page.getByRole("button", { name: "More", exact: true }).focus();
    await page.keyboard.press("Enter");
    const hold = page.getByRole("button", { name: "Hold to delete plan" });
    await expect(hold).toBeVisible();
    expect(await hold.evaluate((el) => el.closest("[popover]")!.getAnimations().length)).toBe(0);
    await expect(hold).toHaveAccessibleDescription("Delete “Doomed” from this browser? This can't be undone.");
    await hold.click(); // a short press is not a delete
    await expect(page.getByRole("heading", { level: 2, name: "Doomed" })).toBeVisible();

    // Reduced motion still holds (the fill is JS-timed), and the delete still happens.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await hold.hover();
    await page.mouse.down();
    await expect(page.getByRole("heading", { name: "Start a plan" })).toBeVisible({ timeout: 5000 }); // held until it fires
    await page.mouse.up();
    // Focus goes to the start card's heading: not <body>, and not a field a held Enter's key repeat would type into.
    await expect(page.getByRole("heading", { name: "Start a plan" })).toBeFocused();
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem("plans"))) ?? "{}").plans).toEqual([]);
  });

  test("Move to a term far down the page: focus follows the card, which is brought into view (UX-01)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto("/plan");
    await page.getByRole("button", { name: "Start blank" }).click();
    await page.locator("[data-term]").first().getByRole("button", { name: /^Add course to/ }).click();
    await page.getByRole("combobox", { name: /^Add course to/ }).fill("algo");
    await page.getByRole("option", { name: /00105/ }).click();
    await page.getByRole("button", { name: /^Edit 00105/ }).click();
    const move = page.getByRole("combobox", { name: "Move to…" });
    const last = await move.locator("option").evaluateAll((os) => (os.at(-1) as HTMLOptionElement).value);
    await move.selectOption(last);
    await page.getByRole("button", { name: "Move", exact: true }).click();
    const moved = page.locator(`[data-term="${last}"]`).getByRole("button", { name: /^Edit 00105/ });
    await expect(moved).toBeFocused();
    await expect(moved).toBeInViewport();
  });

  test("API down: the plan stays editable and the checks say they are paused", async ({ page }) => {
    await page.goto(`${DOWN}/plan`);
    await expect(page.getByText("Checks paused").first()).toBeVisible(); // template list unavailable: the card stays, with the paused message
    await expect(page.getByRole("heading", { name: "From my programme" })).toBeVisible();
    await page.getByRole("button", { name: "Start blank" }).click();
    await expect(checks(page).getByText(/^Checks paused: the server can't be reached/)).toBeVisible();
    await page.getByRole("button", { name: "Add a semester" }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled(); // view changes aren't plan versions
  });

  test("no approved templates: the template card is left out, blank and import lead, and nothing moves while the list loads", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let answered!: () => void;
    const listed = new Promise<void>((resolve) => (answered = resolve));
    await page.route(
      (u) => u.pathname === "/plan",
      async (route) => {
        if (route.request().method() !== "POST") return route.continue(); // the page itself; the POST is the list_templates server action
        await held; // the list stays loading until the test has looked
        await route.continue();
        answered();
      },
    );
    await page.goto(`http://localhost:${PORTS.noTemplatesWeb}/plan`);
    await expect(page.getByRole("heading", { name: "Start a plan" })).toBeVisible();
    const blank = page.getByRole("heading", { name: "Start blank" });
    await expect(blank).toBeVisible();
    expect(await page.getByRole("heading", { name: "From my programme" }).count()).toBe(0); // one look, no retry: not while the list is still loading
    const before = await blank.boundingBox();
    release();
    await listed;
    await page.waitForTimeout(500); // the answer is rendered
    await expect(page.getByRole("heading", { name: "From my programme" })).toHaveCount(0);
    expect(await blank.boundingBox()).toEqual(before); // the empty case never moves
    await expect(page.getByRole("button", { name: "Start blank" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Import" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "From my programme" })).toHaveCount(0);
    await expect(page.getByText("No programme templates yet")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Plan with your AI assistant" })).toHaveAttribute("href", "/connect"); // the secondary assistant link stays
  });

  test("course page: Add to plan, then ✓ on chips, all in the browser", async ({ page, request }) => {
    const html = await (await request.get("/course/00110")).text();
    expect(html).not.toContain("[data-plan-chip="); // the cached page never carries plan state (§4.6): no ✓ rules
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Plan" })).toHaveValue("new");
    await expect(page.getByRole("combobox", { name: "Term" })).toHaveValue(/spring$/); // next term it's offered in
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Added to My plan.")).toBeVisible();
    await page.goto("/course/00110");
    const chip = page.locator('[data-plan-chip="00105"]').first();
    await expect.poll(() => chip.evaluate((el) => getComputedStyle(el, "::after").content)).toBe('"✓ in your plan"');
    await page.goto("/plan");
    await expect(page.getByRole("button", { name: /^Edit 00105/ })).toBeVisible();
  });

  test("grades never leave the browser: not in checks, links or a default download", async ({ page }) => {
    const bodies: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST") bodies.push(r.postData() ?? "");
    });
    await fromTemplate(page);
    await page.getByRole("button", { name: /^Edit 00101/ }).click();
    await page.getByRole("combobox", { name: "Status" }).selectOption("passed");
    await page.getByRole("combobox", { name: "Grade (private)" }).selectOption("12");
    await expect(page.getByRole("button", { name: /^Edit 00101/ })).toContainText("Passed · 12");
    await expect(checks(page).getByText("Checking…")).toHaveCount(0);
    await page.getByRole("button", { name: "Copy link" }).click();
    const link = await page.getByRole("textbox", { name: "Plan link" }).inputValue();
    expect(bodies.length).toBeGreaterThan(0);
    for (const b of bodies) expect(b).not.toMatch(/"grade"/);
    const inLink = await page.evaluate(async (l) => {
      const b64 = l.split("#v1.")[1].replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).text();
    }, link);
    expect(inLink).toContain("00101");
    expect(inLink).not.toContain("grade");
    const [plain] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download JSON" }).click()]);
    expect(await streamText(await plain.createReadStream())).not.toContain("grade");
  });

  test("plans from a newer version are never written over, here or from a course page", async ({ page }) => {
    const future = JSON.stringify({ v: 2, plans: [{ id: "x", future: true }] });
    await page.goto("/plan");
    await page.evaluate((v) => localStorage.setItem("plans", v), future);
    await page.reload();
    await expect(page.getByText("These plans were saved by a newer version").first()).toBeVisible();
    await page.getByRole("button", { name: "Start blank" }).click();
    expect(await page.evaluate(() => localStorage.getItem("plans"))).toBe(future);
    await page.goto("/course/00105");
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "newer version" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("plans"))).toBe(future);
  });

  test("every issue names its courses in Danish too, from the check's structured facts (#83)", async ({ page }) => {
    const item = (item_id: string, code: string) => ({ item_id, code, start_term: "2027-autumn", status: "planned" });
    const plan = { title: "Dansk", start_term: "2027-autumn", ects_target: 30, items: [item("a", "00101"), item("b", "00700"), item("c", "00110")] };
    const store = { v: 1, active: "p1", plans: [{ id: "p1", versions: [{ plan, label: "seed", at: 1 }], cursor: 0 }] };
    await page.addInitScript((value) => localStorage.setItem("plans", value), JSON.stringify(store));
    await page.goto("/da/plan");
    await expect(page.getByText(/^00700 er i konflikt med 00101 i ugeskemaet \(E1A, Efterår 2027\)\.$/)).toBeVisible();
    await expect(page.locator('[data-tour="plan-checks"]').getByText("00110 kræver 00105 i en tidligere periode (obligatorisk forudsætning).")).toBeVisible();
    await expect(page.getByText(/ECTS planlagt, dit mål er 30\./)).toBeVisible();
    await expect(page.getByText(/needs 00105|clashes with/)).toHaveCount(0); // no English `message` leaks into the Danish page
  });

  test("Danish planner", async ({ page }) => {
    await page.goto("/da/plan");
    await expect(page.getByRole("heading", { level: 1, name: "Studieplanlægger" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start en plan" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Planlæg med din AI-assistent" })).toHaveAttribute("href", "/da/connect");
  });
});
