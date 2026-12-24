// WCAG 2.2 AA scan of every journey-J1 page, the info pages, /da, the styleguide and the error states, in light and dark (UX-01, issues #67, #100). Serious and critical axe
// violations fail CI; lower impacts are listed in docs/a11y/j1-audit.md. Axe can't judge everything (focus order,
// whether an alt text means anything, reading order): e2e/a11y-keyboard.spec.ts covers what it can't.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { linkOf, nameOf } from "./plan-helpers";
import { dots, openYear1, YEAR, YEAR1 } from "./plan-page";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
// `A11Y_ALL=1 pnpm exec playwright test e2e/a11y.spec.ts` also fails on moderate and minor findings (the audit's view).
const BLOCKING = new Set(process.env.A11Y_ALL ? ["minor", "moderate", "serious", "critical"] : ["serious", "critical"]);

async function scan(page: Page, label: string, leaveOut?: string) {
  // Scan the settled page: the `reveal` stagger fades tiles in, and axe reads a half-faded tile as low contrast.
  // Scroll-driven animations (the edge-fade masks) follow scroll position, not time, so they never finish: skip them.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity || a.timeline !== document.timeline),
  );
  const axe = new AxeBuilder({ page }).withTags(TAGS);
  if (leaveOut) axe.exclude(leaveOut);
  const { violations } = await axe.analyze();
  const blocking = violations.filter((v) => BLOCKING.has(v.impact ?? ""));
  const detail = blocking.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n${v.nodes
        .slice(0, 4)
        .map((n) => `    ${n.target.join(" ")}\n      ${n.failureSummary?.replace(/\s+/g, " ")}`)
        .join("\n")}`,
  );
  expect(detail.join("\n"), label).toBe(""); // a string, so a failure lists rules and nodes, not axe's whole result
}

/** Opens `url` with these courses saved in the browser, and waits for them. */
async function compareSaved(page: Page, url: string, codes = ["00105", "00101"]) {
  await page.addInitScript((list) => localStorage.setItem("saved", list), JSON.stringify(codes));
  await page.goto(url, { waitUntil: "networkidle" });
}

async function templatePlan(page: Page, prefix = "") {
  await openYear1(page, prefix);
  await expect(page.getByText(prefix ? /To kurser på samme tid/ : /Two courses at the same time/).first()).toBeVisible();
}

const DOWN = `http://localhost:${PORTS.downWeb}`;
const UNAVAILABLE = "DTU Compass is not available right now";

/** Opens a page and checks it is the intended state (its h1), so a mock change can't make a case scan some other page. */
async function reach(page: Page, url: string, heading: string | RegExp) {
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

const signIn = (p: Page) => p.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);

/** The overview of a course: "Similar courses" comes after the rest and fades in, so scan when it is there. */
async function overview(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("#similar")).toBeVisible();
}

const PAGES: { name: string; run: (page: Page) => Promise<unknown> }[] = [
  { name: "home", run: (p) => p.goto("/") },
  {
    name: "home, results",
    run: async (p) => {
      await p.goto("/");
      await p.getByRole("combobox", { name: "Search courses" }).fill("algorithms");
      await expect(p.getByRole("option", { name: /00105/ })).toBeVisible();
    },
  },
  { name: "search", run: (p) => p.goto("/search?q=algorithms") },
  { name: "search, no results", run: (p) => p.goto("/search?q=nothing-matches") },
  { name: "course", run: (p) => overview(p, "/course/00105") },
  { name: "course (da)", run: (p) => overview(p, "/da/course/00105") },
  { name: "course, evaluations", run: (p) => p.goto("/course/00105/evaluations") },
  { name: "course, prerequisites", run: (p) => p.goto("/course/00701/prerequisites") },
  { name: "course, official text", run: (p) => p.goto("/course/00105/official") },
  { name: "course, no longer offered", run: (p) => overview(p, "/course/00100") },
  { name: "course, too few to say (da)", run: (p) => overview(p, "/da/course/00999") },
  { name: "course, pass/fail", run: (p) => overview(p, "/course/00700") },
  { name: "compare", run: (p) => reach(p, "/compare?c=00105,00110,00450,00700", "Compare courses") },
  { name: "compare (da)", run: (p) => reach(p, "/da/compare?c=00105,00110", "Sammenlign kurser") },
  { name: "compare, one course", run: (p) => reach(p, "/compare?c=00105", "Compare courses") },
  { name: "compare, unknown code", run: (p) => reach(p, "/compare?c=00105,00199", "Compare courses") },
  { name: "compare, overlap and only what differs", run: (p) => reach(p, "/compare?c=00120,00115&differs=1", "Compare courses") },
  { name: "compare, nothing chosen", run: (p) => compareSaved(p, "/compare") },
  { name: "compare, adding a course", run: async (p) => {
      await compareSaved(p, "/compare?c=00105");
      await p.getByRole("main").getByRole("button", { name: "Add a course" }).first().click();
      await p.getByRole("combobox", { name: "Course code or name" }).fill("algorithms");
      await expect(p.getByRole("option").first()).toBeVisible();
    },
  },
  { name: "saved", run: async (p) => {
      await compareSaved(p, "/saved", ["00105", "00700", "00999", "00199"]);
      await expect(p.getByRole("heading", { name: "3 courses" })).toBeVisible();
      await p.getByRole("button", { name: "More for 00105" }).click();
      await p.getByRole("menuitem", { name: "Compare" }).click();
      await expect(p.getByRole("region", { name: "Compare" })).toBeVisible();
    },
  },
  { name: "saved, nothing yet", run: (p) => reach(p, "/saved", "Saved courses") },
  { name: "explore", run: (p) => p.goto("/search") },
  { name: "explore, more like this", run: (p) => p.goto("/search?like=00105&like=00199&not=00110") },
  { name: "explore, filters leave nothing", run: (p) => p.goto("/search?q=algorithms&level=MSc&period=autumn") },
  { name: "explore, a filter that is not valid", run: (p) => p.goto("/search?q=algorithms&level=XX") },
  { name: "explore, no similar courses now", run: (p) => p.goto("/search?like=00701") },
  {
    name: "plan, first visit",
    run: async (p) => {
      await p.goto("/plan");
      await expect(p.getByRole("button", { name: "Start from this" })).toBeVisible();
    },
  },
  {
    name: "plan import, a text we can't read (da)",
    run: async (p) => {
      await p.goto("/da/plan/import");
      await p.getByRole("textbox", { name: /^Planlink/ }).fill("Hej");
      await p.getByRole("button", { name: "Vis min plan" }).click();
      await expect(p.getByText(/^Vi kan ikke læse det her som en plan/)).toBeVisible();
    },
  },
  {
    name: "plan import, preview",
    run: async (p) => {
      await p.goto("/plan/import");
      await p.getByRole("textbox", { name: /^Plan link/ }).fill("00101 Autumn 2026\n00700 and 00102");
      await p.getByRole("button", { name: "Show my plan" }).click();
      await expect(p.getByRole("heading", { level: 1, name: "Is this your plan?" })).toBeVisible();
      await expect(p.getByText("Checking the plan…")).toBeHidden();
    },
  },
  {
    name: "shared plan",
    run: async (p) => {
      await p.goto(linkOf(YEAR1));
      await expect(p.getByText("View only")).toBeVisible();
      await expect(p.getByText("Mon 8–12 is taken twice").first()).toBeVisible(); // the plan is checked
    },
  },
  { name: "plan with a clash", run: (p) => templatePlan(p) },
  {
    name: "plan, timetable",
    run: async (p) => {
      await templatePlan(p);
      await p.getByRole("tab", { name: "Timetable" }).click();
      await expect(p.getByRole("table", { name: `Your week in autumn ${YEAR}` })).toBeVisible();
    },
  },
  { name: "connect", run: (p) => p.goto("/connect") },
  {
    name: "connect, with my plans",
    run: async (p) => {
      await p.goto("/connect?client=codex&access=plans");
      await expect(p.getByText("Sign in on this site first")).toBeVisible();
    },
  },
  {
    name: "account, signed in",
    run: async (p) => {
      await signIn(p);
      await reach(p, "/account", "Account");
      await expect(p.getByRole("button", { name: "Revoke Claude Code on my laptop" })).toBeVisible(); // the token list has loaded
    },
  },
  {
    name: "account, new token",
    run: async (p) => {
      await signIn(p);
      await p.goto("/account");
      await p.getByRole("button", { name: "New token" }).click();
      await expect(p.getByRole("dialog", { name: "New token" })).toBeVisible();
    },
  },
  {
    name: "approvals, signed in",
    run: async (p) => {
      await signIn(p);
      await reach(p, "/approvals", "Approvals");
      await expect(p.getByRole("button", { name: "Hold to delete" })).toBeVisible();
    },
  },
  {
    name: "my plans, with one of this browser",
    run: async (p) => {
      await signIn(p);
      await p.addInitScript(() => localStorage.setItem("plans", JSON.stringify({ v: 1, active: "a", plans: [{ id: "a", versions: [{ plan: { title: "Mine", programme: null, start_term: "2027-autumn", ects_target: 30, items: [] }, label: "x", at: 0 }], cursor: 0 }] })));
      await reach(p, "/plans", "My plans");
      await expect(p.getByRole("button", { name: "Save to my account Mine" })).toBeVisible();
      await expect(p.getByText("7.5 ECTS, changed")).toBeVisible();
    },
  },
  {
    name: "privacy, signed in (export and delete)",
    run: async (p) => {
      await signIn(p);
      await p.goto("/privacy");
      await p.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(p.getByRole("button", { name: "Hold to delete my account" })).toBeVisible();
    },
  },
  { name: "not found", run: (p) => p.goto("/no-such-page") },
  { name: "home (da)", run: (p) => p.goto("/da") },
  { name: "search (da)", run: (p) => p.goto("/da/search?q=algorithms") },
  {
    name: "plan (da)",
    run: async (p) => {
      await p.goto("/da/plan");
      await expect(p.getByRole("button", { name: "Opret en plan" })).toBeVisible();
    },
  },
  { name: "plan with a clash (da)", run: (p) => templatePlan(p, "/da") },
  {
    name: "plan, account plan with a request",
    run: async (p) => {
      await signIn(p);
      await p.goto("/plan");
      await expect(p.getByText("A request is waiting for your yes")).toBeVisible();
    },
  },
  { name: "about", run: (p) => p.goto("/about") },
  { name: "faq", run: (p) => p.goto("/faq") },
  { name: "methodology", run: (p) => p.goto("/methodology") },
  { name: "methodology, API down", run: (p) => reach(p, `${DOWN}/methodology`, "How it’s calculated") },
  { name: "data", run: (p) => p.goto("/data") },
  { name: "privacy", run: (p) => p.goto("/privacy") },
  { name: "help", run: (p) => p.goto("/help") },
  { name: "styleguide", run: (p) => p.goto("/styleguide") },
  { name: "course not found", run: (p) => reach(p, "/course/00199", "No course 00199") },
  { name: "course not found, year", run: (p) => reach(p, "/course/00105/2019-2020", "00105 wasn’t offered in 2019–2020") },
  { name: "course not found (da)", run: (p) => reach(p, "/da/course/00199", "Intet kursus 00199") },
  { name: "unavailable (503), course", run: (p) => reach(p, `${DOWN}/course/00105`, UNAVAILABLE) },
  { name: "unavailable (503), search", run: (p) => reach(p, `${DOWN}/search?q=algorithms`, "We couldn’t load the courses") },
  // The home page has no error boundary: with the API down it renders in a degraded form, not the unavailable state.
  { name: "home, API down", run: (p) => reach(p, `${DOWN}/`, /./) },
  { name: "error, wrong API_URL", run: (p) => reach(p, `http://localhost:${PORTS.strayWeb}/course/00105`, UNAVAILABLE) },
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe, ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    // Light is the default: only "Same as device" follows the scheme.
    test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem("theme", "system")));
    test("the scans see this theme", async ({ page }) => {
      await page.goto("/about");
      expect(await page.getByRole("banner").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(scheme === "dark" ? "rgb(30, 26, 27)" : "rgb(255, 255, 255)");
    });
    for (const { name, run } of PAGES) {
      test(name, async ({ page }) => {
        await run(page);
        await scan(page, `${name} (${scheme})`);
      });
    }

    for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
      test(`what opens over the page, on a ${device}`, async ({ page }) => {
        test.slow(); // six scans
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/styleguide");
        for (const [name, shown] of [
          ["Actions", page.getByRole("menu", { name: "Example course" })],
          ["Modal", page.getByRole("dialog", { name: "Name your plan" })],
          ["Drawer", page.getByRole("dialog", { name: "Add courses" })],
          ["Confirm", page.getByRole("alertdialog")],
          ["What do you study? Choose a programme", page.getByRole("combobox", { name: "Search programmes" })],
          ["Term Choose", page.getByRole("listbox", { name: "Term" })],
        ] as const) {
          const opener = page.getByRole("button", { name, exact: true }).or(page.getByRole("combobox", { name, exact: true })).first();
          // A press before hydration does nothing: press until it opened.
          await expect(async () => {
            if (!(await shown.isVisible())) await opener.click({ timeout: 1000 });
            await expect(shown).toBeVisible({ timeout: 1000 });
          }).toPass();
          // Base UI's focus guards are hidden and take the focus on purpose: they hand it on at once.
          await scan(page, `${name}, ${width} px (${scheme})`, "[data-base-ui-focus-guard]");
          await page.keyboard.press("Escape");
          await expect(shown).toBeHidden();
        }
      });
    }

    for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
      test(`/search: what opens over the page, on a ${device}`, async ({ page }) => {
        test.slow(); // four scans
        await page.setViewportSize({ width, height: 844 });
        await page.goto("/search?like=00105&like=00700", { waitUntil: "networkidle" });
        const open = async (name: string | RegExp, shown: ReturnType<Page["getByRole"]>, close = true) => {
          await page.getByRole("button", { name }).filter({ visible: true }).first().click();
          await expect(shown).toBeVisible();
          await scan(page, `${name}, ${width} px (${scheme})`, "[data-base-ui-focus-guard]");
          if (close) await page.keyboard.press("Escape");
        };
        await open("Add a course", page.getByRole("dialog", { name: "Add a course" }));
        await open(/^More for/, page.getByRole("menuitem", { name: "Not this" }), false);
        await page.getByRole("menuitem", { name: "Compare" }).click();
        await scan(page, `compare bar, ${width} px (${scheme})`);
        await page.goto("/search?q=algorithms", { waitUntil: "networkidle" });
        await open(/^Sort by|^Best match/, page.getByRole("menuitemradio", { name: "Title, A to Z" }));
        if (width < 1024) await open("Filters", page.getByRole("dialog", { name: "Filters" }));
      });

      test(`course page, what opens over it, on a ${device}`, async ({ page }) => {
        test.slow(); // up to six scans
        await page.setViewportSize({ width, height: 844 });
        const plan = { title: "", programme: null, start_term: "2026-autumn", ects_target: 30, items: [{ item_id: "i", code: "00115", start_term: "2027-autumn", status: "planned" }] };
        await page.addInitScript((v) => localStorage.setItem("plans", v), JSON.stringify({ v: 1, active: "p", plans: [{ id: "p", cursor: 0, versions: [{ label: "", at: 1, plan }] }] }));
        await page.goto("/course/00110", { waitUntil: "networkidle" });
        const look = async (opener: string | RegExp, role: "dialog" | "menu") => {
          await page.getByRole("button", { name: opener }).filter({ visible: true }).first().click();
          const shown = page.getByRole(role).last();
          await expect(shown).toBeVisible();
          await scan(page, `${opener}, ${width} px (${scheme})`, "[data-base-ui-focus-guard]");
        };
        const close = async () => {
          await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog")).toHaveCount(0);
        };
        await look("Add to plan", "dialog");
        await close();
        await look(/Choose a term$/, "menu");
        await close();
        if (width < 1024) {
          await look("More", "menu");
          await page.getByRole("menuitem", { name: "Report a problem" }).click();
        } else await page.getByRole("button", { name: "Report a problem" }).click();
        await page.getByRole("button", { name: "Send report" }).click(); // nothing chosen: the form says so
        await expect(page.getByText("Choose what is wrong.")).toBeVisible();
        await scan(page, `report, ${width} px (${scheme})`, "[data-base-ui-focus-guard]");
        await close();
        // Saved, in compare and with a message.
        await page.getByRole("button", { name: /^Compare( 00110)?$/ }).filter({ visible: true }).first().click();
        await page.getByRole("button", { name: /^Save( 00110)?$/ }).filter({ visible: true }).first().click();
        await page.waitForTimeout(400);
        await scan(page, `saved and compared, ${width} px (${scheme})`, "[data-base-ui-focus-guard]");
      });
    }

    test("what opens over the home page", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 1200 });
      await page.goto("/");
      for (const [name, shown] of [
        ["Term", page.getByRole("dialog", { name: "Term" })],
        ["Day and time", page.getByRole("dialog", { name: "Day and time" })],
        ["Workload", page.getByRole("dialog", { name: "Workload" })],
        ["Sort by Most taken", page.getByRole("menu", { name: "Sort by" })],
        [/^More for/, page.getByRole("menu")],
      ] as const) {
        await page.getByRole("button", { name, exact: true }).first().click();
        await expect(shown).toBeVisible();
        await scan(page, `${name} (${scheme})`, "[data-base-ui-focus-guard]");
        await page.keyboard.press("Escape");
        await expect(shown).toBeHidden();
      }
    });

    test("plan on a phone", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await templatePlan(page);
      await scan(page, `plan, 375 px (${scheme})`);
      await dots(page, "00101").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await scan(page, `a course's sheet (${scheme})`, "[data-base-ui-focus-guard]");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
      await page.getByRole("button", { name: "Open timetable" }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: "Timetable" })).toBeVisible();
      await scan(page, `timetable, 375 px (${scheme})`);
    });

    for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
      test(`the planner's windows, on a ${device}`, async ({ page }) => {
        test.slow(); // seven scans
        await page.setViewportSize({ width, height: 844 });
        await templatePlan(page);
        const check = async (name: string, role: "dialog" | "alertdialog" | "menu", title: string | RegExp) => {
          const shown = page.getByRole(role, { name: title });
          await expect(shown).toBeVisible();
          await scan(page, `${name}, ${width} px (${scheme})`, "[data-base-ui-focus-guard]");
          await page.keyboard.press("Escape");
          await expect(shown).toBeHidden();
        };
        const fromMenu = async (name: string) => {
          await nameOf(page, "First year").click();
          await page.getByRole("menuitem", { name }).click();
        };
        await fromMenu("New plan");
        await check("new plan", "dialog", "New plan");
        await fromMenu("Edit plan");
        await check("edit plan", "dialog", "Edit plan");
        await fromMenu("Version history");
        await check("version history", "dialog", "Version history");
        await fromMenu("Delete this plan");
        await check("delete plan", "alertdialog", /^Delete/);
        await page.getByRole("button", { name: /^Add course/ }).filter({ visible: true }).first().click();
        await page.getByRole("dialog", { name: /^Add to/ }).getByRole("searchbox").fill("0010");
        await expect(page.getByRole("dialog").getByRole("checkbox").first()).toBeVisible();
        await check("add courses", "dialog", /^Add to/);
        for (const name of ["Share", "Add to calendar"]) {
          if (width < 1024) await fromMenu(name === "Share" ? "Share this plan" : name);
          else await page.getByRole("button", { name, exact: true }).click();
          await check(name, "dialog", /./);
        }
      });
    }
  });
}
