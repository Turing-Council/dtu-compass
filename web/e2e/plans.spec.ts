import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { nameOf } from "./plan-helpers";

// /plans (PLAN-01): the plans of the account and of this browser. The account is answered here (page.route), so each test has its own.
const signIn = (page: Page) => page.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
const ID = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
const CSE = "msc-computer-science-and-engineering";
type Plan = { id: string; title: string; version: number; updated: string };
const plan = (n: number, title: string, updated = "2026-01-18T10:00:00Z"): Plan => ({ id: ID(n), title, version: 1, updated });

/** An account that keeps what the page does to it. `sent`: every change, in order. `fail`: these paths answer 500; `out`: the session ended, every path answers 401. */
async function account(page: Page, plans: Plan[]) {
  const sent: { tool: string; body: Record<string, unknown> }[] = [];
  const fail = new Set<string>();
  const session = { out: false };
  const of = (p: Plan) => ({ plan_id: p.id, title_untrusted: p.title, version: p.version });
  await page.route(/\/api\/v1\/(get_me|get_plan|create_plan|edit_plan|delete_plan)$/, async (r) => {
    const tool = r.request().url().split("/").pop()!;
    const body = r.request().postDataJSON();
    if (session.out) return r.fulfill({ status: 401, json: { code: "auth_required" } });
    if (fail.has(tool)) return r.fulfill({ status: 500, json: { code: "internal" } });
    if (tool === "get_me") return r.fulfill({ json: { display_name_untrusted: "Ada", max_plans: 20, plans: plans.map((p) => ({ ...of(p), visibility: "private", item_count: 1, updated_at: p.updated })) } });
    const mine = plans.find((p) => p.id === body.plan_id);
    if (tool === "get_plan")
      return mine
        ? r.fulfill({
            json: {
              ...of(mine),
              programme_untrusted: CSE,
              start_term: "2025-autumn",
              ects_target: 30,
              items: [{ item_id: "i1", code: "00105", start_term: "2025-autumn", status: "passed", grade: 10 }],
              ects_by_term: [{ term: "2025-autumn", ects: 47.5, passed_ects: 7.5 }],
              requirements: null,
              pending_approvals: [],
            },
          })
        : r.fulfill({ status: 404, json: { code: "not_found" } });
    sent.push({ tool, body });
    if (tool === "create_plan") {
      const made = plan(90 + plans.length, body.title, new Date().toISOString());
      plans.unshift(made);
      return r.fulfill({ json: { plan_id: made.id, version: 1 } });
    }
    if (tool === "delete_plan") plans.splice(plans.indexOf(mine!), 1);
    else if (mine) mine.version += 1;
    return r.fulfill({ json: tool === "delete_plan" ? { status: "deleted", plan_id: body.plan_id } : { plan_id: body.plan_id, version: mine?.version ?? 2 } });
  });
  return { sent, fail, session };
}

/** Plans in this browser before the page opens; written once, so a reload keeps what the page did. */
const inBrowser = (page: Page, titles: string[]) =>
  page.addInitScript((titles) => {
    if (localStorage.getItem("plans")) return;
    const of = (title: string) => ({ title, programme: null, start_term: "2027-autumn", ects_target: 30, items: [{ item_id: "i1", code: "00105", start_term: "2027-autumn", status: "passed", grade: 10 }] });
    localStorage.setItem("plans", JSON.stringify({ v: 1, active: "l0", plans: titles.map((t, i) => ({ id: `l${i}`, versions: [{ plan: of(t), label: "x", at: 0 }], cursor: 0 })) }));
  }, titles);
const kept = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("plans") ?? "{}").plans ?? []).length);

const row = (page: Page, name: string) => page.locator("main li").filter({ has: page.getByRole("heading", { name, exact: true }) });
const menu = async (page: Page, name: string, item: string) => {
  await expect(page.getByRole("menu")).toHaveCount(0); // the one before has faded out
  await page.getByRole("button", { name: `More for ${name}` }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};

test("plans: a row says the programme, the ECTS and the last change, and opens that plan in the planner", async ({ page }) => {
  await signIn(page);
  await account(page, [plan(1, "My plan", new Date().toISOString()), plan(2, "Plan B")]);
  await page.goto("/plans");
  await expect(row(page, "My plan")).toContainText("MSc in Computer Science and Engineering, started autumn 2025");
  await expect(row(page, "My plan")).toContainText("47.5 of 120 ECTS, changed today");
  const link = page.getByRole("link", { name: "Plan B" });
  await expect(link).toHaveAccessibleDescription(/47\.5 of 120 ECTS, changed 18 January/);
  const asked = page.waitForRequest((r) => r.url().endsWith("/get_plan") && r.postDataJSON().history === true); // the planner opens one
  await link.click();
  expect((await asked).postDataJSON().plan_id).toBe(ID(2));
  await expect(page).toHaveURL(/\/plan$/); // the plan's id was behind the #, and is gone again
  await expect(page.getByText("Plan B").first()).toBeVisible();
});

test("plans: a plan of this browser is saved with a press; without grades first, then the grades; only then the copy here goes", async ({ page }) => {
  await signIn(page);
  await inBrowser(page, ["First idea"]);
  const { sent, fail } = await account(page, [plan(1, "My plan")]);
  await page.goto("/plans");
  const save = page.getByRole("button", { name: "Save to my account First idea" });
  await expect(save).toBeVisible();
  expect(sent).toEqual([]); // nothing moves by itself

  fail.add("edit_plan"); // the plan is made, the grades fail
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "“First idea” couldn’t be saved, it is still in this browser. Try again." })).toBeVisible();
  expect(await kept(page)).toBe(1);

  fail.clear();
  await save.click();
  await expect(page.getByText("“First idea” is now in your account")).toBeVisible();
  await expect(page.getByRole("link", { name: "First idea" })).toBeFocused();
  await expect(page.locator("main li h2").first()).toHaveText("First idea");
  await expect(row(page, "First idea")).toContainText("saved now");
  await expect(page.getByRole("heading", { name: "Only in this browser" })).toHaveCount(0);
  expect(await kept(page)).toBe(0);
  expect(sent.map((c) => c.tool)).toEqual(["create_plan", "edit_plan"]); // the second press made no second plan
  expect(JSON.stringify(sent[0].body)).not.toContain("grade");
  expect(sent[1].body.ops).toEqual([{ type: "update", item_id: "i1", grade: 10 }]);
  expect(await page.evaluate(() => localStorage.getItem("plans-deleted"))).toBeNull(); // no hidden copy
});

test("plans: Delete asks first with the focus on the way out; then the row is gone and the next plan has the focus", async ({ page }) => {
  await signIn(page);
  const { sent, fail } = await account(page, [plan(1, "My plan"), plan(2, "Plan B")]);
  await page.goto("/plans");
  await menu(page, "My plan", "Delete this plan");
  const ask = page.getByRole("alertdialog", { name: "Delete “My plan”?" });
  await expect(ask.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await expect(page.getByRole("button", { name: "More for My plan" })).toBeFocused();
  expect(sent).toEqual([]);

  fail.add("delete_plan");
  await menu(page, "My plan", "Delete this plan");
  await ask.getByRole("button", { name: "Delete plan" }).click();
  await expect(page.getByRole("region", { name: "Messages" }).getByText("“My plan” couldn’t be deleted. Try again in a moment.")).toBeVisible();
  await expect(row(page, "My plan")).toBeVisible();

  fail.clear();
  await menu(page, "My plan", "Delete this plan");
  await ask.getByRole("button", { name: "Delete plan" }).click();
  await expect(page.getByText("“My plan” is deleted.")).toBeVisible();
  await expect(row(page, "My plan")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Plan B" })).toBeFocused();
  expect(sent).toEqual([{ tool: "delete_plan", body: { plan_id: ID(1) } }]);
});

test("plans: a copy is private, has the grades and stands first; the file has none; Edit saves only what changed", async ({ page }) => {
  await signIn(page);
  const { sent } = await account(page, [plan(1, "My plan"), plan(2, "Plan B")]);
  await page.goto("/plans");
  await menu(page, "Plan B", "Make a copy");
  await expect(page.getByRole("link", { name: "Copy of Plan B" })).toBeFocused();
  await expect(page.locator("main li h2").first()).toHaveText("Copy of Plan B");
  expect(sent[1].body.ops).toEqual([{ type: "update", item_id: "i1", grade: 10 }]);

  const file = page.waitForEvent("download");
  await menu(page, "Plan B", "Download my plan");
  const chunks: Buffer[] = [];
  for await (const c of await (await file).createReadStream()) chunks.push(c as Buffer);
  expect(Buffer.concat(chunks).toString()).toContain("00105");
  expect(Buffer.concat(chunks).toString()).not.toContain("grade");

  await menu(page, "Plan B", "Edit plan");
  const form = page.getByRole("dialog", { name: "Edit plan" });
  await form.getByRole("textbox", { name: "Name of the plan" }).fill("Plan C");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("link", { name: "Plan C" })).toBeFocused();
  expect(sent.at(-1)).toMatchObject({ tool: "edit_plan", body: { plan_id: ID(2), expect_version: 1 } });
  expect(JSON.stringify(sent.at(-1)!.body.ops)).toContain("Plan C");
});

test("plans: when the session ended, every deed, Save and New plan say so and lead to signing in", async ({ page }) => {
  await signIn(page);
  await inBrowser(page, ["First idea"]);
  const { session, sent } = await account(page, [plan(1, "My plan")]);
  await page.goto("/plans");
  await expect(row(page, "My plan")).toContainText("47.5");
  session.out = true;
  const message = page.getByRole("region", { name: "Messages" });
  const link = message.getByRole("link", { name: "Sign in again", includeHidden: true }); // a screen reader gets the message from an alert beside it
  await menu(page, "My plan", "Make a copy");
  await expect(message.getByText("You are signed out.")).toBeVisible();
  await expect(link).toHaveAttribute("href", "/api/auth/login?return_to=%2Fplans");
  await menu(page, "My plan", "Delete this plan");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete plan" }).click();
  await expect(link.last()).toBeVisible(); // the last message may still be fading out
  await expect(row(page, "My plan")).toBeVisible();
  await page.getByRole("button", { name: "Save to my account First idea" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("You are signed out. Sign in again");
  await page.getByRole("button", { name: "New plan" }).click();
  const form = page.getByRole("dialog", { name: "New plan" });
  await form.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "MSc in Computer Science and Engineering" }).click();
  await form.getByRole("button", { name: "Create plan" }).click();
  await expect(form.getByRole("link", { name: "Sign in again" })).toBeVisible();
  expect(sent).toEqual([]);
  expect(await kept(page)).toBe(1);
});

test("planner: when the session ended, its windows say so and signing in leads back to the open plan", async ({ page }) => {
  await signIn(page);
  const { session } = await account(page, [plan(1, "My plan"), plan(2, "Plan B")]);
  await page.goto(`/plan#plan=acct:${ID(2)}`);
  const open = nameOf(page, "Plan B");
  await expect(open).toBeVisible();
  session.out = true;
  const back = `/api/auth/login?return_to=${encodeURIComponent(`/plan#plan=acct:${ID(2)}`)}`;
  await open.click();
  await page.getByRole("menuitem", { name: "Version history" }).click();
  const history = page.getByRole("dialog", { name: "Version history" });
  await expect(history.getByRole("alert")).toContainText("You are signed out.");
  await expect(history.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", back);
  await page.keyboard.press("Escape");
  await expect(history).toBeHidden();
  await open.click();
  await page.getByRole("menuitem", { name: "Delete this plan" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete plan" }).click();
  await expect(page.getByRole("region", { name: "Messages" }).getByRole("link", { name: "Sign in again", includeHidden: true })).toHaveAttribute("href", back);
  await expect(open).toBeVisible();
});

test("plans: New plan makes it in the account and opens it", async ({ page }) => {
  await signIn(page);
  const { sent } = await account(page, []);
  await page.goto("/plans");
  await expect(page.getByRole("heading", { name: "No plans yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import a plan" })).toHaveAttribute("href", "/plan/import");
  await page.getByRole("button", { name: "New plan" }).click();
  const form = page.getByRole("dialog", { name: "New plan" });
  await form.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "MSc in Computer Science and Engineering" }).click();
  await form.getByRole("textbox", { name: "Name of the plan" }).fill("My new plan");
  await form.getByRole("button", { name: "Create plan" }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByText("My new plan").first()).toBeVisible();
  expect(sent.map((c) => c.tool)).toEqual(["create_plan"]);
});

test("plans: with 20 plans New plan, Import, Copy and Save are off and say why", async ({ page }) => {
  await signIn(page);
  await inBrowser(page, ["First idea"]);
  await account(page, Array.from({ length: 20 }, (_, i) => plan(i + 1, `Plan ${i + 1}`)));
  await page.goto("/plans");
  const why = "Your account has 20 plans and can’t keep more. Delete one first.";
  for (const name of ["New plan", "Import a plan", "Save to my account First idea"]) {
    await expect(page.getByRole("button", { name })).toBeDisabled();
    await expect(page.getByRole("button", { name })).toHaveAccessibleDescription(why);
  }
  await page.getByRole("button", { name: "More for Plan 1", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Make a copy" })).toContainText(why);
});

test("plans: without an answer the plans of this browser still open, nothing can be made twice, and Try again loads the list", async ({ page }) => {
  await signIn(page);
  await inBrowser(page, ["First idea", "Second idea"]);
  const { fail } = await account(page, [plan(1, "My plan")]);
  fail.add("get_me");
  await page.goto("/plans");
  await expect(page.getByRole("alert").filter({ hasText: "We can’t load your plans right now" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New plan" })).toHaveCount(0);
  await expect(page.getByText("These plans open as always. You can save them to your account later.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Second idea" })).toHaveAttribute("href", "/plan#plan=l1");
  fail.clear();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "My plan" })).toBeVisible();
  await expect(page.locator("#main")).toBeFocused();
});

test("plans: the one of this browser that was asked for opens, not the account's", async ({ page }) => {
  await signIn(page);
  await inBrowser(page, ["First idea", "Second idea"]);
  await account(page, [plan(1, "My plan")]);
  await page.goto("/plan#plan=l1");
  await expect(page).toHaveURL(/\/plan$/); // the account has answered
  await expect(page.getByText("Second idea").first()).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("plans")!).active)).toBe("l1");
});

test("plans: signed out, one link signs in and comes back", async ({ page }) => {
  await page.goto("/da/plans");
  await expect(page.getByRole("heading", { name: "Log ind for at se dine planer" })).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Log ind" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fda%2Fplans");
});

test("plans: when a window can't load, the page stays and the next press tries again", async ({ page }) => {
  await signIn(page);
  await account(page, [plan(1, "My plan")]);
  await page.goto("/plans");
  await expect(row(page, "My plan")).toContainText("47.5");
  await page.waitForLoadState("networkidle");
  const chunks = "**/_next/static/chunks/**";
  await page.route(chunks, (r) => r.abort());
  await menu(page, "My plan", "Delete this plan");
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(row(page, "My plan")).toBeVisible();
  await page.unroute(chunks);
  await menu(page, "My plan", "Delete this plan");
  await expect(page.getByRole("alertdialog")).toBeVisible();
});
