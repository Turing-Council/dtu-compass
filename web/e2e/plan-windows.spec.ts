// The planner's windows, first visit, import and shared plan (PLAN-01, PLAN-02, PLAN-07, PLAN-08, PLAN-10, SHR-01, SHR-03, ACC-01, UX-03).
import { inflateSync } from "node:zlib";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { AUTUMN, item, kept, linkOf, nameOf, openPlans, planOf, secondTab, SPRING, YEAR } from "./plan-helpers";

const MINE = planOf("My plan", [item("00101"), item("00102")]);
const pressIn = async (page: Page, title: string, name: string) => {
  await expect(page.getByRole("menu")).toHaveCount(0); // the one before has faded out
  await nameOf(page, title).click();
  await page.getByRole("menuitem", { name }).or(page.getByRole("menuitemradio", { name })).first().click();
};
const linkField = (page: Page) => page.getByRole("textbox", { name: "Link to your plan" });
const inLink = (url: string) => inflateSync(Buffer.from(url.split("#v1.")[1], "base64url")).toString();
/** Holds back the server actions whose request `matches`, until the returned function lets them go. */
async function hold(page: Page, matches: (body: string) => boolean) {
  let release!: () => void;
  const free = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/plan**", async (route) => {
    const r = route.request();
    if (r.method() === "POST" && matches(r.postData() ?? "")) await free;
    await route.fallback();
  });
  return release;
}

/** Two presses 60 ms apart, both on the button itself, whatever lies over it by then. */
const twice = (button: Locator) =>
  button.evaluate(async (b: HTMLElement) => {
    b.click();
    await new Promise((r) => setTimeout(r, 60));
    b.click();
  });

test.describe("first visit", () => {
  test("shows an example that is only looked at; Start from this adds it (UX-03)", async ({ page }) => {
    await page.goto("/plan");
    await expect(page.getByRole("heading", { level: 1, name: "Study planner" })).toBeVisible();
    await expect(page.getByText("Your plan is kept in this browser. No account needed.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Example: Software Technology, first year" })).toBeVisible();
    await expect(page.getByText("Algorithms and Data Structures 1")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add course/ })).toHaveCount(0);
    expect(await kept(page)).toEqual([]);
    await page.getByRole("button", { name: "Start from this" }).click();
    await expect(nameOf(page, "Software Technology, first year")).toBeVisible();
    expect((await kept(page))[0].items).toHaveLength(9);
  });

  test("a new plan: the programme is asked for, and nothing is kept before Create plan (PLAN-01, PLAN-13)", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("button", { name: "Create a plan" }).click();
    const form = page.getByRole("dialog", { name: "New plan" });
    await form.getByRole("button", { name: "Create plan" }).click();
    await expect(form.getByText("Choose a programme to continue.")).toBeVisible();
    await form.getByRole("combobox", { name: "What do you study?" }).click();
    await page.getByRole("option", { name: "MSc in Computer Science and Engineering" }).click();
    await expect(form.getByText("Two years, 120 ECTS")).toBeVisible();
    await expect(form.getByRole("textbox", { name: "Name of the plan" })).toHaveValue(/^My .+ plan$/);
    await form.getByRole("textbox", { name: "Name of the plan" }).fill("Master");
    expect(await kept(page)).toEqual([]);
    await form.getByRole("button", { name: "Create plan" }).click();
    await expect(nameOf(page, "Master")).toBeVisible();
    expect((await kept(page))[0].programme).toBe("msc-computer-science-and-engineering");
  });

  test("a second press on Create plan makes no second plan (PLAN-01)", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("button", { name: "Create a plan" }).click();
    const form = page.getByRole("dialog", { name: "New plan" });
    await form.getByRole("combobox", { name: "What do you study?" }).click();
    await page.getByRole("option", { name: /^Another programme or exchange/ }).click();
    await twice(form.getByRole("button", { name: "Create plan" }));
    await expect(form).toBeHidden();
    expect(await kept(page)).toHaveLength(1);
  });

  test("another programme or exchange has as many semesters as asked for", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("button", { name: "Create a plan" }).click();
    const form = page.getByRole("dialog", { name: "New plan" });
    await form.getByRole("combobox", { name: "What do you study?" }).click();
    await page.getByRole("option", { name: /^Another programme or exchange/ }).click();
    await form.getByRole("combobox", { name: "How many semesters?" }).click();
    await page.getByRole("option", { name: "2 semesters" }).click();
    await expect(form.getByText("Two semesters, 60 ECTS")).toBeVisible();
    await form.getByRole("button", { name: "Create plan" }).click();
    await expect.poll(async () => (await kept(page)).length).toBe(1);
    expect((await kept(page))[0].programme ?? null).toBeNull();
  });
});

test.describe("import", () => {
  test("a studieplan text is shown before it is kept; courses without a semester say where they went (ACC-01)", async ({ page }) => {
    await page.goto("/plan");
    await page.getByRole("link", { name: "Import a plan" }).click();
    const text = page.getByRole("textbox", { name: "Plan link, plan file or text from studieplan.dtu.dk" });
    await text.fill("Hello, these are my courses");
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText(/^We can’t read this as a plan\./)).toBeVisible();
    await expect(text).toBeFocused();
    await text.fill("00101 Introduction to Programming\n00102 Discrete Mathematics");
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText("Is this your plan?")).toBeFocused();
    await expect(page.getByText("2 courses, 10 ECTS")).toBeVisible();
    await expect(page.getByText("2 courses had no semester")).toBeVisible();
    expect(await kept(page)).toEqual([]);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(text).toHaveValue(/^00101/);
    await page.getByRole("button", { name: "Show my plan" }).click();
    await page.getByRole("button", { name: "Add as a new plan" }).click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(nameOf(page, "My plan")).toBeVisible();
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(["00101", "00102"]);
  });

  test("a plan file keeps what was passed; another file says what to do (ACC-01)", async ({ page }) => {
    await page.goto("/plan/import");
    const choose = page.locator("input[type=file]");
    await expect(page.getByRole("button", { name: "Choose a plan file" })).toBeVisible();
    await choose.setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 not a plan") });
    await expect(page.getByText("This is not a plan file. Open the PDF and paste its text.")).toBeVisible();
    await choose.setInputFiles({ name: "plan.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(planOf("From a file", [item("00101", AUTUMN, { status: "passed", grade: 7 })]))) });
    await expect(page.getByRole("heading", { name: "From a file" })).toBeVisible();
    await page.getByRole("button", { name: "Add as a new plan" }).click();
    await expect(nameOf(page, "From a file")).toBeVisible();
    expect((await kept(page))[0].items[0]).toMatchObject({ status: "passed", grade: 7 });
  });

  test("a link without a plan says so, and a pasted link opens the shared plan", async ({ page }) => {
    await page.goto("/plan/import#v1.garbage");
    await expect(page.getByText("This link has no plan in it. Ask for a new link.")).toBeVisible();
    await page.getByRole("textbox", { name: /^Plan link/ }).fill(`https://compass.example${linkOf(MINE)}`);
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText("View only")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).getByText("My plan")).toBeFocused();
    // Back goes to the page that the address says.
    await page.getByRole("button", { name: "Copy to my plans" }).click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(nameOf(page, "My plan")).toBeVisible();
    await page.goBack();
    await expect(page.getByText("View only")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("button", { name: "Show my plan" })).toBeVisible();
  });

  test("Skip to content leaves the plan where it is, also after a reload (UX-01)", async ({ page }) => {
    const skip = async () => {
      await page.getByRole("link", { name: "Skip to content" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
    };
    await page.goto(linkOf(MINE));
    await expect(page.getByText("View only")).toBeVisible();
    await skip();
    await expect(page.getByText("View only")).toBeVisible();
    await expect(page).toHaveURL(/#v1\./);
    await page.reload();
    await expect(page.getByText("View only")).toBeVisible();
    await page.goto("/plan/import");
    await page.getByRole("textbox", { name: /^Plan link/ }).fill("00101");
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText("Is this your plan?")).toBeVisible();
    await skip();
    await expect(page.getByText("Is this your plan?")).toBeVisible();
    await expect(page).toHaveURL(/\/plan\/import$/);
  });

  test("a # in the address that is no plan opens the form, without a problem (UX-04)", async ({ page }) => {
    await page.goto("/plan/import#main"); // "Skip to content", pressed before the page was ready or for a new tab
    await expect(page.getByRole("button", { name: "Show my plan" })).toBeVisible();
    await expect(page.getByText("This link has no plan in it.")).toHaveCount(0);
  });

  test("the preview says what is left out, and what was passed (ACC-01)", async ({ page }) => {
    await page.goto("/plan/import");
    await page.getByRole("textbox", { name: /^Plan link/ }).fill("00101 Introduction to Programming\nThesis 30");
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText("1 line could not be read")).toBeVisible();
    await expect(page.getByText("Not in the plan: “Thesis 30”.")).toBeVisible();
    await expect(page.getByText("1 passed", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.locator("input[type=file]").setInputFiles({ name: "plan.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(planOf("From a file", [item("00101")], { thesis: { start_term: SPRING, ects: 30 } }))) });
    await expect(page.getByRole("definition").filter({ hasText: `Spring ${YEAR + 1}, 30 ECTS` })).toBeVisible();
  });

  test("a plan that can’t be read is not sent as text: it may hold grades (SHR-01)", async ({ page }) => {
    const sent: string[] = [];
    await page.goto("/plan/import");
    page.on("request", (r) => void (r.method() === "POST" && sent.push(r.postData() ?? "")));
    const text = page.getByRole("textbox", { name: /^Plan link/ });
    await text.fill("https://compass.example/plan/import#v2.secret00101");
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText("This link has no plan in it. Ask for a new link.")).toBeVisible();
    await text.fill('{"title":"secret","items":[{"code":"00101","grade":12');
    await page.getByRole("button", { name: "Show my plan" }).click();
    await expect(page.getByText(/^This is not a plan file\./)).toBeVisible();
    expect(sent.join()).not.toMatch(/secret/);
  });

  for (const link of [false, true])
    test(`the course that led here: ${link ? "never in somebody’s plan" : "in one’s own plan, and the message says so"} (CRS-03)`, async ({ page }) => {
      await page.goto("/plan/import");
      await page.evaluate(() => sessionStorage.setItem("plan-wish", JSON.stringify({ code: "00110", periods: ["autumn"], at: Date.now() })));
      await page.getByRole("textbox", { name: /^Plan link/ }).fill(link ? `https://compass.example${linkOf(MINE)}` : "00101");
      await page.getByRole("button", { name: "Show my plan" }).click();
      await page.getByRole("button", { name: link ? "Copy to my plans" : "Add as a new plan" }).click();
      await expect(page.getByText(link ? "Copied to your plans. Every course starts as planned." : "“My plan” is in your plans, with 00110.")).toBeVisible();
      expect((await kept(page))[0].items.map((i) => i.code)).toEqual(link ? ["00101", "00102"] : ["00101", "00110"]);
      expect(await page.evaluate(() => sessionStorage.getItem("plan-wish"))).toBeNull();
    });

  test("without a connection a plan is added and the page stays (UX-04)", async ({ page, context }) => {
    await page.goto(linkOf(MINE));
    await expect(page.getByRole("button", { name: "Copy to my plans" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await page.getByRole("button", { name: "Copy to my plans" }).click();
    await expect(page.getByText(/^Copied to your plans\..* You can open it when you are online again\.$/)).toBeVisible();
    await expect(page.getByText("View only")).toBeVisible();
    await page.getByRole("button", { name: "Open my plans" }).click();
    expect(await kept(page)).toHaveLength(1);
    await context.setOffline(false);
    await page.getByRole("button", { name: "Open my plans" }).click();
    await expect(nameOf(page, "My plan")).toBeVisible();
    expect(await kept(page)).toHaveLength(1);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await nameOf(page, "My plan").click();
    await expect(page.getByRole("menuitem", { name: /^Import a plan/ })).toBeDisabled();
    await expect(page.getByRole("menuitem", { name: /^Import a plan/ })).toContainText("Needs the connection");
  });
});

test.describe("shared plan", () => {
  test("is only looked at; a copy starts as planned (SHR-01, SHR-03)", async ({ page }) => {
    await page.goto(linkOf(planOf("Friend’s plan", [item("00101"), item("00700"), item("00105", SPRING)])));
    await expect(page.getByRole("heading", { level: 1, name: "Friend’s plan" })).toBeVisible();
    await expect(page.getByText("View only")).toBeVisible();
    await expect(page.getByRole("button", { name: "This is my own plan" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Add course/ })).toHaveCount(0);
    expect(await kept(page)).toEqual([]);
    await page.getByRole("button", { name: "Copy to my plans" }).click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByText("Copied to your plans. Every course starts as planned.")).toBeVisible();
    await expect(nameOf(page, "Friend’s plan")).toBeVisible();
  });

  test("its timetable and the parts of its degree can be looked at, and nothing can be changed there (SHR-01, PLAN-04, PLAN-13)", async ({ page }) => {
    await page.goto(linkOf(planOf("Friend’s plan", [item("00101"), item("00700"), item("00105", SPRING)], { programme: "msc-computer-science-and-engineering" })));
    await page.getByRole("tab", { name: "Timetable" }).click();
    const week = page.getByRole("tabpanel", { name: `Your week in autumn ${YEAR}` });
    await expect(week.getByRole("table").getByRole("img", { name: "has a problem" }).first()).toBeVisible();
    await expect(week.getByRole("button")).toHaveCount(0);
    await page.getByRole("tab", { name: `Spring ${YEAR + 1}` }).click();
    await expect(page.getByRole("tabpanel", { name: `Your week in spring ${YEAR + 1}` }).getByText("00105").first()).toBeVisible();
    await page.getByRole("tab", { name: "Semesters" }).click();
    await expect(page.getByRole("region", { name: `Autumn ${YEAR}` })).toBeVisible();
    await page.getByRole("button", { name: "See all" }).click();
    const parts = page.getByRole("dialog", { name: "Parts of your degree" });
    await expect(parts).toBeVisible();
    await expect(parts.getByRole("button", { name: /Find courses|Add master/ })).toHaveCount(0);
    expect(await kept(page)).toEqual([]);
  });

  test("on a phone the timetable opens from the week, and Plan goes back to the semester (UX-02)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(linkOf(planOf("Friend’s plan", [item("00101"), item("00105", SPRING)])));
    await page.getByRole("button", { name: "Open timetable" }).click();
    await expect(page.getByRole("tabpanel", { name: `Your week in autumn ${YEAR}` })).toBeFocused();
    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await expect(page.getByRole("heading", { level: 2, name: `Autumn ${YEAR}` })).toBeFocused();
  });

  const RESULTS = planOf("With results", [item("00101", AUTUMN, { status: "passed", grade: 12 }), item("00102", AUTUMN, { status: "failed" })]);
  for (const own of [false, true])
    test(`with results in the link: ${own ? "my own plan keeps them" : "a copy leaves them out"} (SHR-03)`, async ({ page }) => {
      await page.goto(linkOf(RESULTS));
      await expect(page.getByText("Passed, 12")).toBeVisible();
      await page.getByRole("button", { name: own ? "This is my own plan" : "Copy to my plans" }).click();
      await expect(page).toHaveURL(/\/plan$/);
      await expect.poll(async () => (await kept(page)).length).toBe(1);
      expect((await kept(page))[0].items.map((i) => [i.status, i.grade ?? null])).toEqual(own ? [["passed", 12], ["failed", null]] : [["planned", null], ["planned", null]]);
    });

  test("with five plans one has to go first, then the copy goes on (PLAN-01)", async ({ page }) => {
    await openPlans(page, [1, 2, 3, 4, 5].map((n) => planOf(`Plan ${n}`, [item("00101")])));
    await page.goto(linkOf(planOf("The sixth", [item("00102")])));
    await page.getByRole("button", { name: "Copy to my plans" }).click();
    await expect(page.getByRole("dialog", { name: "You already have 5 plans" })).toBeVisible();
    await page.getByRole("button", { name: /Plan 3/ }).click();
    expect((await kept(page)).map((p) => p.title)).toContain("Plan 3");
    await page.getByRole("alertdialog", { name: "Delete “Plan 3”?" }).getByRole("button", { name: "Delete plan" }).click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect.poll(async () => (await kept(page)).map((p) => p.title).sort()).toEqual(["Plan 1", "Plan 2", "Plan 4", "Plan 5", "The sixth"]);
  });
});

test.describe("share", () => {
  const PASSED = planOf("My plan", [item("00101", AUTUMN, { status: "passed", grade: 12 }), item("00102")]);

  test("nothing is sent before Make a link; status and grades only when they are switched on (SHR-01)", async ({ page }) => {
    const bodies: string[] = [];
    await openPlans(page, [PASSED]);
    await page.waitForLoadState("networkidle");
    page.on("request", (r) => void (r.method() === "POST" && bodies.push(r.postData() ?? "")));
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Share this plan" });
    await expect(panel.getByText("Anyone with the link can look at your plan and copy it.")).toBeVisible();
    const status = panel.getByRole("switch", { name: "Show which courses I passed or failed" });
    const grades = panel.getByRole("switch", { name: "Show my grades" });
    await expect(status).not.toBeChecked();
    await expect(grades).not.toBeChecked();
    expect(bodies).toEqual([]);
    await panel.getByRole("button", { name: "Make a link" }).click();
    await expect(linkField(page)).toHaveValue(/#v1\./);
    expect(inLink(await linkField(page).inputValue())).not.toMatch(/passed|grade/);
    expect(bodies.join()).not.toMatch(/passed|"grade"/); // not even to the server

    await grades.click(); // grades need the status: both go on
    await expect(status).toBeChecked();
    await expect.poll(async () => inLink(`#v1.${(await linkField(page).inputValue()).split("#v1.")[1] ?? "eJwDAAAAAAE"}`)).toContain('"grade":12');
    await status.click(); // and off together
    await expect(grades).not.toBeChecked();
    await expect.poll(async () => inLink(`#v1.${(await linkField(page).inputValue()).split("#v1.")[1] ?? "eJwDAAAAAAE"}`)).not.toMatch(/passed|grade|^$/);

    // Closing forgets both switches.
    await grades.click();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(page.getByRole("button", { name: "Share", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(status).not.toBeChecked();
    await expect(panel.getByRole("button", { name: "Make a link" })).toBeVisible();
  });

  test("on a computer Tab stays in the panel, and Esc goes back to its button (UX-01)", async ({ page }) => {
    await openPlans(page, [PASSED]);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Share this plan" });
    await expect(panel).toBeVisible();
    for (let n = 0; n < 6; n++) {
      await page.keyboard.press("Tab");
      await expect(panel.locator(":focus")).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Share", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(panel).toBeVisible();
    await page.mouse.click(300, 700); // beside it
    await expect(panel).toBeHidden();
  });

  test("a link belongs to one state: it is never shown while another is on its way (SHR-01)", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openPlans(page, [PASSED]);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByRole("button", { name: "Make a link" }).click();
    await expect(linkField(page)).toHaveValue(/#v1\./);
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const first = await page.evaluate(() => navigator.clipboard.readText());
    expect(first).toBe(await linkField(page).inputValue());
    const release = await hold(page, (b) => b.includes('"grades":true') || b.includes('"status":true'));
    await page.getByRole("switch", { name: "Show which courses I passed or failed" }).click();
    await expect(linkField(page)).toHaveValue("");
    release();
    await expect(linkField(page)).toHaveValue(/#v1\./);
    expect(await linkField(page).inputValue()).not.toBe(first);
  });
});

test("the calendar file holds one semester and no grades (PLAN-08)", async ({ page }) => {
  await openPlans(page, [planOf("My plan", [item("00101"), item("00105", SPRING)])]);
  await page.getByRole("button", { name: "Add to calendar" }).click();
  const panel = page.getByRole("dialog", { name: "Add to your calendar" });
  await expect(panel.getByRole("combobox", { name: "Semester" })).toContainText(`Autumn ${YEAR}`);
  const [file] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Download calendar file" }).click()]);
  expect(file.suggestedFilename()).toBe(`my-plan-${AUTUMN}.ics`);
  await expect(page.getByText("Calendar file downloaded.", { exact: true })).toBeVisible();
});

test("the calendar says which courses are not in the file (PLAN-08)", async ({ page }) => {
  await openPlans(page, [planOf("My plan", [item("00101"), item("00701"), item("00999", `${YEAR + 1}-jun`)])]);
  await page.getByRole("button", { name: "Add to calendar" }).click();
  const panel = page.getByRole("dialog", { name: "Add to your calendar" });
  await panel.getByRole("button", { name: "Download calendar file" }).click();
  await expect(page.getByText("Calendar file downloaded. 00701 is not in it, because it has no time.")).toBeVisible();
  await page.getByRole("button", { name: "Add to calendar" }).click();
  await panel.getByRole("combobox", { name: "Semester" }).click();
  await page.getByRole("option", { name: `Spring ${YEAR + 1}` }).click();
  await expect(panel.getByText(`Only 3-week courses are planned in spring ${YEAR + 1}. They are not in the file.`)).toBeVisible();
});

test.describe("add courses", () => {
  const open = async (page: Page) => {
    await openPlans(page, [planOf("My plan", [item("00101")])]);
    await page.getByRole("button", { name: /^Add course .*Autumn/ }).first().click();
    const drawer = page.getByRole("dialog", { name: `Add to autumn ${YEAR}` });
    await expect(drawer.getByRole("heading", { name: `Add to autumn ${YEAR}` })).toBeFocused(); // before that, typing can go to the button behind
    return drawer;
  };

  test("a clash is said before a course is added; ticks stay over searches; one button adds them (PLAN-02, PLAN-04)", async ({ page }) => {
    const drawer = await open(page);
    const search = drawer.getByRole("searchbox", { name: "Search all courses" });
    await search.fill("00700");
    await expect(drawer.getByText("Same time as 00101, Mon 8–12")).toBeVisible();
    await search.fill("00102");
    await drawer.getByRole("checkbox", { name: /00102/ }).check();
    await search.fill("00450");
    await drawer.getByRole("checkbox", { name: /00450/ }).check();
    expect((await kept(page))[0].items).toHaveLength(1);
    await drawer.getByRole("button", { name: "Add 2 courses, 10 ECTS" }).click();
    await expect(drawer).toBeHidden();
    expect((await kept(page))[0].items.map((i) => i.code)).toEqual(["00101", "00102", "00450"]);
    await expect(page.getByText(`00102 and 00450 added to autumn ${YEAR}`).first()).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).last().click(); // the toast's, one step for both
    await expect.poll(async () => (await kept(page))[0].items.length).toBe(1);
  });

  test("a second press adds nothing: one step to undo (PLAN-02)", async ({ page }) => {
    const drawer = await open(page);
    await drawer.getByRole("searchbox", { name: "Search all courses" }).fill("00102");
    await drawer.getByRole("checkbox", { name: /00102/ }).check();
    await twice(drawer.getByRole("button", { name: "Add 1 course, 5 ECTS" }));
    await expect(drawer).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("plans")!).plans[0].versions.length)).toBe(2);
  });

  test("suggestions fit the free slots, and no grade is sent for them (PLAN-07)", async ({ page }) => {
    const sent: string[] = [];
    page.on("request", (r) => void (r.method() === "POST" && sent.push(r.postData() ?? "")));
    await openPlans(page, [planOf("My plan", [item("00101", AUTUMN, { status: "passed", grade: 12 })])]);
    await page.getByRole("button", { name: /^Add (a )?course/ }).first().click();
    const drawer = page.getByRole("dialog", { name: `Add to autumn ${YEAR}` });
    await drawer.getByRole("tab", { name: "Suggested" }).click();
    await expect(drawer.getByRole("list", { name: "Suggested" }).getByRole("listitem").first()).toBeVisible();
    await expect(drawer.getByText(/Same time as/)).toHaveCount(0);
    expect(sent.join()).not.toContain('"grade"');
  });

  test("an answer that comes late never shows under another question (PLAN-07)", async ({ page }) => {
    const drawer = await open(page);
    const search = drawer.getByRole("searchbox", { name: "Search all courses" });
    const first = await hold(page, (b) => b.includes('"q":"00102"'));
    const second = await hold(page, (b) => b.includes('"q":"00450"'));
    const asked = page.waitForRequest((r) => (r.postData() ?? "").includes('"q":"00102"'));
    await search.fill("00102");
    await asked;
    await search.fill("00450");
    first();
    await page.waitForResponse((r) => (r.request().postData() ?? "").includes('"q":"00102"'));
    await page.waitForTimeout(300); // time to be drawn
    await expect(drawer.getByRole("checkbox", { name: /00102/ })).toHaveCount(0);
    second();
    await expect(drawer.getByRole("checkbox", { name: /00450/ })).toBeVisible();
    await expect(drawer.getByRole("checkbox", { name: /00102/ })).toHaveCount(0);
  });

  test("a double click does not press the message that comes up under the pointer (UX-01)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const undo = page.getByRole("region", { name: "Messages" }).getByRole("button", { name: "Undo" });
    const codes = async () => (await kept(page))[0].items.map((i) => i.code);
    const choose = async (drawer: Locator) => {
      await drawer.getByRole("searchbox", { name: "Search all courses" }).fill("00450");
      await drawer.getByRole("checkbox", { name: /00450/ }).check();
      return drawer.getByRole("button", { name: /^Add 1 course/ }).boundingBox();
    };
    const drawer = await open(page);
    await choose(drawer);
    await drawer.getByRole("button", { name: /^Add 1 course/ }).click();
    await expect(undo).toBeVisible();
    const place = (await undo.boundingBox())!;
    const [x, y] = [place.x + place.width / 2, place.y + place.height / 2];
    await undo.click(); // a single press works
    await expect.poll(codes).toEqual(["00101"]);

    await page.getByRole("button", { name: /^Add course .*Autumn/ }).first().click();
    const add = (await choose(drawer))!;
    expect(x > add.x && x < add.x + add.width && y > add.y && y < add.y + add.height, "the message lies on the button").toBe(true);
    await page.mouse.dblclick(x, y, { delay: 40 });
    await expect(undo).toBeVisible();
    expect(await codes()).toEqual(["00101", "00450"]);
  });

  test("the thesis is one item with its size (PLAN-13)", async ({ page }) => {
    const drawer = await open(page);
    await drawer.getByRole("searchbox", { name: "Search all courses" }).fill("00102");
    await drawer.getByRole("checkbox", { name: /00102/ }).check();
    await drawer.getByRole("tab", { name: "Thesis" }).click();
    await drawer.getByRole("radio", { name: /32\.5 ECTS/ }).check();
    await expect(drawer.getByText("37.5 of 30 ECTS in this semester")).toBeVisible(); // 5 and the thesis: a ticked course does not come along
    await drawer.getByRole("button", { name: "Add master’s thesis" }).click();
    await expect(drawer).toBeHidden();
    expect((await kept(page))[0]).toMatchObject({ thesis: { start_term: AUTUMN, ects: 32.5 } });
  });
});

test.describe("the plans menu", () => {
  test("undo and redo name the change; the history goes back as a new step (PLAN-10)", async ({ page }) => {
    await openPlans(page, [MINE]);
    await pressIn(page, "My plan", "Edit plan");
    const form = page.getByRole("dialog", { name: "Edit plan" });
    await form.getByRole("textbox", { name: "Name of the plan" }).fill("Renamed");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(nameOf(page, "Renamed")).toBeFocused();
    await nameOf(page, "Renamed").click();
    await expect(page.getByRole("menuitem", { name: /^Undo/ })).toContainText("Named the plan “Renamed”");
    await page.getByRole("menuitem", { name: /^Undo/ }).click();
    await expect(nameOf(page, "My plan")).toBeVisible();
    await pressIn(page, "My plan", "Redo");
    await pressIn(page, "Renamed", "Version history");
    const history = page.getByRole("dialog", { name: "Version history" });
    await expect(history.getByRole("listitem")).toHaveCount(2);
    await expect(history.getByRole("listitem").first()).toContainText("This version");
    await history.getByRole("button", { name: /^Go back to this/ }).click();
    await expect(page.getByText(/^The plan is as it was/)).toBeVisible();
    await page.keyboard.press("Escape");
    await pressIn(page, "My plan", "Version history");
    await expect(history.getByRole("listitem")).toHaveCount(3);
  });

  test("going back after several undone steps loses no version, and Undo goes to what was open (PLAN-10)", async ({ page }) => {
    await openPlans(page, [MINE]);
    for (const [from, to] of [["My plan", "One"], ["One", "Two"], ["Two", "Three"]]) {
      await pressIn(page, from, "Edit plan");
      await page.getByRole("textbox", { name: "Name of the plan" }).fill(to);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(nameOf(page, to)).toBeVisible();
    }
    await pressIn(page, "Three", "Undo");
    await pressIn(page, "Two", "Undo");
    await pressIn(page, "One", "Version history");
    const rows = page.getByRole("dialog", { name: "Version history" }).getByRole("listitem");
    await rows.last().getByRole("button", { name: /^Go back to this/ }).click();
    await expect(nameOf(page, "My plan")).toBeVisible();
    await expect(rows).toHaveCount(0); // one press, one version: the window goes
    await pressIn(page, "My plan", "Version history");
    await expect(rows).toHaveText([/^Went back to.*This version$/, /“Three”/, /“Two”/, /“One”/, /seed/]);
    await page.keyboard.press("Escape");
    await pressIn(page, "My plan", "Undo");
    await expect(nameOf(page, "One")).toBeVisible();
  });

  test("a window belongs to its plan: when another one opens, because the plan went in another tab, it closes (PLAN-01)", async ({ page }) => {
    await openPlans(page, [planOf("A", [item("00101")]), planOf("B", [item("00102", AUTUMN, { status: "passed", grade: 7 })])]);
    const other = await secondTab(page, "A");
    /** Deletes the first plan in the other tab, as that tab would write it. */
    const deleteThere = () =>
      other.evaluate(() => {
        const store = JSON.parse(localStorage.getItem("plans")!);
        store.plans.shift();
        store.active = store.plans[0].id;
        localStorage.setItem("plans", JSON.stringify(store));
      });
    await pressIn(page, "A", "Delete this plan");
    await expect(page.getByRole("alertdialog", { name: "Delete “A”?" })).toBeVisible();
    await deleteThere();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect((await kept(page)).map((p) => p.title)).toEqual(["B"]);
  });

  test("the switches of Share are off for a plan they were not switched on for (SHR-01)", async ({ page }) => {
    await openPlans(page, [planOf("A", [item("00101", AUTUMN, { status: "passed", grade: 7 })]), planOf("B", [item("00102", AUTUMN, { status: "passed", grade: 7 })])]);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByRole("switch", { name: "Show my grades" }).click();
    const other = await secondTab(page, "A");
    await other.evaluate(() => {
      const store = JSON.parse(localStorage.getItem("plans")!);
      localStorage.setItem("plans", JSON.stringify({ ...store, active: "p1", plans: store.plans.slice(1) }));
    });
    await expect(page.getByRole("dialog", { name: "Share this plan" })).toHaveCount(0);
    await expect(nameOf(page, "B")).toBeVisible();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(page.getByRole("switch", { name: "Show my grades" })).not.toBeChecked();
  });

  test("switch and copy; the downloaded file says what is passed and holds no grade (PLAN-01)", async ({ page }) => {
    await openPlans(page, [planOf("First", [item("00101", AUTUMN, { status: "passed", grade: 7 })]), planOf("Second", [])]);
    await pressIn(page, "First", "Second");
    await expect(nameOf(page, "Second")).toBeVisible();
    await pressIn(page, "Second", "First");
    await pressIn(page, "First", "Make a copy");
    await expect(nameOf(page, "Copy of First")).toBeFocused();
    expect((await kept(page)).map((p) => p.title)).toContain("Copy of First");
    await nameOf(page, "Copy of First").click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Download my plan" }).click()]);
    let text = "";
    for await (const part of await file.createReadStream()) text += part;
    expect(JSON.parse(text).items[0]).toMatchObject({ code: "00101", status: "passed" });
    expect(text).not.toContain("grade");
  });

  test("a copy is as long as the plan (PLAN-01)", async ({ page }) => {
    await page.addInitScript((value) => localStorage.getItem("plans") || localStorage.setItem("plans", value), JSON.stringify({ v: 1, active: "p0", plans: [{ id: "p0", until: `${YEAR + 1}-autumn`, versions: [{ plan: planOf("Exchange", []), label: "seed", at: 1 }], cursor: 0 }] }));
    await page.goto("/plan");
    await pressIn(page, "Exchange", "Make a copy");
    await expect(nameOf(page, "Copy of Exchange")).toBeVisible();
    await expect(page.getByRole("region", { name: `Autumn ${YEAR + 1}` })).toBeVisible();
  });

  test("deleting asks first and leaves no copy in the browser (PLAN-01)", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.getItem("seeded") || (localStorage.setItem("plans-deleted", '{"old":"copy"}'), sessionStorage.setItem("seeded", "1")));
    await openPlans(page, [planOf("Doomed", [item("00101", AUTUMN, { status: "passed", grade: 7 })])]);
    expect(await page.evaluate(() => localStorage.getItem("plans-deleted"))).toBeNull(); // the hidden copy of an earlier version goes
    await pressIn(page, "Doomed", "Delete this plan");
    const ask = page.getByRole("alertdialog", { name: "Delete “Doomed”?" });
    await expect(ask).toContainText("it cannot be brought back");
    await ask.getByRole("button", { name: "Keep it" }).click();
    await expect(nameOf(page, "Doomed")).toBeFocused();
    await pressIn(page, "Doomed", "Delete this plan");
    await ask.getByRole("button", { name: "Delete plan" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Study planner" })).toBeFocused();
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toMatch(/Doomed|00101/);
  });

  test("a new plan with five plans: one goes, then the form opens (PLAN-01)", async ({ page }) => {
    await openPlans(page, [1, 2, 3, 4, 5].map((n) => planOf(`Plan ${n}`, [item("00101")])));
    await pressIn(page, "Plan 1", "New plan");
    await expect(page.getByRole("dialog", { name: "You already have 5 plans" })).toBeVisible();
    await page.getByRole("button", { name: /Plan 5/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete plan" }).click();
    await expect(page.getByRole("dialog", { name: "New plan" })).toBeVisible();
    expect(await kept(page)).toHaveLength(4);
  });
});

test("windows whose file does not load leave the page in place (PERF-03, UX-01)", async ({ page }) => {
  await openPlans(page, [MINE]);
  await page.waitForLoadState("networkidle");
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  // Loaded while the page was idle: a window still opens without the connection.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Share this plan" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The list of full plans on the import page is fetched when it is needed.
  await page.unrouteAll();
  await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("plans")!);
    store.plans = [0, 1, 2, 3, 4].map((n) => ({ ...store.plans[0], id: `p${n}` }));
    localStorage.setItem("plans", JSON.stringify(store));
  });
  await page.goto(linkOf(MINE));
  await expect(page.getByRole("button", { name: "Copy to my plans" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  await page.getByRole("button", { name: "Copy to my plans" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "My plan" })).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("button", { name: "Copy to my plans" }).click();
  await expect(page.getByRole("dialog", { name: "You already have 5 plans" })).toBeVisible();
});

test("Danish words, first visit and shared plan", async ({ page }) => {
  await page.goto("/da/plan");
  await expect(page.getByRole("heading", { level: 1, name: "Studieplanlægger" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Importér en plan" })).toHaveAttribute("href", "/da/plan/import");
  await page.goto(`/da${linkOf(MINE)}`);
  await expect(page.getByText("Kun visning")).toBeVisible();
  await page.getByRole("button", { name: "Kopiér til mine planer" }).click();
  await expect(page.getByText("Kopieret til dine planer. Alle kurser starter som planlagt.")).toBeVisible();
});
