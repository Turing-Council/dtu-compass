import { expect, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";
import { nameOf } from "./plan-helpers";
import { dots, pick, step } from "./plan-page";

// Owner approvals (AGT-08) and the signed-in import of local plans (PLAN-01) against the mock API, signed in with the
// mock's session cookie. The browser calls the api's tools itself (same origin, proxied as Traefik does in production).
// The main mock's call log is shared by parallel specs: read with `?keep`, never cleared; only these tests call
// decide_approval, create_plan and edit_plan, one after another (tests in a file run in order).
const API = `http://localhost:${PORTS.api}`;
const signIn = (page: Page) => page.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
const calls = async (page: Page): Promise<string[]> => (await page.request.get(`${API}/__calls?keep`)).json();

test("approvals: the agent's request is shown as text and approving sends exactly that decision", async ({ page }) => {
  await page.goto("/approvals");
  await expect(page.getByText("Sign in to see the requests waiting for you.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" }).last()).toHaveAttribute("href", "/api/auth/login?return_to=%2Fapprovals");

  await signIn(page);
  await page.goto("/approvals/00000000-0000-4000-8000-0000000000a1");
  await expect(page.getByRole("heading", { name: "Make the plan public (listed in the gallery)" })).toBeVisible();
  await expect(page.getByText("<b>Shared</b> plan")).toBeVisible(); // untrusted text stays text
  await expect(page.getByText("visibility=public")).toBeVisible();
  await expect(page.getByText(/Asked by a connected agent \(oauth:claude-ai\)/)).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("status")).toHaveText("Approved and applied.");
  const sent = (await calls(page)).filter((c) => c.startsWith("/api/v1/decide_approval"));
  expect(sent.map((c) => JSON.parse(c.slice(c.indexOf(" ") + 1)))).toEqual([{ approval_id: "00000000-0000-4000-8000-0000000000a1", decision: "approve" }]);

  await page.goto("/da/approvals/00000000-0000-4000-8000-00000000dead");
  await expect(page.getByText("Anmodningen, du fulgte, er ikke længere åben: den er afgjort eller udløbet.")).toBeVisible();
});

test("signed in with a local plan: import it without grades, then the grades in one batch; the local copy goes", async ({ page }) => {
  await signIn(page);
  await page.goto("/plan");
  const local = { title: "Mine", programme: null, start_term: "2027-autumn", ects_target: 30, items: [{ item_id: "i1", code: "00105", start_term: "2027-autumn", status: "passed", grade: 10 }] };
  await page.evaluate((plan) => localStorage.setItem("plans", JSON.stringify({ v: 1, active: "a", plans: [{ id: "a", versions: [{ plan, label: "x", at: 0 }], cursor: 0 }] })), local);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Save your plans to your account" })).toBeVisible();
  await page.getByRole("button", { name: "Import as new plan" }).click();
  await expect(page.getByText("“Mine” is now a plan in your account and was removed from this browser.")).toBeVisible();
  const sent = await calls(page);
  const create = sent.find((c) => c.startsWith("/api/v1/create_plan "))!;
  expect(create).not.toContain("grade");
  expect(JSON.parse(create.slice(create.indexOf(" ") + 1)).from_plan_json.items[0].item_id).toBe("i1");
  const edit = sent.find((c) => c.startsWith("/api/v1/edit_plan "))!;
  expect(JSON.parse(edit.slice(edit.indexOf(" ") + 1)).ops).toEqual([{ type: "update", item_id: "i1", grade: 10 }]);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("plans"))) ?? "{}").plans).toEqual([]);
  await expect(nameOf(page, "Thesis track")).toBeVisible(); // the account's plan opens in its place
});

test("signed in with a local plan: Discard is hold to confirm (T12), and says what it did", async ({ page }) => {
  await signIn(page);
  await page.goto("/plan");
  const local = { title: "Mine", programme: null, start_term: "2027-autumn", ects_target: 30, items: [] };
  await page.evaluate((plan) => localStorage.setItem("plans", JSON.stringify({ v: 1, active: "a", plans: [{ id: "a", versions: [{ plan, label: "x", at: 0 }], cursor: 0 }] })), local);
  await page.reload();
  const hold = page.getByRole("button", { name: "Hold to discard" });
  await expect(hold).toHaveAccessibleDescription("Discard “Mine” from this browser? It is not in your account.");
  await hold.click(); // a short press is not a discard
  await expect(page.getByRole("heading", { name: "Save your plans to your account" })).toBeVisible();
  await hold.focus();
  await page.keyboard.down("Enter");
  await expect(page.getByText("“Mine” was discarded from this browser.")).toBeVisible({ timeout: 5000 }); // held until it fires
  await page.keyboard.up("Enter");
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("plans"))) ?? "{}").plans).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("plans-deleted"))).toContain("Mine"); // still recoverable by hand
});

test("signed in: the account's plan opens in the planner with the agent's change and its open request; edits go to edit_plan", async ({ page }) => {
  await signIn(page);
  await page.goto("/plan");
  await expect(nameOf(page, "Thesis track")).toBeVisible();
  await expect(page.getByRole("main").getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("A program you connected changed this plan")).toBeVisible();
  await expect(page.getByText("A request is waiting for your yes")).toBeVisible();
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
  await expect(message.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fplan");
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
