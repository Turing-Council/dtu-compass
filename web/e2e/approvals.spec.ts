import { expect, type Page, type Route, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { nameOf } from "./plan-helpers";
import { dots, pick, step } from "./plan-page";

// Owner approvals (AGT-08) and the account's plan in the planner (PLAN-01) against the mock API, signed in with the
// mock's session cookie. The browser calls the api's tools itself (same origin, proxied as Traefik does in production).
// The main mock's call log is shared by parallel specs: read with `?keep`, never cleared; only these tests call
// create_plan and edit_plan, and decide_approval for the ids below (assistant.spec.ts has random ones), one after another.
test.describe.configure({ mode: "default" });
const API = `http://localhost:${PORTS.api}`;
const signIn = (page: Page) => page.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
const calls = async (page: Page): Promise<string[]> => (await page.request.get(`${API}/__calls?keep`)).json();

const ID = "00000000-0000-4000-8000-0000000000a1";
const decisions = async (page: Page) => (await calls(page)).filter((c) => c.startsWith("/api/v1/decide_approval")).map((c) => JSON.parse(c.slice(c.indexOf(" ") + 1))).filter((d) => d.approval_id.startsWith("00000000-"));
const plan = (page: Page) => page.getByRole("article", { name: "Delete “<b>Plan B</b> with more robotics”" }); // untrusted text stays text

test("approvals: a deletion needs holding; the card stays and says it is done", async ({ page }) => {
  await page.goto("/approvals");
  await expect(page.getByRole("heading", { name: "Sign in to see your approvals" })).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fapprovals");

  await signIn(page);
  await page.goto(`/approvals/${ID}`);
  await expect(plan(page).getByText(/^Asked by Claude, a program you connected, /)).toBeVisible();
  await expect(plan(page).getByText("The plan and all its versions are deleted. It can’t be undone.")).toBeVisible();
  const hold = plan(page).getByRole("button", { name: "Hold to delete" });
  await hold.click();
  await page.waitForTimeout(300);
  expect(await decisions(page)).toEqual([]);
  await hold.hover();
  await page.mouse.down();
  await expect(plan(page).getByText("Approved. The plan is deleted.")).toBeFocused({ timeout: 5000 });
  await page.mouse.up();
  await expect(plan(page).getByRole("button")).toHaveCount(0);
  expect(await decisions(page)).toEqual([{ approval_id: ID, decision: "approve" }]);
  await expect(page.getByRole("button", { name: /1 request/ })).toBeVisible(); // the header counts one less
});

test("approvals: Keep the plan is one press; an old request to publish gets the server's own answer", async ({ page }) => {
  await signIn(page);
  await page.goto("/approvals");
  await plan(page).getByRole("button", { name: "Keep the plan" }).click();
  await expect(plan(page).getByText("Rejected. Nothing changed.")).toBeFocused();
  const old = page.getByRole("article", { name: "Publish “Thesis track”" });
  await old.getByRole("button", { name: "Approve" }).click();
  await expect(old.getByRole("alert")).toHaveText("A plan is shared only by its link now, so this old request cannot be approved.");
  await expect(old.getByRole("button")).toHaveText(["Reject"]);
});

test("approvals: an old sign-in is asked first, nothing changes, and the way back leads to the request", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/decide_approval", (r) => r.fulfill({ status: 403, json: { code: "recent_sign_in_required" } }));
  await page.goto("/da/approvals");
  const hold = page.getByRole("button", { name: "Hold for at slette" });
  await hold.focus();
  await page.keyboard.down("Enter");
  const ask = page.getByRole("dialog", { name: "Log ind igen for at slette planen" });
  await expect(ask).toBeVisible({ timeout: 5000 });
  await page.keyboard.up("Enter");
  await expect(ask.getByRole("link", { name: "Log ind igen" })).toHaveAttribute("href", `/api/auth/login?reauth=1&return_to=${encodeURIComponent(`/da/approvals/${ID}`)}`);
  await ask.getByRole("button", { name: "Annuller" }).click();
  await expect(hold).toBeFocused();
});

test("approvals: when the window to sign in again can't load, the page stays and says so", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/decide_approval", (r) => r.fulfill({ status: 403, json: { code: "recent_sign_in_required" } }));
  await page.goto("/approvals");
  const keep = page.getByRole("button", { name: "Keep the plan" });
  await expect(keep).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  await keep.click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(keep).toBeVisible();
});

test("approvals: a failure keeps the buttons; a request answered in the chat closes here; a gone link says so", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/decide_approval", (r) => r.fulfill({ status: 500, json: { code: "internal" } }));
  await page.goto("/approvals/00000000-0000-4000-8000-00000000dead");
  await expect(page.getByRole("status").filter({ hasText: "This request is no longer open." })).toBeVisible();
  const keep = plan(page).getByRole("button", { name: "Keep the plan" });
  await keep.click();
  await expect(plan(page).getByRole("alert")).toHaveText("That didn’t work, try again");
  await page.unroute("**/api/v1/decide_approval");
  await page.route("**/api/v1/decide_approval", (r) => r.fulfill({ status: 409, json: { code: "approval_closed" } }));
  await keep.click();
  await expect(plan(page).getByText("This request was already answered.")).toBeFocused();
});

test("approvals: when the session ended, an answer and coming back to the tab say so and lead to signing in", async ({ page }) => {
  await signIn(page);
  await page.goto("/approvals");
  await expect(plan(page)).toBeVisible();
  const gone = (r: Route) => r.fulfill({ status: 401, json: { code: "auth_required" } });
  await page.route("**/api/v1/decide_approval", gone);
  await page.route("**/api/v1/list_approvals", gone);
  await plan(page).getByRole("button", { name: "Keep the plan" }).click();
  await expect(plan(page).getByRole("alert")).toHaveText("You are signed out. Sign in again");
  await expect(plan(page).getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", `/api/auth/login?return_to=${encodeURIComponent(`/approvals/${ID}`)}`);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("region", { name: "Messages" }).getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fapprovals");
  await expect(plan(page)).toBeVisible(); // what is on the page stays
});

test("approvals: nothing waiting; coming back to the tab asks again", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/list_approvals", (r) => r.fulfill({ json: { approvals: [] } }));
  await page.goto("/approvals");
  await expect(page.getByRole("heading", { name: "Nothing is waiting" })).toBeVisible();
  await page.unroute("**/api/v1/list_approvals");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(plan(page)).toBeVisible();
});

test("signed in: the account's plan opens in the planner with the agent's change and its open request; edits go to edit_plan", async ({ page }) => {
  await signIn(page);
  await page.goto("/plan");
  await expect(nameOf(page, "Thesis track")).toBeVisible();
  await expect(page.getByRole("main").getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("A program you connected changed this plan")).toBeVisible();
  await expect(page.getByText("A request is waiting for your yes")).toBeVisible();
  await expect(page.getByText("An assistant you connected wants to delete “Thesis track”.")).toBeVisible();
  await expect(page.getByRole("link", { name: "See the request" })).toHaveAttribute("href", "/approvals/00000000-0000-4000-8000-0000000000a1");
  const seen = (await calls(page)).length;
  const edits = async () => (await calls(page)).slice(seen).filter((c) => c.startsWith("/api/v1/edit_plan ")).map((c) => JSON.parse(c.slice(c.indexOf(" ") + 1)));
  await step(page, "00105", "Status");
  await pick(page, /^Planned/);
  await expect.poll(edits).toHaveLength(1);
  expect((await edits())[0]).toMatchObject({ plan_id: "00000000-0000-4000-8000-0000000000c1", ops: [{ type: "replace_items", items: [{ item_id: "i1", code: "00105", status: "planned" }] }], expect_version: 1 });
  await expect(page.getByRole("main").getByText("Saved", { exact: true })).toBeVisible();
  // An agent changed the plan meanwhile: the next save is refused, and the plan is reloaded as the account has it.
  await page.route("**/api/v1/edit_plan", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "version_conflict" }) }));
  await step(page, "00105", "Remove from plan");
  await expect(page.getByRole("status", { name: "Messages" }).getByText("This plan was changed somewhere else")).toBeVisible();
  await expect(dots(page, "00105")).toBeVisible();
});

test("signed out while a plan of the account is open: it can only be looked at and downloaded, and says how to go on (UX-04)", async ({ page }) => {
  await signIn(page);
  await page.goto("/plan");
  await expect(dots(page, "00105")).toBeVisible();
  await page.route("**/api/v1/edit_plan", (r) => r.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ code: "auth_required" }) }));
  await step(page, "00105", "Remove from plan");
  const message = page.getByRole("status", { name: "Messages" });
  await expect(message.getByText("You were signed out")).toBeAttached();
  await expect(page.getByText("Add your first course.")).toHaveCount(0); // nothing can be added now
  await expect(message.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fplan%23plan%3Dacct%3A00000000-0000-4000-8000-0000000000c1"); // back to this plan
  await expect(message.getByRole("button", { name: "Download my plan" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add course/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share" })).toBeDisabled();
});

test("a change that did not hold says so where the student is: the banner is far up the page", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/plan");
  await page.route("**/api/v1/edit_plan", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "version_conflict" }) }));
  await dots(page, "00105").scrollIntoViewIfNeeded();
  await step(page, "00105", "Remove from plan");
  const said = page.getByRole("region", { name: "Messages" });
  await expect(said.getByText("This plan was changed somewhere else")).toBeInViewport();
  await expect(said.getByRole("button", { name: "Undo" })).toHaveCount(0);
});
